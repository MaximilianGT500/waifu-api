package server

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

func (s *Server) RegisterFollowRoutes() {
	s.Handle("GET /users/me/follows", s.RequireAuth(http.HandlerFunc(s.handleListFollows)))
	s.Handle("PUT /users/me/follows/tags/{id}", s.RequireAuth(s.followHandler(tagFollows, true)))
	s.Handle("DELETE /users/me/follows/tags/{id}", s.RequireAuth(s.followHandler(tagFollows, false)))
	s.Handle("PUT /users/me/follows/artists/{id}", s.RequireAuth(s.followHandler(artistFollows, true)))
	s.Handle("DELETE /users/me/follows/artists/{id}", s.RequireAuth(s.followHandler(artistFollows, false)))
	s.Handle("GET /users/me/following/images", s.RequireAuth(http.HandlerFunc(s.handleFollowingImages)))
	s.Handle("POST /users/me/following/seen", s.RequireAuth(http.HandlerFunc(s.handleFollowingSeen)))
	s.Handle("GET /images/recommended", s.RequireAuth(http.HandlerFunc(s.handleRecommendedImages)))
}

type followKind struct {
	name, exists, insert, remove string
}

var (
	tagFollows = followKind{
		name:   "Tag",
		exists: `SELECT EXISTS(SELECT 1 FROM "Tags" WHERE "Id" = $1 AND "ReviewStatus" = 1)`,
		insert: `INSERT INTO "TagFollows" ("UserId","TagId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
		remove: `DELETE FROM "TagFollows" WHERE "UserId" = $1 AND "TagId" = $2`,
	}
	artistFollows = followKind{
		name:   "Artist",
		exists: `SELECT EXISTS(SELECT 1 FROM "Artists" WHERE "Id" = $1 AND "ReviewStatus" = 1)`,
		insert: `INSERT INTO "ArtistFollows" ("UserId","ArtistId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
		remove: `DELETE FROM "ArtistFollows" WHERE "UserId" = $1 AND "ArtistId" = $2`,
	}
)

const countFollows = `SELECT (SELECT COUNT(*) FROM "TagFollows" WHERE "UserId" = $1) + (SELECT COUNT(*) FROM "ArtistFollows" WHERE "UserId" = $1)`

type followTargets struct {
	tags    []int64
	artists []int64
}

func (s *Server) loadFollowTargets(ctx context.Context, userID int64) (followTargets, error) {
	t := followTargets{}
	err := s.db.QueryRow(ctx, `SELECT
		ARRAY(SELECT "TagId" FROM "TagFollows" WHERE "UserId" = $1 ORDER BY 1),
		ARRAY(SELECT "ArtistId" FROM "ArtistFollows" WHERE "UserId" = $1 ORDER BY 1)`, userID).Scan(&t.tags, &t.artists)
	return t, err
}

func (s *Server) followedImages(ctx context.Context, t followTargets, nsfw string) (*imageList, error) {
	conds := `i."ReviewStatus" = 1 AND ` + nsfw
	build := func(ctx context.Context) (*imageList, int, error) {
		rows, err := s.db.Query(ctx, `
			SELECT i."Id" FROM "Images" i WHERE `+conds+` AND i."Id" IN (
				SELECT "ImagesId" FROM "ImageTag" WHERE "TagsId" = ANY($1) UNION SELECT "ImagesId" FROM "ArtistImage" WHERE "ArtistsId" = ANY($2))
			ORDER BY i."UploadedAt" DESC, i."Id" DESC`, pgx.QueryExecModeCacheDescribe, t.tags, t.artists)
		if err != nil {
			return nil, 0, err
		}
		ids, err := collectIDs(rows)
		return &imageList{ids: ids, conds: conds}, len(ids) + 64, err
	}
	if len(t.tags)+len(t.artists) == 0 {
		return &imageList{conds: conds}, nil
	}
	if !s.imageLists.enabled() {
		list, _, err := build(ctx)
		return list, err
	}
	return s.imageLists.load(ctx, fmt.Sprintf("follow|%s|%v|%v", nsfw, t.tags, t.artists), 0, build)
}

func (s *Server) countNewImages(ctx context.Context, t followTargets, since time.Time) (int64, error) {
	if len(t.tags)+len(t.artists) == 0 {
		return 0, nil
	}
	var n int64
	err := s.db.QueryRow(ctx, `
		SELECT COUNT(*) FROM (
			SELECT 1 FROM "Images" i WHERE i."UploadedAt" > $1 AND `+cardPool+` AND (
				EXISTS (SELECT 1 FROM "ImageTag" it WHERE it."ImagesId" = i."Id" AND it."TagsId" = ANY($2))
				OR EXISTS (SELECT 1 FROM "ArtistImage" ai WHERE ai."ImagesId" = i."Id" AND ai."ArtistsId" = ANY($3)))
			LIMIT 1000) fresh`, pgx.QueryExecModeCacheDescribe, since, t.tags, t.artists).Scan(&n)
	return n, err
}

func (s *Server) writeImageList(w http.ResponseWriter, r *http.Request, list *imageList, ids []int64, meta paginated, wrap func(paginated) any) error {
	ctx := r.Context()
	opts := hydrateOptions{ident: IdentityFromContext(ctx), withUserData: true}
	if s.canRender(opts) && wrap == nil {
		items, body := borrowBuffer(), borrowBuffer()
		defer releaseJSON(items)
		defer releaseJSON(body)
		if _, err := s.renderImages(ctx, items, imageSelection{ids: ids, conds: list.conds, args: list.args}, opts); err != nil {
			return err
		}
		if err := appendPage(body, items.Bytes(), meta); err != nil {
			return err
		}
		writeJSONBody(w, http.StatusOK, body.Bytes())
		return nil
	}
	rows, err := s.db.Query(ctx, `SELECT `+imageColumns+` FROM "Images" i WHERE i."Id" = ANY($1) AND `+list.conds, append([]any{ids}, list.args...)...)
	if err != nil {
		return err
	}
	found, err := collectImageRows(rows, false)
	if err != nil {
		return err
	}
	items, err := s.hydrateImages(ctx, s.db, orderByIDs(ids, found, func(row imageRow) int64 { return row.ID }), opts)
	if err != nil {
		return err
	}
	meta.Items = items
	if wrap != nil {
		writeJSON(w, http.StatusOK, wrap(meta))
		return nil
	}
	writeJSON(w, http.StatusOK, meta)
	return nil
}

func (s *Server) followHandler(kind followKind, follow bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, err := parseID(r.PathValue("id"))
		if err != nil {
			RouteNotFound(w, r)
			return
		}
		ident := IdentityFromContext(r.Context())
		if err := s.setFollow(r.Context(), kind, ident.UserID, id, follow); err != nil {
			s.writeDomainError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func (s *Server) setFollow(ctx context.Context, kind followKind, userID, id int64, follow bool) error {
	if !follow {
		_, err := s.db.Exec(ctx, kind.remove, userID, id)
		return err
	}
	missing := errNotFound(fmt.Sprintf("%s with ID %d not found.", kind.name, id))
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('follows'), $1::int)`, int32(userID)); err != nil {
			return err
		}
		var exists bool
		if err := tx.QueryRow(ctx, kind.exists, id).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return missing
		}
		if _, err := tx.Exec(ctx, `INSERT INTO "FollowMarks" ("UserId","SeenAt") VALUES ($1, now()) ON CONFLICT DO NOTHING`, userID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, kind.insert, userID, id); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(ctx, countFollows, userID).Scan(&n); err != nil {
			return err
		}
		if n > s.cfg.Limits.MaxFollowsPerUser {
			return errConflict(fmt.Sprintf("You can follow at most %d tags and artists.", s.cfg.Limits.MaxFollowsPerUser))
		}
		return nil
	})
	if isForeignKeyViolation(err) {
		return missing
	}
	return err
}

type followedTag struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	Slug       string    `json:"slug"`
	FollowedAt time.Time `json:"followedAt"`
}

type followedArtist struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	FollowedAt time.Time `json:"followedAt"`
}

type followList struct {
	Tags      []followedTag    `json:"tags"`
	Artists   []followedArtist `json:"artists"`
	NewImages int64            `json:"newImages"`
	SeenAt    *time.Time       `json:"seenAt"`
}

func (s *Server) handleListFollows(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	res := followList{}
	b := &pgx.Batch{}
	b.Queue(`SELECT t."Id", t."Name", t."Slug", f."CreatedAt" FROM "TagFollows" f JOIN "Tags" t ON t."Id" = f."TagId" WHERE f."UserId" = $1 ORDER BY lower(t."Name"), t."Id"`, ident.UserID).
		Query(func(rows pgx.Rows) (err error) {
			res.Tags, err = pgx.CollectRows(rows, pgx.RowToStructByPos[followedTag])
			return err
		})
	b.Queue(`SELECT a."Id", a."Name", f."CreatedAt" FROM "ArtistFollows" f JOIN "Artists" a ON a."Id" = f."ArtistId" WHERE f."UserId" = $1 ORDER BY lower(a."Name"), a."Id"`, ident.UserID).
		Query(func(rows pgx.Rows) (err error) {
			res.Artists, err = pgx.CollectRows(rows, pgx.RowToStructByPos[followedArtist])
			return err
		})
	b.Queue(`SELECT "SeenAt" FROM "FollowMarks" WHERE "UserId" = $1`, ident.UserID).QueryRow(func(row pgx.Row) error {
		err := row.Scan(&res.SeenAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	if err := s.db.SendBatch(r.Context(), b).Close(); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if res.SeenAt != nil {
		t := followTargets{tags: []int64{}, artists: []int64{}}
		for _, tag := range res.Tags {
			t.tags = append(t.tags, tag.ID)
		}
		for _, artist := range res.Artists {
			t.artists = append(t.artists, artist.ID)
		}
		n, err := s.countNewImages(r.Context(), t, *res.SeenAt)
		if err != nil {
			s.writeDomainError(w, r, err)
			return
		}
		res.NewImages = n
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) nsfwCondition(r *http.Request) (string, error) {
	mode := "False"
	if v := queryGet(r, "isNsfw"); v != "" {
		var ok bool
		if mode, ok = enumValue(v, "False", "True", "All"); !ok {
			return "", errFieldValidation("isNsfw", "The value must be one of False, True, All.")
		}
	}
	switch mode {
	case "True":
		return `i."IsNsfw"`, nil
	case "All":
		return "TRUE", nil
	}
	return `NOT i."IsNsfw"`, nil
}

func (s *Server) handleFollowingImages(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, 30, s.cfg.Image.MaxPageSize)
	nsfw, err := s.nsfwCondition(r)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	targets, err := s.loadFollowTargets(ctx, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	list, err := s.followedImages(ctx, targets, nsfw)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	total := len(list.ids)
	offset := min(offsetOf(page, pageSize), total)
	meta := s.newPaginated(nil, page, pageSize, int64(total), s.cfg.Image.MaxPageSize, 30)
	if err := s.writeImageList(w, r, list, list.ids[offset:min(offset+pageSize, total)], meta, nil); err != nil {
		s.writeDomainError(w, r, err)
	}
}

func (s *Server) handleFollowingSeen(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	if _, err := s.db.Exec(r.Context(), `
		INSERT INTO "FollowMarks" ("UserId","SeenAt") VALUES ($1, now())
		ON CONFLICT ("UserId") DO UPDATE SET "SeenAt" = EXCLUDED."SeenAt"`, ident.UserID); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

const (
	recommendFavorites = 200
	recommendTags      = 10
	recommendArtists   = 6
	recommendMax       = 60
	tasteTTLFactor     = 20
)

const tasteQuery = `
	WITH liked AS (
		SELECT ai."ImageId" AS id FROM "AlbumItems" ai JOIN "Albums" al ON al."Id" = ai."AlbumId" AND al."IsDefault"
		WHERE al."UserId" = $1 ORDER BY ai."AddedAt" DESC LIMIT $2
	)
	SELECT kind, id, name, slug, hits FROM (
		(SELECT 0 AS kind, t."Id" AS id, t."Name" AS name, t."Slug" AS slug, COUNT(*) AS hits
		 FROM liked JOIN "ImageTag" it ON it."ImagesId" = liked.id JOIN "Tags" t ON t."Id" = it."TagsId" AND t."ReviewStatus" = 1
		 GROUP BY t."Id" ORDER BY hits DESC, t."Id" LIMIT 60)
		UNION ALL
		(SELECT 1, a."Id", a."Name", '', COUNT(*)
		 FROM liked JOIN "ArtistImage" ar ON ar."ImagesId" = liked.id JOIN "Artists" a ON a."Id" = ar."ArtistsId" AND a."ReviewStatus" = 1
		 GROUP BY a."Id" ORDER BY 5 DESC, 2 LIMIT 60)
	) taste`

type tasteEntry struct {
	Kind int
	ID   int64
	Name string
	Slug string
	Hits int64
}

type tasteWeight struct {
	entry  tasteEntry
	weight float64
}

type artistRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type recommendationBasis struct {
	Tags    []tagRef    `json:"tags"`
	Artists []artistRef `json:"artists"`
}

type recommendations struct {
	paginated
	Personalized bool                `json:"personalized"`
	BasedOn      recommendationBasis `json:"basedOn"`
}

type tasteList struct {
	ids          []int64
	personalized bool
	basedOn      recommendationBasis
}

func rankTaste(entries []tasteEntry, usage func(tasteEntry) int64, total int64, kind, limit int) []tasteWeight {
	out := []tasteWeight{}
	for _, e := range entries {
		if e.Kind != kind {
			continue
		}
		out = append(out, tasteWeight{entry: e, weight: tasteScore(e.Hits, usage(e), total)})
	}
	slices.SortStableFunc(out, func(a, b tasteWeight) int {
		switch {
		case a.weight > b.weight:
			return -1
		case a.weight < b.weight:
			return 1
		}
		return 0
	})
	return out[:min(len(out), limit)]
}

func (s *Server) handleRecommendedImages(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	limit, err := intParam(r, "pageSize", 24, 1, recommendMax)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	nsfw, err := s.nsfwCondition(r)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	taste, err := s.loadTaste(ctx, ident, nsfw)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	ids := taste.ids[:min(limit, len(taste.ids))]
	meta := s.newPaginated(nil, 1, max(len(ids), 1), int64(len(ids)), recommendMax, 24)
	list := &imageList{conds: `i."ReviewStatus" = 1 AND ` + nsfw}
	if err := s.writeImageList(w, r, list, ids, meta, func(page paginated) any {
		return recommendations{paginated: page, Personalized: taste.personalized, BasedOn: taste.basedOn}
	}); err != nil {
		s.writeDomainError(w, r, err)
	}
}

func (s *Server) loadTaste(ctx context.Context, ident *auth.Identity, nsfw string) (*tasteList, error) {
	day := time.Now().UTC().Format("2006-01-02")
	build := func(ctx context.Context) (*tasteList, int, error) {
		list, err := s.recommend(ctx, ident.UserID, nsfw, day)
		return list, 1, err
	}
	if !s.tasteLists.enabled() {
		list, _, err := build(ctx)
		return list, err
	}
	var favorites int64
	var latest *time.Time
	if err := s.db.QueryRow(ctx, `
		SELECT COUNT(*), MAX(ai."AddedAt") FROM "AlbumItems" ai JOIN "Albums" al ON al."Id" = ai."AlbumId" AND al."IsDefault"
		WHERE al."UserId" = $1`, ident.UserID).Scan(&favorites, &latest); err != nil {
		return nil, err
	}
	key := fmt.Sprintf("%d|%s|%s|%d", ident.UserID, nsfw, day, favorites)
	if latest != nil {
		key += "|" + strconv.FormatInt(latest.UnixMicro(), 36)
	}
	return s.tasteLists.load(ctx, key, 0, build)
}

func (s *Server) recommend(ctx context.Context, userID int64, nsfw, day string) (*tasteList, error) {
	res := &tasteList{basedOn: recommendationBasis{Tags: []tagRef{}, Artists: []artistRef{}}}
	rows, err := s.db.Query(ctx, tasteQuery, userID, recommendFavorites)
	if err != nil {
		return nil, err
	}
	entries, err := pgx.CollectRows(rows, pgx.RowToStructByPos[tasteEntry])
	if err != nil {
		return nil, err
	}
	if len(entries) > 0 {
		if err := s.fillTaste(ctx, userID, nsfw, day, entries, res); err != nil {
			return nil, err
		}
	}
	if res.personalized = len(res.ids) > 0; res.personalized {
		return res, nil
	}
	rows, err = s.db.Query(ctx, `SELECT i."Id" FROM "Images" i`+trendingJoin+` WHERE i."ReviewStatus" = 1 AND `+nsfw+trendingOrder+` LIMIT $1`, recommendMax)
	if err != nil {
		return nil, err
	}
	res.ids, err = collectIDs(rows)
	return res, err
}

func (s *Server) fillTaste(ctx context.Context, userID int64, nsfw, day string, entries []tasteEntry, res *tasteList) error {
	tagUse, err := s.poolTagUsage(ctx)
	if err != nil {
		return err
	}
	_, total, err := s.sampleImages(ctx, cardPoolFilter(""), 1)
	if err != nil {
		return err
	}
	tags := rankTaste(entries, func(e tasteEntry) int64 { return tagUse[e.ID] }, int64(total), 0, recommendTags)
	artists := rankTaste(entries, func(tasteEntry) int64 { return 1 }, int64(total), 1, recommendArtists)
	split := func(list []tasteWeight) (ids []int64, weights []float64) {
		ids, weights = []int64{}, []float64{}
		for _, t := range list {
			ids = append(ids, t.entry.ID)
			weights = append(weights, t.weight)
		}
		return ids, weights
	}
	tagIDs, tagWeights := split(tags)
	artistIDs, artistWeights := split(artists)
	for _, t := range tags[:min(len(tags), 5)] {
		res.basedOn.Tags = append(res.basedOn.Tags, tagRef{ID: t.entry.ID, Name: t.entry.Name, Slug: t.entry.Slug})
	}
	for _, t := range artists[:min(len(artists), 3)] {
		res.basedOn.Artists = append(res.basedOn.Artists, artistRef{ID: t.entry.ID, Name: t.entry.Name})
	}
	rows, err := s.db.Query(ctx, `
		WITH scored AS (
			SELECT image, SUM(weight) AS score FROM (
				SELECT it."ImagesId" AS image, w.weight FROM unnest($2::bigint[], $3::float8[]) AS w(id, weight) JOIN "ImageTag" it ON it."TagsId" = w.id
				UNION ALL
				SELECT ar."ImagesId", w.weight FROM unnest($4::bigint[], $5::float8[]) AS w(id, weight) JOIN "ArtistImage" ar ON ar."ArtistsId" = w.id
			) parts GROUP BY image ORDER BY score DESC LIMIT 5000
		)
		SELECT i."Id" FROM scored JOIN "Images" i ON i."Id" = scored.image
		WHERE i."ReviewStatus" = 1 AND `+nsfw+` AND i."UploaderId" IS DISTINCT FROM $1
			AND NOT EXISTS (
				SELECT 1 FROM "AlbumItems" x JOIN "Albums" al ON al."Id" = x."AlbumId" AND al."UserId" = $1
				WHERE x."ImageId" = i."Id")
		ORDER BY scored.score * (0.8 + 0.4 * (abs(hashtext(i."Id"::text || $6)::bigint) % 1000) / 1000.0) DESC, i."Id" DESC
		LIMIT $7`, userID, tagIDs, tagWeights, artistIDs, artistWeights, day+strconv.FormatInt(userID, 10), recommendMax)
	if err != nil {
		return err
	}
	res.ids, err = collectIDs(rows)
	return err
}

func tasteScore(hits, usage, total int64) float64 {
	return float64(hits) * math.Log(1+float64(max(total, 1))/float64(max(usage, 1)))
}
