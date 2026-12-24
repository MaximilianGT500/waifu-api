package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	renderedImagesMaxItems = 50_000
	renderedImagesMaxAge   = 10 * time.Minute
)

type renderedImage struct {
	version uint32
	head    []byte
	tail    []byte
}

var (
	renderedUploader = []byte(`,"uploaderId":null`)
	renderedUserData = []byte(`0,"likedAt":null,"addedToAlbumAt":null,"albums":[]}`)
)

func renderImage(dto imageDto, version uint32) (*renderedImage, error) {
	dto.UploaderID, dto.Favorites, dto.LikedAt, dto.AddedToAlbumAt, dto.Albums = nil, 0, nil, nil, []imageAlbumRef{}
	raw, err := json.Marshal(dto)
	if err != nil {
		return nil, err
	}
	body, okTail := bytes.CutSuffix(raw, renderedUserData)
	head, tail, okHead := bytes.Cut(body, renderedUploader)
	if !okTail || !okHead {
		return nil, errors.New("image JSON has an unexpected layout")
	}
	return &renderedImage{version: version, head: head, tail: tail}, nil
}

func (ri *renderedImage) appendTo(buf *bytes.Buffer, uploaderID *int64, favorites int64, likedAt *time.Time, albums []imageAlbumRef) error {
	var scratch [20]byte
	buf.Write(ri.head)
	if uploaderID == nil {
		buf.Write(renderedUploader)
	} else {
		buf.WriteString(`,"uploaderId":`)
		buf.Write(strconv.AppendInt(scratch[:0], *uploaderID, 10))
	}
	buf.Write(ri.tail)
	if len(albums) == 0 && likedAt == nil {
		buf.Write(strconv.AppendInt(scratch[:0], favorites, 10))
		buf.Write(renderedUserData[1:])
		return nil
	}
	user, err := json.Marshal(struct {
		Favorites      int64           `json:"favorites"`
		LikedAt        *time.Time      `json:"likedAt"`
		AddedToAlbumAt *time.Time      `json:"addedToAlbumAt"`
		Albums         []imageAlbumRef `json:"albums"`
	}{favorites, likedAt, nil, albums})
	if err != nil {
		return err
	}
	buf.Write(bytes.TrimPrefix(user, []byte(`{"favorites":`)))
	return nil
}

type renderedImages struct {
	maxAge   func() time.Duration
	versions *dataVersion
	maxItems int

	mu      sync.Mutex
	stamp   uint64
	created time.Time
	items   map[int64]*renderedImage
}

func newRenderedImages(maxAge func() time.Duration, versions *dataVersion, maxItems int) *renderedImages {
	return &renderedImages{maxAge: maxAge, versions: versions, maxItems: maxItems}
}

func (c *renderedImages) lookup(ids []int64) (map[int64]*renderedImage, []int64, uint64) {
	now := time.Now()
	maxAge := c.maxAge()
	found := make(map[int64]*renderedImage, len(ids))
	var missing []int64
	c.mu.Lock()
	defer c.mu.Unlock()
	version := c.versions.content.Load()
	if c.items == nil || c.stamp != version || now.Sub(c.created) >= maxAge || len(c.items) > c.maxItems {
		c.items = make(map[int64]*renderedImage, 256)
		c.stamp = version
		c.created = now
	}
	for _, id := range ids {
		if ri, ok := c.items[id]; ok {
			found[id] = ri
		} else {
			missing = append(missing, id)
		}
	}
	return found, missing, c.stamp
}

func (c *renderedImages) store(stamp uint64, images map[int64]*renderedImage) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.items == nil || c.stamp != stamp || c.versions.content.Load() != stamp {
		return
	}
	for id, ri := range images {
		c.items[id] = ri
	}
}

type imageSelection struct {
	ids   []int64
	conds string
	args  []any
}

type selectedImage struct {
	version    uint32
	uploaderID *int64
}

func (s *Server) renderedMaxAge() time.Duration {
	if s.versionSync.current(time.Now()) {
		return max(s.cfg.Cache.PublicTTL, renderedImagesMaxAge)
	}
	return s.cfg.Cache.PublicTTL
}

func (s *Server) canRender(opts hydrateOptions) bool {
	return s.cfg.Cache.PublicTTL > 0 && opts.withUserData &&
		(opts.childrenReviewStatus == "" || opts.childrenReviewStatus == "Accepted") &&
		!(opts.includeMyPendingChildren && opts.ident != nil)
}

func (s *Server) renderImages(ctx context.Context, buf *bytes.Buffer, sel imageSelection, opts hydrateOptions) (int, error) {
	if len(sel.ids) == 0 {
		return 0, nil
	}
	images, missing, stamp := s.rendered.lookup(sel.ids)
	current := make(map[int64]selectedImage, len(sel.ids))
	b := &pgx.Batch{}
	var fresh *pendingRender
	if len(missing) == len(sel.ids) {
		fresh = queueRender(b, sel)
	} else {
		b.Queue(`SELECT i."Id", i.xmin, i."UploaderId" FROM "Images" i WHERE i."Id" = ANY($1) AND `+sel.conds,
			append([]any{sel.ids}, sel.args...)...).Query(func(rows pgx.Rows) error {
			for rows.Next() {
				var id int64
				var img selectedImage
				if err := rows.Scan(&id, &img.version, &img.uploaderID); err != nil {
					return err
				}
				current[id] = img
			}
			return rows.Err()
		})
		fresh = queueRender(b, imageSelection{ids: missing})
	}
	user := newImageChildren()
	s.queueImageUserData(b, sel.ids, opts.ident, user)
	if err := s.db.SendBatch(ctx, b).Close(); err != nil {
		return 0, err
	}
	if err := s.collectRender(images, fresh, stamp); err != nil {
		return 0, err
	}
	if len(missing) == len(sel.ids) {
		fresh.addTo(current)
	}

	var outdated []int64
	for id, img := range current {
		if ri := images[id]; ri == nil || ri.version != img.version {
			outdated = append(outdated, id)
		}
	}
	if len(outdated) > 0 {
		b = &pgx.Batch{}
		fresh = queueRender(b, imageSelection{ids: outdated, conds: sel.conds, args: sel.args})
		if err := s.db.SendBatch(ctx, b).Close(); err != nil {
			return 0, err
		}
		if err := s.collectRender(images, fresh, stamp); err != nil {
			return 0, err
		}
		for _, id := range outdated {
			delete(current, id)
		}
		fresh.addTo(current)
	}

	n := 0
	for _, id := range sel.ids {
		img, ok := current[id]
		ri := images[id]
		if !ok || ri == nil {
			continue
		}
		var uploaderID *int64
		if showUploader(opts, img.uploaderID) {
			uploaderID = img.uploaderID
		}
		if n > 0 {
			buf.WriteByte(',')
		}
		if err := ri.appendTo(buf, uploaderID, user.favorites[id], user.likedAt[id], user.albums[id]); err != nil {
			return 0, err
		}
		n++
	}
	return n, nil
}

type pendingRender struct {
	rows     []imageRow
	versions []uint32
	children *imageChildren
}

func (p *pendingRender) addTo(current map[int64]selectedImage) {
	for i, row := range p.rows {
		current[row.ID] = selectedImage{version: p.versions[i], uploaderID: row.UploaderID}
	}
}

func queueRender(b *pgx.Batch, sel imageSelection) *pendingRender {
	p := &pendingRender{children: newImageChildren()}
	if len(sel.ids) == 0 {
		return p
	}
	where := ` WHERE i."Id" = ANY($1)`
	if sel.conds != "" {
		where += ` AND ` + sel.conds
	}
	b.Queue(`SELECT `+imageColumns+`, i.xmin FROM "Images" i`+where, append([]any{sel.ids}, sel.args...)...).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var row imageRow
			var version uint32
			if err := rows.Scan(append(row.dest(), &version)...); err != nil {
				return err
			}
			p.rows = append(p.rows, row)
			p.versions = append(p.versions, version)
		}
		return rows.Err()
	})
	queueImageContent(b, sel.ids, hydrateOptions{}, p.children)
	return p
}

func (s *Server) collectRender(images map[int64]*renderedImage, p *pendingRender, stamp uint64) error {
	if len(p.rows) == 0 {
		return nil
	}
	fresh := make(map[int64]*renderedImage, len(p.rows))
	for i, dto := range s.imageDtos(p.rows, hydrateOptions{}, p.children) {
		ri, err := renderImage(dto, p.versions[i])
		if err != nil {
			return err
		}
		fresh[dto.ID] = ri
		images[dto.ID] = ri
	}
	s.rendered.store(stamp, fresh)
	return nil
}

var renderedEmptyPage = []byte(`{"items":[]`)

func appendPage(buf *bytes.Buffer, items []byte, page paginated) error {
	page.Items = []any{}
	raw, err := json.Marshal(page)
	if err != nil {
		return err
	}
	rest, ok := bytes.CutPrefix(raw, renderedEmptyPage)
	if !ok {
		return errors.New("page JSON has an unexpected layout")
	}
	buf.WriteString(`{"items":[`)
	buf.Write(items)
	buf.WriteByte(']')
	buf.Write(rest)
	buf.WriteByte('\n')
	return nil
}
