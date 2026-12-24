package server

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Server) RegisterStatsRoutes() {
	s.Handle("GET /stats/public", http.HandlerFunc(s.handlePublicStats))
	s.Handle("GET /stats/admin", s.RequireRole("Admin")(http.HandlerFunc(s.handleAdminStats)))
}

type publicStatsCache struct {
	mu      sync.Mutex
	value   map[string]any
	expires time.Time
}

func (s *Server) handlePublicStats(w http.ResponseWriter, r *http.Request) {
	c := &s.publicStats
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.value == nil || time.Now().After(c.expires) {
		v, err := s.loadPublicStats(r.Context())
		if err != nil {
			if c.value == nil {
				InternalError(w, r, s.log, err)
				return
			}
			s.log.Warn("public stats refresh failed, serving cached values", "error", err)
		} else {
			c.value = v
			c.expires = time.Now().Add(time.Minute)
		}
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	writeJSON(w, http.StatusOK, c.value)
}

func (s *Server) loadPublicStats(ctx context.Context) (map[string]any, error) {
	var totalRequests, totalImages, totalTags, totalArtists int64
	err := s.db.QueryRow(ctx, `
		SELECT
			COALESCE((SELECT "Value" FROM "GlobalStats" WHERE "Key" = 'TotalRequests'), 0),
			(SELECT COUNT(*) FROM "Images" WHERE "ReviewStatus" = 1),
			(SELECT COUNT(*) FROM "Tags" WHERE "ReviewStatus" = 1),
			(SELECT COUNT(*) FROM "Artists" WHERE "ReviewStatus" = 1)`).
		Scan(&totalRequests, &totalImages, &totalTags, &totalArtists)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"totalRequests": totalRequests,
		"totalImages":   totalImages,
		"totalTags":     totalTags,
		"totalArtists":  totalArtists,
	}, nil
}

type userStatDto struct {
	ID                 int64  `json:"id"`
	Name               string `json:"name"`
	RequestCount       int64  `json:"requestCount"`
	APIKeyRequestCount int64  `json:"apiKeyRequestCount"`
	JWTRequestCount    int64  `json:"jwtRequestCount"`
}

type uploaderStatDto struct {
	ID                 int64  `json:"id"`
	Name               string `json:"name"`
	UploadedImageCount int64  `json:"uploadedImageCount"`
}

type albumUserStatDto struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	AlbumImageCount int64  `json:"albumImageCount"`
}

type dayStat struct {
	Date  string `json:"date"`
	Count int64  `json:"count"`
}

func queueRows[T any](b *pgx.Batch, dst *[]T, scan func(pgx.Rows, *T) error, query string, args ...any) {
	*dst = []T{}
	b.Queue(query, args...).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var item T
			if err := scan(rows, &item); err != nil {
				return err
			}
			*dst = append(*dst, item)
		}
		return rows.Err()
	})
}

func queueTopUsers(b *pgx.Batch, dst *[]userStatDto, orderColumn string, limit int) {
	queueRows(b, dst, func(rows pgx.Rows, u *userStatDto) error {
		return rows.Scan(&u.ID, &u.Name, &u.RequestCount, &u.APIKeyRequestCount, &u.JWTRequestCount)
	}, `
		SELECT "Id", COALESCE("Name", ''), "RequestCount", "ApiKeyRequestCount", "JwtRequestCount"
		FROM "Users" ORDER BY `+orderColumn+` DESC, "Id" ASC LIMIT $1`, limit)
}

func (s *Server) handleAdminStats(w http.ResponseWriter, r *http.Request) {
	now := time.Now().UTC()
	today, cutoff := now.Format(time.DateOnly), now.AddDate(-1, 0, 0).Format(time.DateOnly)

	var requestsToday, totalRequests, totalAuth, totalAPIKey, totalJWT, totalImages, totalTags, totalArtists int64
	var history []dayStat
	var topUsers, topAPIKeyUsers, topJWTUsers []userStatDto
	var topUploaders []uploaderStatDto
	var topAlbumUsers []albumUserStatDto

	b := &pgx.Batch{}
	b.Queue(`SELECT COALESCE((SELECT "RequestCount" FROM "DailyStats" WHERE "Date" = $1::date), 0)`, today).QueryRow(func(row pgx.Row) error {
		return row.Scan(&requestsToday)
	})
	queueRows(b, &history, func(rows pgx.Rows, d *dayStat) error { return rows.Scan(&d.Date, &d.Count) }, `
		SELECT to_char("Date",'YYYY-MM-DD'), "RequestCount"
		FROM "DailyStats" WHERE "Date" >= $1::date ORDER BY "Date" ASC`, cutoff)
	queueTopUsers(b, &topUsers, `"RequestCount"`, 10)
	queueTopUsers(b, &topAPIKeyUsers, `"ApiKeyRequestCount"`, 5)
	queueTopUsers(b, &topJWTUsers, `"JwtRequestCount"`, 5)
	queueRows(b, &topUploaders, func(rows pgx.Rows, u *uploaderStatDto) error { return rows.Scan(&u.ID, &u.Name, &u.UploadedImageCount) }, `
		SELECT u."Id", COALESCE(u."Name", ''), COUNT(i."Id") AS uploaded
		FROM "Images" i JOIN "Users" u ON u."Id" = i."UploaderId"
		WHERE i."ReviewStatus" = 1
		GROUP BY u."Id", u."Name"
		ORDER BY uploaded DESC, u."Id" ASC LIMIT 10`)
	queueRows(b, &topAlbumUsers, func(rows pgx.Rows, u *albumUserStatDto) error { return rows.Scan(&u.ID, &u.Name, &u.AlbumImageCount) }, `
		SELECT u."Id", COALESCE(u."Name", ''), COUNT(ai."ImageId") AS cnt
		FROM "AlbumItems" ai
		JOIN "Albums" a ON a."Id" = ai."AlbumId"
		JOIN "Users" u ON u."Id" = a."UserId"
		GROUP BY u."Id", u."Name"
		ORDER BY cnt DESC, u."Id" ASC LIMIT 10`)
	b.Queue(`
		SELECT
			COALESCE((SELECT "Value" FROM "GlobalStats" WHERE "Key" = 'TotalRequests'), 0),
			COALESCE(SUM("RequestCount"), 0), COALESCE(SUM("ApiKeyRequestCount"), 0), COALESCE(SUM("JwtRequestCount"), 0),
			(SELECT COUNT(*) FROM "Images"), (SELECT COUNT(*) FROM "Tags"), (SELECT COUNT(*) FROM "Artists")
		FROM "Users"`).QueryRow(func(row pgx.Row) error {
		return row.Scan(&totalRequests, &totalAuth, &totalAPIKey, &totalJWT, &totalImages, &totalTags, &totalArtists)
	})
	if err := s.db.SendBatch(r.Context(), b).Close(); err != nil {
		InternalError(w, r, s.log, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"requestsToday":                requestsToday,
		"history":                      history,
		"topUsers":                     topUsers,
		"topApiKeyUsers":               topAPIKeyUsers,
		"topJwtUsers":                  topJWTUsers,
		"topUploaders":                 topUploaders,
		"topAlbumUsers":                topAlbumUsers,
		"totalRequests":                totalRequests,
		"totalAuthenticatedRequests":   totalAuth,
		"totalUnauthenticatedRequests": totalRequests - totalAuth,
		"totalApiKeyRequests":          totalAPIKey,
		"totalJwtRequests":             totalJWT,
		"totalImages":                  totalImages,
		"totalTags":                    totalTags,
		"totalArtists":                 totalArtists,
	})
}
