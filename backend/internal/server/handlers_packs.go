package server

import (
	"cmp"
	"errors"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Server) RegisterCardRoutes() {
	s.Handle("GET /packs/rules", http.HandlerFunc(s.handleCardRules))
	s.Handle("GET /packs", s.cardsUserHandler(s.handlePackStatus))
	s.Handle("POST /packs/open", s.cardsUserHandler(s.handleOpenPack))

	s.Handle("GET /cards", s.cardsUserHandler(s.handleListCards))
	s.Handle("GET /cards/summary", s.cardsUserHandler(s.handleCardSummary))
	s.Handle("GET /cards/sets", s.cardsUserHandler(s.handleCardSets))
	s.Handle("GET /cards/{id}", s.cardsUserHandler(s.handleGetCard))
	s.Handle("POST /cards/recycle", s.cardsUserHandler(s.handleRecycleCards))
	s.Handle("POST /cards/craft", s.cardsUserHandler(s.handleCraftCard))
	s.Handle("GET /images/{id}/card", s.cardsHandler(s.handleImageCard))

	s.Handle("GET /trades", s.cardsUserHandler(s.handleListTrades))
	s.Handle("POST /trades", s.cardsUserHandler(s.handleCreateTrade))
	s.Handle("DELETE /trades/{id}", s.cardsUserHandler(s.handleDeleteTrade))
	s.Handle("POST /trades/{id}/accept", s.cardsUserHandler(s.handleAcceptTrade))

	s.Handle("GET /arena/pair", s.cardsUserHandler(s.handleArenaPair))
	s.Handle("POST /arena/votes", s.cardsUserHandler(s.handleArenaVote))
	s.Handle("GET /arena/leaderboard", s.cardsHandler(s.handleArenaLeaderboard))
}

type rarityRule struct {
	Rarity       string  `json:"rarity"`
	Chance       float64 `json:"chance"`
	LastCard     float64 `json:"lastCardChance"`
	RecycleValue int     `json:"recycleValue"`
	CraftCost    int     `json:"craftCost"`
}

type cardRules struct {
	Enabled             bool         `json:"enabled"`
	CardsPerPack        int          `json:"cardsPerPack"`
	PackIntervalSeconds int64        `json:"packIntervalSeconds"`
	MaxStoredPacks      int          `json:"maxStoredPacks"`
	PacksToLegendary    int          `json:"packsToLegendary"`
	ArenaDailyGoal      int          `json:"arenaDailyGoal"`
	ThemeMinImages      int          `json:"themeMinImages"`
	Rarities            []rarityRule `json:"rarities"`
}

func (s *Server) cardRules() cardRules {
	rules := cardRules{
		Enabled: s.cfg.Cards.Enabled, CardsPerPack: packSize, PackIntervalSeconds: int64(s.cfg.Cards.PackInterval.Seconds()),
		MaxStoredPacks: s.cfg.Cards.MaxStoredPacks, PacksToLegendary: packsToLegendary, ArenaDailyGoal: s.cfg.Cards.ArenaDailyGoal,
		ThemeMinImages: themeMinImages,
	}
	for i, name := range rarityNames {
		rules.Rarities = append(rules.Rarities, rarityRule{
			Rarity: name, Chance: float64(rarityOdds[i]) / packOddsScale, LastCard: float64(rarityLastCardOdds[i]) / packOddsScale,
			RecycleValue: rarityRecycleValue[i], CraftCost: rarityCraftCost[i],
		})
	}
	return rules
}

func (s *Server) handleCardRules(w http.ResponseWriter, r *http.Request) {
	writePublicJSON(w, r, s.cardRules())
}

type packStatus struct {
	Available             int        `json:"available"`
	Stored                int        `json:"stored"`
	MaxStored             int        `json:"maxStored"`
	Bonus                 int        `json:"bonus"`
	NextPackAt            *time.Time `json:"nextPackAt"`
	ServerTime            time.Time  `json:"serverTime"`
	Shards                int        `json:"shards"`
	PacksOpened           int64      `json:"packsOpened"`
	PacksUntilLegendary   int        `json:"packsUntilLegendary"`
	ArenaVotesToday       int        `json:"arenaVotesToday"`
	ArenaVotesForNextPack int        `json:"arenaVotesForBonusPack"`
}

func (s *Server) packStatusOf(c *collector) packStatus {
	stored, next := storedPacks(c.anchor, c.now, s.cfg.Cards.PackInterval, s.cfg.Cards.MaxStoredPacks)
	return packStatus{
		Available: stored + c.bonusPacks, Stored: stored, MaxStored: s.cfg.Cards.MaxStoredPacks, Bonus: c.bonusPacks,
		NextPackAt: next, ServerTime: c.now, Shards: c.shards, PacksOpened: c.packsOpened,
		PacksUntilLegendary: max(packsToLegendary-c.sinceLegendary, 1),
		ArenaVotesToday:     c.arenaDayVotes, ArenaVotesForNextPack: max(s.cfg.Cards.ArenaDailyGoal-c.arenaDayVotes, 0),
	}
}

func (s *Server) handlePackStatus(w http.ResponseWriter, r *http.Request) {
	c, err := s.loadCollector(r.Context(), s.db, IdentityFromContext(r.Context()).UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, s.packStatusOf(c))
}

type openPackRequest struct {
	Tag string `json:"tag"`
}

type drawnCard struct {
	cardDto
	IsNew bool `json:"isNew"`
}

type openPackResult struct {
	Cards []drawnCard `json:"cards"`
	Theme *string     `json:"theme"`
	Packs packStatus  `json:"packs"`
}

func decodeOptionalJSON(r *http.Request, v any) error {
	if err := decodeJSON(r, v); err != nil && !errors.Is(err, io.EOF) {
		return errBadRequest("The request body is not valid JSON.")
	}
	return nil
}

func (s *Server) handleOpenPack(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req openPackRequest
	if err := decodeOptionalJSON(r, &req); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	tag := strings.ToLower(strings.TrimSpace(req.Tag))
	if len(tag) > 100 {
		s.writeDomainError(w, r, errFieldValidation("tag", "Unknown tag."))
		return
	}
	drawn, total, err := s.sampleImages(ctx, cardPoolFilter(tag), packSize)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if tag != "" && total < themeMinImages {
		s.writeDomainError(w, r, errFieldValidation("tag", fmt.Sprintf("A theme needs at least %d images with this tag.", themeMinImages)))
		return
	}
	if total == 0 {
		s.writeDomainError(w, r, errConflict("There are no images to draw yet."))
		return
	}

	var status packStatus
	cards := make([]cardRow, 0, packSize)
	fresh := map[int64]bool{}
	var wait time.Duration
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		c, err := s.lockCollector(ctx, tx, ident.UserID)
		if err != nil {
			return err
		}
		interval, limit := s.cfg.Cards.PackInterval, s.cfg.Cards.MaxStoredPacks
		stored, next := storedPacks(c.anchor, c.now, interval, limit)
		switch {
		case stored > 0:
			c.anchor = consumeStoredPack(c.anchor, c.now, interval, limit)
		case c.bonusPacks > 0:
			c.bonusPacks--
		default:
			wait = next.Sub(c.now)
			return errConflict("No pack is ready yet. The next one is ready at " + next.UTC().Format(time.RFC3339) + ".")
		}

		eligible, err := s.eligibleImages(ctx, tx, drawn)
		if err != nil {
			return err
		}
		images := slices.DeleteFunc(slices.Clone(drawn), func(id int64) bool { return !eligible[id] })
		if len(images) == 0 {
			return errConflict("The images of this pack are no longer available. Please try again.")
		}
		rows, err := tx.Query(ctx, `SELECT DISTINCT "ImageId" FROM "Cards" WHERE "UserId" = $1 AND "ImageId" = ANY($2)`, ident.UserID, images)
		if err != nil {
			return err
		}
		owned, err := collectIDs(rows)
		if err != nil {
			return err
		}
		for _, id := range images {
			fresh[id] = !slices.Contains(owned, id)
		}

		type slot struct {
			image    int64
			rarity   rarity
			position int
		}
		slots := make([]slot, packSize)
		for i, rar := range rollPack(rand.IntN, c.sinceLegendary) {
			slots[i] = slot{image: images[i%len(images)], rarity: rar, position: i}
		}
		slices.SortStableFunc(slots, func(a, b slot) int { return cmp.Compare(a.image, b.image) })
		cards = make([]cardRow, packSize)
		b := &pgx.Batch{}
		for _, sl := range slots {
			s.mintCard(b, ident.UserID, sl.image, sl.rarity, cardSourcePack, func(card cardRow) { cards[sl.position] = card })
		}
		if err := tx.SendBatch(ctx, b).Close(); err != nil {
			return err
		}

		c.packsOpened++
		c.sinceLegendary++
		for i := range cards {
			if cards[i].rarity == rarityLegendary {
				c.legendariesFound++
				c.sinceLegendary = 0
			}
			if cards[i].print == 1 {
				c.firstPrints++
			}
		}
		status = s.packStatusOf(c)
		_, err = tx.Exec(ctx, `
			UPDATE "Collectors" SET "PackAnchor" = $2, "BonusPacks" = $3, "PacksOpened" = $4, "PacksSinceLegendary" = $5,
				"LegendariesFound" = $6, "FirstPrints" = $7
			WHERE "UserId" = $1`, ident.UserID, c.anchor, c.bonusPacks, c.packsOpened, c.sinceLegendary, c.legendariesFound, c.firstPrints)
		return err
	})
	if isForeignKeyViolation(err) {
		err = errConflict("One of the images was removed meanwhile. Please try again.")
	}
	if err != nil {
		if wait > 0 {
			w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
		}
		s.writeDomainError(w, r, err)
		return
	}

	dtos, err := s.cardDtos(ctx, cards, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	res := openPackResult{Cards: make([]drawnCard, 0, len(dtos)), Theme: orEmptyString(tag), Packs: status}
	for _, dto := range dtos {
		res.Cards = append(res.Cards, drawnCard{cardDto: dto, IsNew: fresh[dto.Image.ID]})
		fresh[dto.Image.ID] = false
	}
	writeJSON(w, http.StatusOK, res)
}
