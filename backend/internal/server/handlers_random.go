package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

const (
	sizeOriginal = "Original"
	sizePreview  = "Preview"
	sizeCard     = "Card"
)

func (s *Server) handleRandomImage(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	f, ok := s.parseVisibleImageFilters(w, r, ident)
	if !ok {
		return
	}
	f.orderBy = "Random"
	size := sizeOriginal
	if v := strings.TrimSpace(queryGet(r, "size")); v != "" {
		if size, ok = enumValue(v, sizeOriginal, sizePreview, sizeCard); !ok {
			invalidEnumProblem(w, r, "size", v)
			return
		}
	}
	base, err := s.cdnBase(queryGet(r, "cdn"))
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}

	id, ext, err := s.randomImageFile(r.Context(), f, ident)
	if errors.Is(err, pgx.ErrNoRows) {
		NotFound(w, r, "No image matches these filters.")
		return
	}
	if err != nil {
		InternalError(w, r, s.log, err)
		return
	}

	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Image-Id", strconv.FormatInt(id, 10))
	h.Set("Link", fmt.Sprintf(`<%s/images/%d>; rel="canonical"`, strings.TrimRight(s.cfg.FrontendURL, "/"), id))
	h.Set("Location", s.sizedURL(base+imageKey(id, ext), size))
	w.WriteHeader(http.StatusFound)
}

func (s *Server) cdnBase(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return s.s3.PublicURL(""), nil
	}
	names := make([]string, 0, len(s.cfg.CDNEndpoints))
	for _, endpoint := range s.cfg.CDNEndpoints {
		if strings.EqualFold(endpoint.Name, name) {
			return strings.TrimRight(endpoint.URL, "/") + "/", nil
		}
		names = append(names, endpoint.Name)
	}
	if len(names) == 0 {
		return "", errFieldValidation("cdn", "This API has no additional CDN endpoints.")
	}
	return "", errFieldValidation("cdn", "Unknown CDN endpoint. Available: "+strings.Join(names, ", ")+".")
}

func (s *Server) sizedURL(original, size string) string {
	t := s.cfg.ImgTransform
	width := 0
	switch size {
	case sizeCard:
		width = t.CardWidth
	case sizePreview:
		width = t.PreviewWidth
	}
	if !t.Enabled || width <= 0 {
		return original
	}
	if resized := resizedURL(t, original, width); resized != "" {
		return resized
	}
	return original
}

func (s *Server) randomImageFile(ctx context.Context, f *imageFilter, ident *auth.Identity) (int64, string, error) {
	if s.imageLists.enabled() && cacheableImageFilter(f, ident) {
		p, err := s.pickImages(ctx, f, 1, 1)
		if err != nil {
			return 0, "", err
		}
		if len(p.ids) == 0 {
			return 0, "", pgx.ErrNoRows
		}
		var ext string
		err = s.db.QueryRow(ctx, `SELECT i."Extension" FROM "Images" i WHERE i."Id" = ANY($1) AND `+p.list.conds,
			append([]any{p.ids}, p.list.args...)...).Scan(&ext)
		if err == nil {
			return p.ids[0], ext, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, "", err
		}
		s.imageLists.invalidate(p.key)
	}
	rows, _, err := s.queryImagePage(ctx, f, ident, nil, 1, 1)
	if err != nil {
		return 0, "", err
	}
	if len(rows) == 0 {
		return 0, "", pgx.ErrNoRows
	}
	return rows[0].ID, rows[0].Extension, nil
}
