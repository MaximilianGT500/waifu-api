package server

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (s *Server) handleListCards(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, cardsPageDefault, cardsPageMax)
	a := &sqlArgs{}
	conds := []string{`c."UserId" = ` + a.add(ident.UserID), cardPool}

	rar, err := rarityParam(r, "rarity")
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if rar != nil {
		conds = append(conds, `c."Rarity" = `+a.add(int(*rar)))
	}
	minRar, err := rarityParam(r, "minRarity")
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if minRar != nil {
		conds = append(conds, `c."Rarity" >= `+a.add(int(*minRar)))
	}
	if v := strings.TrimSpace(queryGet(r, "imageId")); v != "" {
		id, err := parseID(v)
		if err != nil {
			s.writeDomainError(w, r, errFieldValidation("imageId", "The image ID must be a number."))
			return
		}
		conds = append(conds, `c."ImageId" = `+a.add(id))
	}
	if tag := strings.ToLower(strings.TrimSpace(queryGet(r, "tag"))); tag != "" {
		conds = append(conds, `EXISTS (SELECT 1 FROM "ImageTag" it JOIN "Tags" t ON t."Id" = it."TagsId" WHERE it."ImagesId" = c."ImageId" AND t."ReviewStatus" = 1 AND t."Slug" = `+a.add(tag)+`)`)
	}
	switch {
	case queryBool(r, "duplicates", false):
		conds = append(conds, betterCopy)
	case queryBool(r, "unique", false):
		conds = append(conds, "NOT "+betterCopy)
	}
	if queryBool(r, "tradable", false) {
		conds = append(conds, "NOT "+cardOffered)
	}

	order := "Newest"
	if v := queryGet(r, "orderBy"); v != "" {
		var ok bool
		if order, ok = enumValue(v, "Newest", "Rarity", "Print", "Image", "Spare"); !ok {
			invalidEnumProblem(w, r, "orderBy", v)
			return
		}
	}
	orderSQL := map[string]string{
		"Newest": `c."ObtainedAt" DESC, c."Id" DESC`,
		"Rarity": `c."Rarity" DESC, c."Print" ASC, c."Id" DESC`,
		"Print":  `c."Print" ASC, c."Rarity" DESC, c."Id" DESC`,
		"Image":  `c."ImageId" DESC, c."Rarity" DESC, c."Print" ASC`,
		"Spare":  betterCopy + ` DESC, c."Rarity" ASC, c."Print" DESC, c."Id" ASC`,
	}[order]

	from := ` FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId" WHERE ` + strings.Join(conds, " AND ")
	var total int64
	var cards []cardRow
	b := &pgx.Batch{}
	b.Queue(`SELECT COUNT(*)`+from, a.args...).QueryRow(func(row pgx.Row) error { return row.Scan(&total) })
	b.Queue(`SELECT `+cardColumns+from+` ORDER BY `+orderSQL+fmt.Sprintf(" LIMIT %d OFFSET %d", pageSize, offsetOf(page, pageSize)), a.args...).
		Query(func(rows pgx.Rows) (err error) {
			cards, err = collectCards(rows)
			return err
		})
	if err := s.db.SendBatch(ctx, b).Close(); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items, err := s.cardDtos(ctx, cards, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, s.newPaginated(items, page, pageSize, total, cardsPageMax, cardsPageDefault))
}

func (s *Server) loadCards(ctx context.Context, q querier, where string, args ...any) ([]cardRow, error) {
	rows, err := q.Query(ctx, `SELECT `+cardColumns+` FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId" WHERE `+cardPool+` AND `+where, args...)
	if err != nil {
		return nil, err
	}
	return collectCards(rows)
}

func (s *Server) handleGetCard(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r.PathValue("id"))
	if err != nil {
		RouteNotFound(w, r)
		return
	}
	ident := IdentityFromContext(r.Context())
	cards, err := s.loadCards(r.Context(), s.db, `c."Id" = $1 AND c."UserId" = $2`, id, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items, err := s.cardDtos(r.Context(), cards, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if len(items) == 0 {
		NotFound(w, r, fmt.Sprintf("Card with ID %d not found.", id))
		return
	}
	writeJSON(w, http.StatusOK, items[0])
}

type achievement struct {
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Progress    int64  `json:"progress"`
	Goal        int64  `json:"goal"`
	Done        bool   `json:"done"`
}

func achievementsOf(c *collector, distinct int64) []achievement {
	list := []achievement{
		{Key: "first-pack", Name: "Fresh foil", Description: "Open your first pack.", Progress: c.packsOpened, Goal: 1},
		{Key: "packs-50", Name: "Foil on the floor", Description: "Open 50 packs.", Progress: c.packsOpened, Goal: 50},
		{Key: "cards-25", Name: "Nine-pocket page", Description: "Own cards of 25 different images.", Progress: distinct, Goal: 25},
		{Key: "cards-100", Name: "Full binder", Description: "Own cards of 100 different images.", Progress: distinct, Goal: 100},
		{Key: "cards-500", Name: "Second shelf", Description: "Own cards of 500 different images.", Progress: distinct, Goal: 500},
		{Key: "legendary-1", Name: "Hands shaking", Description: "Find a Legendary card in a pack.", Progress: int64(c.legendariesFound), Goal: 1},
		{Key: "legendary-10", Name: "Double sleeved", Description: "Find 10 Legendary cards in packs.", Progress: int64(c.legendariesFound), Goal: 10},
		{Key: "first-print-10", Name: "Hot off the press", Description: "Be the first to get print No. 1 of 10 images.", Progress: int64(c.firstPrints), Goal: 10},
		{Key: "craft-1", Name: "Made to order", Description: "Craft a card from shards.", Progress: int64(c.crafted), Goal: 1},
		{Key: "recycle-100", Name: "Tidy desk", Description: "Recycle 100 cards.", Progress: c.recycled, Goal: 100},
		{Key: "trade-1", Name: "Good deal", Description: "Complete a trade.", Progress: int64(c.trades), Goal: 1},
		{Key: "trade-25", Name: "Regular at the table", Description: "Complete 25 trades.", Progress: int64(c.trades), Goal: 25},
		{Key: "arena-100", Name: "Tough judge", Description: "Decide 100 arena duels.", Progress: c.arenaVotes, Goal: 100},
		{Key: "arena-1000", Name: "Final verdict", Description: "Decide 1,000 arena duels.", Progress: c.arenaVotes, Goal: 1000},
	}
	for i := range list {
		list[i].Done = list[i].Progress >= list[i].Goal
		list[i].Progress = min(list[i].Progress, list[i].Goal)
	}
	return list
}

type rarityCount struct {
	Rarity string `json:"rarity"`
	Count  int64  `json:"count"`
}

type duplicateSummary struct {
	Count  int64 `json:"count"`
	Shards int64 `json:"shards"`
}

type cardSummary struct {
	Cards        int64            `json:"cards"`
	Distinct     int64            `json:"distinct"`
	PoolSize     int              `json:"poolSize"`
	Rarities     []rarityCount    `json:"rarities"`
	Duplicates   duplicateSummary `json:"duplicates"`
	OpenTrades   int64            `json:"openTrades"`
	Packs        packStatus       `json:"packs"`
	Achievements []achievement    `json:"achievements"`
}

const recyclableDuplicate = betterCopy + ` AND NOT ` + cardOffered + ` AND c."Id" <> ALL($2::bigint[])`

func (s *Server) handleCardSummary(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	c, err := s.loadCollector(ctx, s.db, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	_, pool, err := s.sampleImages(ctx, cardPoolFilter(""), 1)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	res := cardSummary{PoolSize: pool, Packs: s.packStatusOf(c), Rarities: make([]rarityCount, len(rarityNames))}
	for i, name := range rarityNames {
		res.Rarities[i].Rarity = name
	}
	b := &pgx.Batch{}
	b.Queue(`
		SELECT c."Rarity", COUNT(*) FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId"
		WHERE c."UserId" = $1 AND `+cardPool+` GROUP BY c."Rarity"`, ident.UserID).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var rar int
			var n int64
			if err := rows.Scan(&rar, &n); err != nil {
				return err
			}
			res.Rarities[rar].Count = n
			res.Cards += n
		}
		return rows.Err()
	})
	b.Queue(`
		SELECT COUNT(DISTINCT c."ImageId") FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId"
		WHERE c."UserId" = $1 AND `+cardPool, ident.UserID).QueryRow(func(row pgx.Row) error { return row.Scan(&res.Distinct) })
	b.Queue(`SELECT COUNT(*) FROM "TradeOffers" WHERE "UserId" = $1`, ident.UserID).QueryRow(func(row pgx.Row) error { return row.Scan(&res.OpenTrades) })
	b.Queue(`
		SELECT c."Rarity", COUNT(*) FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId"
		WHERE c."UserId" = $1 AND `+cardPool+` AND `+recyclableDuplicate+` GROUP BY c."Rarity"`, ident.UserID, c.showcase).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var rar int
			var n int64
			if err := rows.Scan(&rar, &n); err != nil {
				return err
			}
			res.Duplicates.Count += n
			res.Duplicates.Shards += n * int64(rarityRecycleValue[rar])
		}
		return rows.Err()
	})
	if err := s.db.SendBatch(ctx, b).Close(); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	res.Achievements = achievementsOf(c, res.Distinct)
	writeJSON(w, http.StatusOK, res)
}

const poolTagUsageQuery = `
	SELECT it."TagsId", COUNT(*) FROM "ImageTag" it
	JOIN "Images" i ON i."Id" = it."ImagesId" AND ` + cardPool + `
	JOIN "Tags" t ON t."Id" = it."TagsId" AND t."ReviewStatus" = 1
	GROUP BY it."TagsId"`

func (s *Server) poolTagUsage(ctx context.Context) (map[int64]int64, error) {
	usage, err := s.loadUsage(ctx, "pool-tags", poolTagUsageQuery)
	if err != nil {
		return nil, err
	}
	if usage != nil {
		return usage.byID, nil
	}
	return s.tagCounts(ctx, poolTagUsageQuery)
}

func (s *Server) tagCounts(ctx context.Context, query string, args ...any) (map[int64]int64, error) {
	rows, err := s.db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]int64{}
	for rows.Next() {
		var id, n int64
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

type cardSet struct {
	Tag      tagRef `json:"tag"`
	Owned    int64  `json:"owned"`
	Total    int64  `json:"total"`
	CanTheme bool   `json:"canTheme"`
}

type tagRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
}

func (s *Server) handleCardSets(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, 30, 100)
	order := "Progress"
	if v := queryGet(r, "orderBy"); v != "" {
		var ok bool
		if order, ok = enumValue(v, "Progress", "Size", "Remaining"); !ok {
			invalidEnumProblem(w, r, "orderBy", v)
			return
		}
	}
	totals, err := s.poolTagUsage(ctx)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	owned, err := s.tagCounts(ctx, `
		SELECT it."TagsId", COUNT(DISTINCT c."ImageId") FROM "Cards" c
		JOIN "Images" i ON i."Id" = c."ImageId" AND `+cardPool+`
		JOIN "ImageTag" it ON it."ImagesId" = c."ImageId"
		WHERE c."UserId" = $1 GROUP BY it."TagsId"`, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	sets := make([]cardSet, 0, len(totals))
	for id, total := range totals {
		sets = append(sets, cardSet{Tag: tagRef{ID: id}, Owned: min(owned[id], total), Total: total, CanTheme: total >= themeMinImages})
	}
	slices.SortFunc(sets, func(a, b cardSet) int {
		var c int
		switch order {
		case "Size":
			c = cmp.Compare(b.Total, a.Total)
		case "Remaining":
			c = cmp.Or(cmp.Compare(boolToInt(a.Owned == a.Total), boolToInt(b.Owned == b.Total)),
				cmp.Compare(boolToInt(a.Owned == 0), boolToInt(b.Owned == 0)), cmp.Compare(a.Total-a.Owned, b.Total-b.Owned))
		default:
			c = cmp.Compare(b.Owned*a.Total, a.Owned*b.Total)
		}
		return cmp.Or(c, cmp.Compare(b.Owned, a.Owned), cmp.Compare(b.Total, a.Total), cmp.Compare(a.Tag.ID, b.Tag.ID))
	})
	total := len(sets)
	offset := offsetOf(page, pageSize)
	sets = sets[min(offset, total):min(offset+pageSize, total)]
	ids := make([]int64, len(sets))
	for i := range sets {
		ids[i] = sets[i].Tag.ID
	}
	rows, err := s.db.Query(ctx, `SELECT "Id","Name","Slug" FROM "Tags" WHERE "Id" = ANY($1)`, ids)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	tags, err := pgx.CollectRows(rows, pgx.RowToStructByPos[tagRef])
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	byID := make(map[int64]tagRef, len(tags))
	for _, t := range tags {
		byID[t.ID] = t
	}
	items := make([]cardSet, 0, len(sets))
	for _, set := range sets {
		if t, ok := byID[set.Tag.ID]; ok {
			set.Tag = t
			items = append(items, set)
		}
	}
	writeJSON(w, http.StatusOK, s.newPaginated(items, page, pageSize, int64(total), 100, 30))
}

type recycleRequest struct {
	CardIDs    []int64 `json:"cardIds"`
	Duplicates bool    `json:"duplicates"`
}

type recycleResult struct {
	Recycled int `json:"recycled"`
	Gained   int `json:"gained"`
	Shards   int `json:"shards"`
}

func (s *Server) handleRecycleCards(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req recycleRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	ids, ok := uniquePositive(req.CardIDs)
	if !ok || len(ids) > recycleMax || (len(ids) == 0) == !req.Duplicates {
		s.writeDomainError(w, r, errFieldValidation("cardIds", fmt.Sprintf("Send either 1 to %d card IDs or \"duplicates\": true.", recycleMax)))
		return
	}
	var res recycleResult
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		c, err := s.lockCollector(ctx, tx, ident.UserID)
		if err != nil {
			return err
		}
		var rows pgx.Rows
		if req.Duplicates {
			rows, err = tx.Query(ctx, `
				SELECT c."Id", c."Rarity", FALSE FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId"
				WHERE c."UserId" = $1 AND `+cardPool+` AND `+recyclableDuplicate, ident.UserID, c.showcase)
		} else {
			rows, err = tx.Query(ctx, `SELECT c."Id", c."Rarity", `+cardOffered+` FROM "Cards" c WHERE c."UserId" = $1 AND c."Id" = ANY($2)`, ident.UserID, ids)
		}
		if err != nil {
			return err
		}
		remove := []int64{}
		var id int64
		var rar rarity
		var offered bool
		if _, err := pgx.ForEachRow(rows, []any{&id, &rar, &offered}, func() error {
			if offered {
				return errConflict(fmt.Sprintf("Card %d is offered for trade. Withdraw the offer first.", id))
			}
			remove = append(remove, id)
			res.Gained += rarityRecycleValue[rar]
			return nil
		}); err != nil {
			return err
		}
		if !req.Duplicates && len(remove) != len(ids) {
			return errNotFound("One of the cards is not in your collection.")
		}
		if _, err := tx.Exec(ctx, `DELETE FROM "Cards" WHERE "Id" = ANY($1)`, remove); err != nil {
			return err
		}
		res.Recycled = len(remove)
		return tx.QueryRow(ctx, `
			UPDATE "Collectors" SET "Shards" = "Shards" + $2, "CardsRecycled" = "CardsRecycled" + $3 WHERE "UserId" = $1
			RETURNING "Shards"`, ident.UserID, res.Gained, res.Recycled).Scan(&res.Shards)
	})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

type craftRequest struct {
	ImageID int64  `json:"imageId"`
	Rarity  string `json:"rarity"`
}

type craftResult struct {
	Card   cardDto `json:"card"`
	Shards int     `json:"shards"`
}

func (s *Server) handleCraftCard(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req craftRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	rar, ok := parseRarity(req.Rarity)
	if !ok {
		s.writeDomainError(w, r, errFieldValidation("rarity", "The rarity must be one of "+strings.Join(rarityNames[:], ", ")+"."))
		return
	}
	cost := rarityCraftCost[rar]
	var card cardRow
	var shards int
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		c, err := s.lockCollector(ctx, tx, ident.UserID)
		if err != nil {
			return err
		}
		eligible, err := s.eligibleImages(ctx, tx, []int64{req.ImageID})
		if err != nil {
			return err
		}
		if !eligible[req.ImageID] {
			return imageGone(req.ImageID)
		}
		if c.shards < cost {
			return errConflict(fmt.Sprintf("A %s card costs %d shards, you have %d.", rar, cost, c.shards))
		}
		b := &pgx.Batch{}
		s.mintCard(b, ident.UserID, req.ImageID, rar, cardSourceCraft, func(minted cardRow) { card = minted })
		if err := tx.SendBatch(ctx, b).Close(); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			UPDATE "Collectors" SET "Shards" = "Shards" - $2, "CardsCrafted" = "CardsCrafted" + 1, "FirstPrints" = "FirstPrints" + $3
			WHERE "UserId" = $1 RETURNING "Shards"`, ident.UserID, cost, boolToInt(card.print == 1)).Scan(&shards)
	})
	if isForeignKeyViolation(err) {
		err = imageGone(req.ImageID)
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	cards, err := s.loadCards(ctx, s.db, `c."Id" = $1`, card.id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	dtos, err := s.cardDtos(ctx, cards, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if len(dtos) == 0 {
		s.writeDomainError(w, r, imageGone(req.ImageID))
		return
	}
	w.Header().Set("Location", "/cards/"+strconv.FormatInt(card.id, 10))
	writeJSON(w, http.StatusCreated, craftResult{Card: dtos[0], Shards: shards})
}

type arenaRecord struct {
	Rating int   `json:"rating"`
	Wins   int   `json:"wins"`
	Losses int   `json:"losses"`
	Rank   int64 `json:"rank"`
}

type ownedCard struct {
	ID     int64  `json:"id"`
	Rarity string `json:"rarity"`
	Print  int    `json:"print"`
}

type imageCardInfo struct {
	ImageID    int64         `json:"imageId"`
	Printed    int           `json:"printed"`
	Collectors int64         `json:"collectors"`
	Rarities   []rarityCount `json:"rarities"`
	Arena      *arenaRecord  `json:"arena"`
	Owned      []ownedCard   `json:"owned"`
}

func (s *Server) handleImageCard(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r.PathValue("id"))
	if err != nil {
		RouteNotFound(w, r)
		return
	}
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	res := imageCardInfo{ImageID: id, Rarities: make([]rarityCount, len(rarityNames)), Owned: []ownedCard{}}
	for i, name := range rarityNames {
		res.Rarities[i].Rarity = name
	}
	b := &pgx.Batch{}
	b.Queue(`
		SELECT COALESCE(p."Printed", 0), (SELECT COUNT(DISTINCT c."UserId") FROM "Cards" c WHERE c."ImageId" = i."Id")
		FROM "Images" i LEFT JOIN "CardPrints" p ON p."ImageId" = i."Id"
		WHERE i."Id" = $1 AND `+cardPool, id).QueryRow(func(row pgx.Row) error { return row.Scan(&res.Printed, &res.Collectors) })
	b.Queue(`SELECT "Rarity", COUNT(*) FROM "Cards" WHERE "ImageId" = $1 GROUP BY "Rarity"`, id).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var rar int
			var n int64
			if err := rows.Scan(&rar, &n); err != nil {
				return err
			}
			res.Rarities[rar].Count = n
		}
		return rows.Err()
	})
	if ident != nil {
		b.Queue(`SELECT "Id", "Rarity", "Print" FROM "Cards" WHERE "ImageId" = $1 AND "UserId" = $2 ORDER BY "Rarity" DESC, "Print" LIMIT 50`, id, ident.UserID).
			Query(func(rows pgx.Rows) error {
				for rows.Next() {
					var c ownedCard
					var rar rarity
					if err := rows.Scan(&c.ID, &rar, &c.Print); err != nil {
						return err
					}
					c.Rarity = rar.String()
					res.Owned = append(res.Owned, c)
				}
				return rows.Err()
			})
	}
	err = s.db.SendBatch(ctx, b).Close()
	if errors.Is(err, pgx.ErrNoRows) {
		err = imageGone(id)
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	ranking, err := s.loadArenaRanking(ctx)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	res.Arena = ranking.record(id)
	writePublicJSON(w, r, res)
}
