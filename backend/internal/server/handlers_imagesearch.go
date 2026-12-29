package server

import (
	"context"
	"errors"
	"fmt"
	"math"
	"math/bits"
	"mime/multipart"
	"net/http"

	"github.com/waifu-im/waifu-api/backend/internal/imaging"
)

func (s *Server) RegisterImageSearchRoutes() {
	s.Handle("POST /images/search", s.withLimit(s.uploadLimiter, http.HandlerFunc(s.handleSearchByImage)))
}

const (
	searchMinSide     = 32
	searchMaxDistance = 14
	searchCloseMatch  = 9
)

type imageFingerprint struct {
	hash     uint64
	dominant string
	width    int
	height   int
}

func (s *Server) fingerprint(ctx context.Context, file multipart.File, size int64) (*imageFingerprint, error) {
	tooLarge := errPayloadTooLarge(fmt.Sprintf("The request body exceeds the maximum size of %d MB.", s.cfg.MaxUploadMB))
	if size > s.maxUploadBytes() {
		return nil, tooLarge
	}
	data, err := imaging.ReadAll(file, s.maxUploadBytes())
	if errors.Is(err, imaging.ErrTooLarge) {
		return nil, tooLarge
	}
	if err != nil {
		return nil, errBadRequest("The uploaded file could not be read.")
	}
	info, err := imaging.Probe(data)
	if errors.Is(err, imaging.ErrUnsupportedFormat) {
		return nil, errFieldValidation("file", "Only JPEG, PNG, GIF, and WEBP formats are supported.")
	}
	if err != nil {
		return nil, errFieldValidation("file", "The uploaded file is not a valid image.")
	}
	if info.Width < searchMinSide || info.Height < searchMinSide {
		return nil, errFieldValidation("file", fmt.Sprintf("The image must be at least %d×%d pixels.", searchMinSide, searchMinSide))
	}
	if limit := s.cfg.Limits.MaxDecodeBytes; limit > 0 && info.DecodeBytes > limit {
		return nil, errInvalidOperation("The image needs too much memory to process. Please use a smaller version of it.")
	}
	release, err := s.acquireImageSlot(ctx)
	if err != nil {
		return nil, err
	}
	defer release()
	img, err := imaging.Decode(data, info, s.cfg.Limits.MaxImagePixels)
	if errors.Is(err, imaging.ErrTooManyPixels) {
		return nil, errInvalidOperation(fmt.Sprintf("Image resolution is too high (%dx%d).", info.Width, info.Height))
	}
	if err != nil {
		return nil, errFieldValidation("file", "The uploaded file is not a valid image.")
	}
	return &imageFingerprint{
		hash: imaging.PerceptualHash(img, info.Orientation), dominant: imaging.DominantColor(img), width: info.Width, height: info.Height,
	}, nil
}

type imageMatch struct {
	Match      string    `json:"match"`
	Distance   int       `json:"distance"`
	Similarity float64   `json:"similarity"`
	Image      *imageDto `json:"image"`
}

type imageSearchResult struct {
	PerceptualHash string       `json:"perceptualHash"`
	DominantColor  string       `json:"dominantColor"`
	Width          int          `json:"width"`
	Height         int          `json:"height"`
	HiddenNsfw     int          `json:"hiddenNsfwMatches"`
	Items          []imageMatch `json:"items"`
}

func matchKind(distance int) string {
	switch {
	case distance <= duplicateDistance:
		return "Same"
	case distance <= searchCloseMatch:
		return "Close"
	default:
		return "Similar"
	}
}

func (s *Server) handleSearchByImage(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	limit, err := intParam(r, "limit", 12, 1, 30)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	maxDistance, err := intParam(r, "maxDistance", searchMaxDistance, 0, 32)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	isNsfw := "False"
	if v := queryGet(r, "isNsfw"); v != "" {
		var ok bool
		if isNsfw, ok = enumValue(v, "False", "True", "All"); !ok {
			invalidEnumProblem(w, r, "isNsfw", v)
			return
		}
	}
	if err := s.parseMultipart(w, r); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, header, err := r.FormFile("file")
	if err != nil {
		s.writeDomainError(w, r, errFieldValidation("file", "The file field is required."))
		return
	}
	defer file.Close()
	print, err := s.fingerprint(ctx, file, header.Size)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}

	index, err := s.loadImageIndex(ctx)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	stored := hashToBits(print.hash)
	hash := hashValue(stored)
	ids := index.similar(0, hash, isNsfw, maxDistance, limit)
	rows, err := s.db.Query(ctx, `SELECT `+imageColumns+` FROM "Images" i WHERE i."Id" = ANY($1) AND i."ReviewStatus" = 1`, ids)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	found, err := collectImageRows(rows, false)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	ordered := orderByIDs(ids, found, func(row imageRow) int64 { return row.ID })
	dtos, err := s.hydrateImages(ctx, s.db, ordered, hydrateOptions{ident: ident, withUserData: true})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	res := imageSearchResult{
		PerceptualHash: bitsToHex(stored), DominantColor: print.dominant, Width: print.width, Height: print.height,
		Items: make([]imageMatch, 0, len(dtos)),
	}
	for i := range dtos {
		distance := bits.OnesCount64(hashValue(ordered[i].PerceptualHash) ^ hash)
		res.Items = append(res.Items, imageMatch{
			Match: matchKind(distance), Distance: distance, Similarity: math.Round((1-float64(distance)/64)*1000) / 1000, Image: &dtos[i],
		})
	}
	if isNsfw == "False" {
		res.HiddenNsfw = len(index.similar(0, hash, "True", maxDistance, limit))
	}
	writeJSON(w, http.StatusOK, res)
}
