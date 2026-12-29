package server

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Server) RegisterShareRoutes() {
	s.Handle("GET /users/{userId}/albums/{albumId}/share", s.RequireAuth(http.HandlerFunc(s.handleGetAlbumShare)))
	s.Handle("PUT /users/{userId}/albums/{albumId}/share", s.RequireAuth(http.HandlerFunc(s.handlePutAlbumShare)))
	s.Handle("DELETE /users/{userId}/albums/{albumId}/share", s.RequireAuth(http.HandlerFunc(s.handleDeleteAlbumShare)))
	s.Handle("GET /shared/{token}", http.HandlerFunc(s.handleGetSharedAlbum))
	s.Handle("GET /shared/{token}/images", http.HandlerFunc(s.handleListSharedImages))
}

var shareTokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{22}$`)

type albumShare struct {
	IsShared  bool       `json:"isShared"`
	Token     *string    `json:"token"`
	URL       *string    `json:"url"`
	CreatedAt *time.Time `json:"createdAt"`
}

func (s *Server) shareAlbumID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	userID, ok := s.resolveAlbumUser(w, r, IdentityFromContext(r.Context()))
	if !ok {
		return 0, false
	}
	albumID, ok := s.resolveAlbumID(w, r, userID)
	if !ok {
		return 0, false
	}
	owned, err := s.albumOwned(r.Context(), albumID, userID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return 0, false
	}
	if !owned {
		NotFound(w, r, fmt.Sprintf("Album with ID %d not found.", albumID))
		return 0, false
	}
	return albumID, true
}

func (s *Server) loadAlbumShare(ctx context.Context, albumID int64) (*albumShare, error) {
	var token string
	var created time.Time
	err := s.db.QueryRow(ctx, `SELECT "Token", "CreatedAt" FROM "AlbumShares" WHERE "AlbumId" = $1`, albumID).Scan(&token, &created)
	if errors.Is(err, pgx.ErrNoRows) {
		return &albumShare{}, nil
	}
	if err != nil {
		return nil, err
	}
	url := strings.TrimRight(s.cfg.FrontendURL, "/") + "/shared/" + token
	return &albumShare{IsShared: true, Token: &token, URL: &url, CreatedAt: &created}, nil
}

func (s *Server) writeAlbumShare(w http.ResponseWriter, r *http.Request, albumID int64) {
	share, err := s.loadAlbumShare(r.Context(), albumID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, share)
}

func (s *Server) handleGetAlbumShare(w http.ResponseWriter, r *http.Request) {
	if albumID, ok := s.shareAlbumID(w, r); ok {
		s.writeAlbumShare(w, r, albumID)
	}
}

func (s *Server) handlePutAlbumShare(w http.ResponseWriter, r *http.Request) {
	albumID, ok := s.shareAlbumID(w, r)
	if !ok {
		return
	}
	var secret [16]byte
	_, _ = rand.Read(secret[:])
	_, err := s.db.Exec(r.Context(), `INSERT INTO "AlbumShares" ("AlbumId","Token") VALUES ($1,$2) ON CONFLICT ("AlbumId") DO NOTHING`,
		albumID, base64.RawURLEncoding.EncodeToString(secret[:]))
	if isForeignKeyViolation(err) {
		err = errNotFound(fmt.Sprintf("Album with ID %d not found.", albumID))
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	s.writeAlbumShare(w, r, albumID)
}

func (s *Server) handleDeleteAlbumShare(w http.ResponseWriter, r *http.Request) {
	albumID, ok := s.shareAlbumID(w, r)
	if !ok {
		return
	}
	if _, err := s.db.Exec(r.Context(), `DELETE FROM "AlbumShares" WHERE "AlbumId" = $1`, albumID); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type sharedAlbum struct {
	Name        string    `json:"name"`
	Description string    `json:"description"`
	ImageCount  int64     `json:"imageCount"`
	NsfwCount   int64     `json:"nsfwCount"`
	SharedAt    time.Time `json:"sharedAt"`
}

func (s *Server) loadSharedAlbum(ctx context.Context, token string) (int64, *sharedAlbum, error) {
	missing := errNotFound("This album does not exist or is no longer shared.")
	if !shareTokenRe.MatchString(token) {
		return 0, nil, missing
	}
	var id int64
	var a sharedAlbum
	var desc *string
	err := s.db.QueryRow(ctx, `
		SELECT al."Id", al."Name", al."Description", sh."CreatedAt", n.total, n.nsfw
		FROM "AlbumShares" sh
		JOIN "Albums" al ON al."Id" = sh."AlbumId"
		JOIN "Users" u ON u."Id" = al."UserId" AND NOT u."IsBlacklisted"
		CROSS JOIN LATERAL (
			SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE i."IsNsfw") AS nsfw
			FROM "AlbumItems" ai JOIN "Images" i ON i."Id" = ai."ImageId" AND i."ReviewStatus" = 1 WHERE ai."AlbumId" = al."Id"
		) n
		WHERE sh."Token" = $1`, token).Scan(&id, &a.Name, &desc, &a.SharedAt, &a.ImageCount, &a.NsfwCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, missing
	}
	a.Description = orEmpty(desc)
	return id, &a, err
}

func (s *Server) handleGetSharedAlbum(w http.ResponseWriter, r *http.Request) {
	_, album, err := s.loadSharedAlbum(r.Context(), r.PathValue("token"))
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writePublicJSON(w, r, album)
}

func (s *Server) handleListSharedImages(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	albumID, _, err := s.loadSharedAlbum(ctx, r.PathValue("token"))
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	f, ok := s.parseVisibleImageFilters(w, r, ident)
	if !ok {
		return
	}
	f.reviewStatus, f.childrenReviewStatus = "Accepted", "Accepted"
	if queryGet(r, "orderBy") == "" {
		f.orderBy = "AddedToAlbum"
	}
	page, pageSize := s.paginationParams(r, 30, s.cfg.Image.MaxPageSize)
	rows, total, err := s.queryImagePage(ctx, f, ident, &albumID, page, pageSize)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items, err := s.hydrateImages(ctx, s.db, rows, hydrateOptions{ident: ident, withUserData: true})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writePublicJSON(w, r, s.newPaginated(items, page, pageSize, total, s.cfg.Image.MaxPageSize, 30))
}
