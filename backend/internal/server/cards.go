package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

type rarity int

const (
	rarityCommon rarity = iota
	rarityUncommon
	rarityRare
	rarityEpic
	rarityLegendary
)

const (
	packSize         = 5
	packOddsScale    = 10_000
	packsToLegendary = 30
	maxBonusPacks    = 20
	starterBonus     = 1
	themeMinImages   = 10
	recycleMax       = 200
	showcaseMax      = 9
	cardsPageDefault = 36
	cardsPageMax     = 120
)

var (
	rarityNames        = [...]string{"Common", "Uncommon", "Rare", "Epic", "Legendary"}
	rarityOdds         = [...]int{6000, 2500, 1100, 340, 60}
	rarityLastCardOdds = [...]int{0, 0, 7700, 2000, 300}
	rarityRecycleValue = [...]int{5, 15, 40, 150, 600}
	rarityCraftCost    = [...]int{40, 100, 250, 900, 3600}
)

const (
	cardSourcePack  = 0
	cardSourceCraft = 1
	cardSourceTrade = 2
)

const cardPool = `i."ReviewStatus" = 1 AND NOT i."IsNsfw"`

const betterCopy = `EXISTS (SELECT 1 FROM "Cards" d WHERE d."UserId" = c."UserId" AND d."ImageId" = c."ImageId" AND (d."Rarity", -d."Print") > (c."Rarity", -c."Print"))`

const cardOffered = `EXISTS (SELECT 1 FROM "TradeOffers" o WHERE o."CardId" = c."Id")`

func (v rarity) String() string {
	if v < 0 || int(v) >= len(rarityNames) {
		return rarityNames[0]
	}
	return rarityNames[v]
}

func parseRarity(value string) (rarity, bool) {
	for i, name := range rarityNames {
		if strings.EqualFold(strings.TrimSpace(value), name) {
			return rarity(i), true
		}
	}
	return 0, false
}

func rarityParam(r *http.Request, key string) (*rarity, error) {
	v := strings.TrimSpace(queryGet(r, key))
	if v == "" {
		return nil, nil
	}
	parsed, ok := parseRarity(v)
	if !ok {
		return nil, errFieldValidation(key, "The rarity must be one of "+strings.Join(rarityNames[:], ", ")+".")
	}
	return &parsed, nil
}

func pickRarity(odds []int, roll int) rarity {
	for i, share := range odds {
		if roll < share {
			return rarity(i)
		}
		roll -= share
	}
	return rarityCommon
}

func rollPack(intn func(int) int, sinceLegendary int) [packSize]rarity {
	var out [packSize]rarity
	found := false
	for i := range out {
		odds := rarityOdds[:]
		if i == packSize-1 {
			odds = rarityLastCardOdds[:]
		}
		out[i] = pickRarity(odds, intn(packOddsScale))
		found = found || out[i] == rarityLegendary
	}
	if !found && sinceLegendary+1 >= packsToLegendary {
		out[packSize-1] = rarityLegendary
	}
	return out
}

func storedPacks(anchor, now time.Time, interval time.Duration, limit int) (int, *time.Time) {
	elapsed := max(now.Sub(anchor), 0)
	ready := int(min(int64(elapsed/interval), int64(limit)))
	if ready >= limit {
		return ready, nil
	}
	next := anchor.Add(interval * time.Duration(ready+1))
	return ready, &next
}

func consumeStoredPack(anchor, now time.Time, interval time.Duration, limit int) time.Time {
	if full := now.Add(-interval * time.Duration(limit)); anchor.Before(full) {
		anchor = full
	}
	return anchor.Add(interval)
}

type collector struct {
	userID           int64
	shards           int
	anchor           time.Time
	bonusPacks       int
	packsOpened      int64
	sinceLegendary   int
	legendariesFound int
	firstPrints      int
	crafted          int
	recycled         int64
	trades           int
	arenaVotes       int64
	arenaDayVotes    int
	arenaLeft        *int64
	arenaRight       *int64
	publicProfile    bool
	showcase         []int64
	now              time.Time
}

const collectorColumns = `co."Shards", co."PackAnchor", co."BonusPacks", co."PacksOpened", co."PacksSinceLegendary",
	co."LegendariesFound", co."FirstPrints", co."CardsCrafted", co."CardsRecycled", co."Trades", co."ArenaVotes",
	CASE WHEN co."ArenaDay" = (now() AT TIME ZONE 'UTC')::date THEN co."ArenaDayVotes" ELSE 0 END,
	co."ArenaLeft", co."ArenaRight", co."PublicProfile", co."Showcase", now()`

func scanCollector(row pgx.Row, userID int64) (*collector, error) {
	c := &collector{userID: userID}
	err := row.Scan(&c.shards, &c.anchor, &c.bonusPacks, &c.packsOpened, &c.sinceLegendary,
		&c.legendariesFound, &c.firstPrints, &c.crafted, &c.recycled, &c.trades, &c.arenaVotes,
		&c.arenaDayVotes, &c.arenaLeft, &c.arenaRight, &c.publicProfile, &c.showcase, &c.now)
	return c, err
}

func (s *Server) loadCollector(ctx context.Context, q querier, userID int64) (*collector, error) {
	c, err := scanCollector(q.QueryRow(ctx, `SELECT `+collectorColumns+` FROM "Collectors" co WHERE co."UserId" = $1`, userID), userID)
	if errors.Is(err, pgx.ErrNoRows) {
		now := time.Now().UTC()
		return &collector{userID: userID, anchor: s.fullPackAnchor(now), bonusPacks: starterBonus, showcase: []int64{}, now: now}, nil
	}
	return c, err
}

func (s *Server) fullPackAnchor(now time.Time) time.Time {
	return now.Add(-s.cfg.Cards.PackInterval * time.Duration(s.cfg.Cards.MaxStoredPacks))
}

func (s *Server) lockCollector(ctx context.Context, tx pgx.Tx, userID int64) (*collector, error) {
	if _, err := tx.Exec(ctx, `
		INSERT INTO "Collectors" ("UserId","PackAnchor","BonusPacks")
		VALUES ($1, now() - $2 * interval '1 second', $3)
		ON CONFLICT DO NOTHING`, userID, s.cfg.Cards.PackInterval.Seconds()*float64(s.cfg.Cards.MaxStoredPacks), starterBonus); err != nil {
		return nil, err
	}
	return scanCollector(tx.QueryRow(ctx, `SELECT `+collectorColumns+` FROM "Collectors" co WHERE co."UserId" = $1 FOR UPDATE`, userID), userID)
}

func (s *Server) cardsHandler(h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.cfg.Cards.Enabled {
			NotFound(w, r, "Trading cards are turned off on this server.")
			return
		}
		h(w, r)
	})
}

func (s *Server) cardsUserHandler(h http.HandlerFunc) http.Handler {
	return s.RequireAuth(s.cardsHandler(h))
}

func cardPoolFilter(tag string) *imageFilter {
	f := &imageFilter{
		isNsfw: "False", isAnimated: "All", orientation: "All", orderBy: "Random",
		reviewStatus: "Accepted", childrenReviewStatus: "Accepted",
	}
	if tag != "" {
		f.includedTags = []string{tag}
	}
	return f
}

func (s *Server) sampleImages(ctx context.Context, f *imageFilter, n int) ([]int64, int, error) {
	if s.imageLists.enabled() {
		p, err := s.pickImages(ctx, f, 1, n)
		if err != nil {
			return nil, 0, err
		}
		return p.ids, p.total, nil
	}
	rows, total, err := s.queryImagePage(ctx, f, nil, nil, 1, n)
	if err != nil {
		return nil, 0, err
	}
	return imageRowIDs(rows), int(total), nil
}

func (s *Server) eligibleImages(ctx context.Context, q querier, ids []int64) (map[int64]bool, error) {
	rows, err := q.Query(ctx, `SELECT i."Id" FROM "Images" i WHERE i."Id" = ANY($1) AND `+cardPool, ids)
	if err != nil {
		return nil, err
	}
	found, err := collectIDs(rows)
	if err != nil {
		return nil, err
	}
	out := make(map[int64]bool, len(found))
	for _, id := range found {
		out[id] = true
	}
	return out, nil
}

func (s *Server) poolImages(ctx context.Context, ids []int64, ident *auth.Identity) (map[int64]*imageDto, error) {
	out := make(map[int64]*imageDto, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.db.Query(ctx, `SELECT `+imageColumns+` FROM "Images" i WHERE i."Id" = ANY($1) AND `+cardPool, ids)
	if err != nil {
		return nil, err
	}
	found, err := collectImageRows(rows, false)
	if err != nil {
		return nil, err
	}
	dtos, err := s.hydrateImages(ctx, s.db, found, hydrateOptions{ident: ident, withUserData: true})
	if err != nil {
		return nil, err
	}
	for i := range dtos {
		out[dtos[i].ID] = &dtos[i]
	}
	return out, nil
}

type cardRow struct {
	id         int64
	userID     int64
	imageID    int64
	rarity     rarity
	print      int
	source     int
	obtainedAt time.Time
	copies     int64
	offered    bool
}

const cardColumns = `c."Id", c."UserId", c."ImageId", c."Rarity", c."Print", c."Source", c."ObtainedAt",
	(SELECT COUNT(*) FROM "Cards" n WHERE n."UserId" = c."UserId" AND n."ImageId" = c."ImageId"), ` + cardOffered

func (c *cardRow) dest() []any {
	return []any{&c.id, &c.userID, &c.imageID, &c.rarity, &c.print, &c.source, &c.obtainedAt, &c.copies, &c.offered}
}

type cardDto struct {
	ID           int64     `json:"id"`
	Rarity       string    `json:"rarity"`
	Print        int       `json:"print"`
	Source       string    `json:"source"`
	ObtainedAt   time.Time `json:"obtainedAt"`
	Copies       int64     `json:"copies"`
	IsOffered    bool      `json:"isOffered"`
	RecycleValue int       `json:"recycleValue"`
	Image        *imageDto `json:"image"`
}

func cardSourceString(v int) string {
	switch v {
	case cardSourceCraft:
		return "Crafted"
	case cardSourceTrade:
		return "Trade"
	default:
		return "Pack"
	}
}

func (c *cardRow) dto(img *imageDto) cardDto {
	return cardDto{
		ID: c.id, Rarity: c.rarity.String(), Print: c.print, Source: cardSourceString(c.source), ObtainedAt: c.obtainedAt,
		Copies: c.copies, IsOffered: c.offered, RecycleValue: rarityRecycleValue[c.rarity], Image: img,
	}
}

func collectCards(rows pgx.Rows) ([]cardRow, error) {
	defer rows.Close()
	out := []cardRow{}
	for rows.Next() {
		var c cardRow
		if err := rows.Scan(c.dest()...); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Server) cardDtos(ctx context.Context, cards []cardRow, ident *auth.Identity) ([]cardDto, error) {
	ids := make([]int64, len(cards))
	for i := range cards {
		ids[i] = cards[i].imageID
	}
	images, err := s.poolImages(ctx, ids, ident)
	if err != nil {
		return nil, err
	}
	out := make([]cardDto, 0, len(cards))
	for i := range cards {
		if img := images[cards[i].imageID]; img != nil {
			out = append(out, cards[i].dto(img))
		}
	}
	return out, nil
}

func (s *Server) mintCard(b *pgx.Batch, userID, imageID int64, rar rarity, source int, done func(cardRow)) {
	b.Queue(`
		WITH printed AS (
			INSERT INTO "CardPrints" ("ImageId","Printed") VALUES ($2, 1)
			ON CONFLICT ("ImageId") DO UPDATE SET "Printed" = "CardPrints"."Printed" + 1
			RETURNING "Printed"
		)
		INSERT INTO "Cards" ("UserId","ImageId","Rarity","Print","Source")
		SELECT $1, $2, $3, printed."Printed", $4 FROM printed
		RETURNING "Id", "Print", "ObtainedAt"`, userID, imageID, int(rar), source).QueryRow(func(row pgx.Row) error {
		c := cardRow{userID: userID, imageID: imageID, rarity: rar, source: source, copies: 1}
		if err := row.Scan(&c.id, &c.print, &c.obtainedAt); err != nil {
			return err
		}
		done(c)
		return nil
	})
}

func imageGone(id int64) error {
	return errNotFound(fmt.Sprintf("Image with ID %d is not available as a card.", id))
}
