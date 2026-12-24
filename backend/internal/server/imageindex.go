package server

import (
	"context"
	"encoding/binary"
	"math/bits"

	"github.com/jackc/pgx/v5/pgtype"
)

type indexedImage struct {
	id       int64
	hash     uint64
	color    rgbColor
	hasColor bool
	isNsfw   bool
}

type imageIndex struct {
	images []indexedImage
	byID   map[int64]int32
}

const imageIndexQuery = `
	SELECT "Id", "PerceptualHash", "DominantColor", "IsNsfw"
	FROM "Images" WHERE "ReviewStatus" = 1 ORDER BY "Id" DESC`

func hashValue(b pgtype.Bits) uint64 {
	if len(b.Bytes) != 8 {
		return 0
	}
	return binary.BigEndian.Uint64(b.Bytes)
}

func (s *Server) loadImageIndex(ctx context.Context) (*imageIndex, error) {
	build := func(ctx context.Context) (*imageIndex, int, error) {
		rows, err := s.db.Query(ctx, imageIndexQuery)
		if err != nil {
			return nil, 0, err
		}
		defer rows.Close()
		index := &imageIndex{byID: map[int64]int32{}}
		for rows.Next() {
			var img indexedImage
			var hash pgtype.Bits
			var hex string
			if err := rows.Scan(&img.id, &hash, &hex, &img.isNsfw); err != nil {
				return nil, 0, err
			}
			img.hash = hashValue(hash)
			img.color, img.hasColor = parseHexColor(hex)
			index.byID[img.id] = int32(len(index.images))
			index.images = append(index.images, img)
		}
		return index, 1, rows.Err()
	}
	if !s.imageIndex.enabled() {
		index, _, err := build(ctx)
		return index, err
	}
	return s.imageIndex.load(ctx, "images", 0, build)
}

func (x *imageIndex) filterByColor(ids []int64, target rgbColor, tolerance int) []int64 {
	limit := colorLimitSq(tolerance)
	out := make([]int64, 0, len(ids)/8)
	for _, id := range ids {
		i, ok := x.byID[id]
		if ok && x.images[i].hasColor && colorDistanceSq(x.images[i].color, target) <= limit {
			out = append(out, id)
		}
	}
	return out
}

func (x *imageIndex) similar(id int64, hash uint64, isNsfw string, maxDistance, limit int) []int64 {
	var byDistance [65][]int64
	for i := range x.images {
		img := &x.images[i]
		if img.id == id || (isNsfw == "False" && img.isNsfw) || (isNsfw == "True" && !img.isNsfw) {
			continue
		}
		if d := bits.OnesCount64(img.hash ^ hash); d <= maxDistance && len(byDistance[d]) < limit {
			byDistance[d] = append(byDistance[d], img.id)
		}
	}
	out := make([]int64, 0, limit)
	for _, ids := range byDistance {
		out = append(out, ids[:min(len(ids), limit-len(out))]...)
		if len(out) == limit {
			break
		}
	}
	return out
}
