package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

const profileSessionDetail = "Changing the public profile requires a website session; API keys cannot do this."

func (s *Server) RegisterProfileRoutes() {
	s.Handle("GET /users/me/profile", s.cardsUserHandler(s.handleGetMyProfile))
	s.Handle("PUT /users/me/profile", s.requireSession(profileSessionDetail, s.cardsHandler(s.handlePutMyProfile)))
	s.Handle("GET /profiles", s.cardsHandler(s.handleListProfiles))
	s.Handle("GET /profiles/{id}", s.cardsHandler(s.handleGetProfile))
}

type profileSettings struct {
	IsPublic bool      `json:"isPublic"`
	Showcase []cardDto `json:"showcase"`
}

type profileStats struct {
	Cards       int64 `json:"cards"`
	Distinct    int64 `json:"distinct"`
	Legendaries int64 `json:"legendaries"`
	PacksOpened int64 `json:"packsOpened"`
	Trades      int64 `json:"trades"`
	ArenaVotes  int64 `json:"arenaVotes"`
	Uploads     int64 `json:"uploads"`
}

type profileDto struct {
	User         userMinimalDto `json:"user"`
	Stats        profileStats   `json:"stats"`
	Showcase     []cardDto      `json:"showcase"`
	Achievements []achievement  `json:"achievements"`
}

func (s *Server) showcaseCards(ctx context.Context, userID int64, ids []int64, ident *auth.Identity) ([]cardDto, error) {
	if len(ids) == 0 {
		return []cardDto{}, nil
	}
	cards, err := s.loadCards(ctx, s.db, `c."UserId" = $1 AND c."Id" = ANY($2)`, userID, ids)
	if err != nil {
		return nil, err
	}
	return s.cardDtos(ctx, orderByIDs(ids, cards, func(c cardRow) int64 { return c.id }), ident)
}

func (s *Server) writeMyProfile(w http.ResponseWriter, r *http.Request, c *collector) {
	ident := IdentityFromContext(r.Context())
	showcase, err := s.showcaseCards(r.Context(), ident.UserID, c.showcase, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, profileSettings{IsPublic: c.publicProfile, Showcase: showcase})
}

func (s *Server) handleGetMyProfile(w http.ResponseWriter, r *http.Request) {
	c, err := s.loadCollector(r.Context(), s.db, IdentityFromContext(r.Context()).UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	s.writeMyProfile(w, r, c)
}

type profileRequest struct {
	IsPublic *bool    `json:"isPublic"`
	Showcase *[]int64 `json:"showcase"`
}

func (s *Server) handlePutMyProfile(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req profileRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	var c *collector
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var err error
		if c, err = s.lockCollector(ctx, tx, ident.UserID); err != nil {
			return err
		}
		if req.IsPublic != nil {
			c.publicProfile = *req.IsPublic
		}
		if req.Showcase != nil {
			ids, ok := uniquePositive(*req.Showcase)
			if !ok || len(ids) > showcaseMax {
				return errFieldValidation("showcase", fmt.Sprintf("The showcase holds at most %d cards.", showcaseMax))
			}
			var owned int
			if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM "Cards" WHERE "UserId" = $1 AND "Id" = ANY($2)`, ident.UserID, ids).Scan(&owned); err != nil {
				return err
			}
			if owned != len(ids) {
				return errNotFound("One of the cards is not in your collection.")
			}
			c.showcase = ids
		}
		_, err = tx.Exec(ctx, `UPDATE "Collectors" SET "PublicProfile" = $2, "Showcase" = $3 WHERE "UserId" = $1`, ident.UserID, c.publicProfile, c.showcase)
		return err
	})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	s.writeMyProfile(w, r, c)
}

func (s *Server) handleGetProfile(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r.PathValue("id"))
	if err != nil {
		RouteNotFound(w, r)
		return
	}
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var res profileDto
	var visible bool
	err = s.db.QueryRow(ctx, `
		SELECT u."Id", u."Name", u."AvatarUrl", co."PublicProfile" AND NOT u."IsBlacklisted",
			(SELECT COUNT(*) FROM "Images" WHERE "UploaderId" = u."Id" AND "ReviewStatus" = 1)
		FROM "Users" u JOIN "Collectors" co ON co."UserId" = u."Id" WHERE u."Id" = $1`, id).
		Scan(&res.User.ID, &res.User.Name, &res.User.AvatarURL, &visible, &res.Stats.Uploads)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !visible) {
		NotFound(w, r, fmt.Sprintf("There is no public profile with ID %d.", id))
		return
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	c, err := s.loadCollector(ctx, s.db, id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if err := s.db.QueryRow(ctx, `
		SELECT COUNT(*), COUNT(DISTINCT c."ImageId"), COUNT(*) FILTER (WHERE c."Rarity" = 4)
		FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId" WHERE c."UserId" = $1 AND `+cardPool, id).
		Scan(&res.Stats.Cards, &res.Stats.Distinct, &res.Stats.Legendaries); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if res.Showcase, err = s.showcaseCards(ctx, id, c.showcase, ident); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	for i := range res.Showcase {
		res.Showcase[i].Copies = 0
	}
	res.Stats.PacksOpened, res.Stats.Trades, res.Stats.ArenaVotes = c.packsOpened, int64(c.trades), c.arenaVotes
	res.Achievements = []achievement{}
	for _, a := range achievementsOf(c, res.Stats.Distinct) {
		if a.Done {
			res.Achievements = append(res.Achievements, a)
		}
	}
	writePublicJSON(w, r, res)
}

type profileEntry struct {
	Rank        int64          `json:"rank"`
	User        userMinimalDto `json:"user"`
	Distinct    int64          `json:"distinct"`
	Legendaries int64          `json:"legendaries"`
}

const profileRankMax = 500

func (s *Server) loadProfileRank(ctx context.Context, order string) (*rankedIDs, error) {
	orderSQL := `COUNT(DISTINCT c."ImageId") DESC, COUNT(*) FILTER (WHERE c."Rarity" = 4) DESC, co."UserId"`
	if order == "Legendaries" {
		orderSQL = `COUNT(*) FILTER (WHERE c."Rarity" = 4) DESC, COUNT(DISTINCT c."ImageId") DESC, co."UserId"`
	}
	build := func(ctx context.Context) (*rankedIDs, int, error) {
		rows, err := s.db.Query(ctx, `
			SELECT co."UserId" FROM "Collectors" co
			LEFT JOIN ("Cards" c JOIN "Images" i ON i."Id" = c."ImageId" AND `+cardPool+`) ON c."UserId" = co."UserId"
			WHERE co."PublicProfile" GROUP BY co."UserId" ORDER BY `+orderSQL+` LIMIT $1`, profileRankMax)
		if err != nil {
			return nil, 0, err
		}
		ids, err := collectIDs(rows)
		return &rankedIDs{ids: ids}, 1, err
	}
	if !s.profileRank.enabled() {
		list, _, err := build(ctx)
		return list, err
	}
	return s.profileRank.load(ctx, order, 0, build)
}

func (s *Server) handleListProfiles(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, 20, 100)
	order := "Distinct"
	if v := queryGet(r, "orderBy"); v != "" {
		var ok bool
		if order, ok = enumValue(v, "Distinct", "Legendaries"); !ok {
			invalidEnumProblem(w, r, "orderBy", v)
			return
		}
	}
	ranked, err := s.loadProfileRank(ctx, order)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	total := len(ranked.ids)
	offset := min(offsetOf(page, pageSize), total)
	ids := ranked.ids[offset:min(offset+pageSize, total)]
	rows, err := s.db.Query(ctx, `
		SELECT u."Id", u."Name", u."AvatarUrl", COUNT(DISTINCT c."ImageId"), COUNT(*) FILTER (WHERE c."Rarity" = 4)
		FROM "Collectors" co JOIN "Users" u ON u."Id" = co."UserId" AND NOT u."IsBlacklisted"
		LEFT JOIN ("Cards" c JOIN "Images" i ON i."Id" = c."ImageId" AND `+cardPool+`) ON c."UserId" = co."UserId"
		WHERE co."PublicProfile" AND co."UserId" = ANY($1) GROUP BY u."Id"`, ids)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	defer rows.Close()
	byID := make(map[int64]profileEntry, len(ids))
	for rows.Next() {
		var e profileEntry
		if err := rows.Scan(&e.User.ID, &e.User.Name, &e.User.AvatarURL, &e.Distinct, &e.Legendaries); err != nil {
			s.writeDomainError(w, r, err)
			return
		}
		byID[e.User.ID] = e
	}
	if err := rows.Err(); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items := make([]profileEntry, 0, len(ids))
	for i, id := range ids {
		if e, ok := byID[id]; ok {
			e.Rank = int64(offset + i + 1)
			items = append(items, e)
		}
	}
	writePublicJSON(w, r, s.newPaginated(items, page, pageSize, int64(total), 100, 20))
}
