package server

import (
	"context"
	"math"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

const (
	arenaStartRating    = 1000.0
	arenaCandidates     = 12
	arenaFastK          = 40.0
	arenaSlowK          = 20.0
	arenaSettledMatches = 20
)

func roundRating(v float64) int { return int(math.Round(v)) }

type arenaScore struct {
	rating  float64
	matches int
}

func (a arenaScore) k() float64 {
	if a.matches < arenaSettledMatches {
		return arenaFastK
	}
	return arenaSlowK
}

func arenaResult(winner, loser arenaScore) (float64, float64) {
	expected := 1 / (1 + math.Pow(10, (loser.rating-winner.rating)/400))
	return winner.rating + winner.k()*(1-expected), loser.rating - loser.k()*(1-expected)
}

func closestOpponent(own float64, candidates []int64, ratings map[int64]arenaScore) int64 {
	var best int64
	bestDistance := math.Inf(1)
	for _, id := range candidates {
		if d := math.Abs(scoreOf(ratings, id).rating - own); d < bestDistance {
			best, bestDistance = id, d
		}
	}
	return best
}

func scoreOf(ratings map[int64]arenaScore, id int64) arenaScore {
	if score, ok := ratings[id]; ok {
		return score
	}
	return arenaScore{rating: arenaStartRating}
}

func (s *Server) arenaScores(ctx context.Context, q querier, ids []int64) (map[int64]arenaScore, error) {
	rows, err := q.Query(ctx, `SELECT "ImageId", "Rating", "Wins" + "Losses" FROM "ArenaRatings" WHERE "ImageId" = ANY($1)`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[int64]arenaScore, len(ids))
	for rows.Next() {
		var id int64
		var score arenaScore
		if err := rows.Scan(&id, &score.rating, &score.matches); err != nil {
			return nil, err
		}
		out[id] = score
	}
	return out, rows.Err()
}

func (s *Server) newArenaPair(ctx context.Context) (int64, int64, error) {
	ids, _, err := s.sampleImages(ctx, cardPoolFilter(""), arenaCandidates)
	if err != nil {
		return 0, 0, err
	}
	if len(ids) < 2 {
		return 0, 0, errConflict("The arena needs at least two images.")
	}
	ratings, err := s.arenaScores(ctx, s.db, ids)
	if err != nil {
		return 0, 0, err
	}
	left := ids[0]
	return left, closestOpponent(scoreOf(ratings, left).rating, ids[1:], ratings), nil
}

type arenaContender struct {
	Rating int       `json:"rating"`
	Image  *imageDto `json:"image"`
}

type arenaPair struct {
	Left           arenaContender `json:"left"`
	Right          arenaContender `json:"right"`
	VotesToday     int            `json:"votesToday"`
	DailyGoal      int            `json:"dailyGoal"`
	VotesForBonus  int            `json:"votesForBonusPack"`
	TotalVotes     int64          `json:"totalVotes"`
	AvailablePacks int            `json:"availablePacks"`
}

func (s *Server) buildArenaPair(ctx context.Context, c *collector, left, right int64, ident *auth.Identity) (*arenaPair, error) {
	images, err := s.poolImages(ctx, []int64{left, right}, ident)
	if err != nil || images[left] == nil || images[right] == nil {
		return nil, err
	}
	ratings, err := s.arenaScores(ctx, s.db, []int64{left, right})
	if err != nil {
		return nil, err
	}
	status := s.packStatusOf(c)
	return &arenaPair{
		Left:       arenaContender{Rating: roundRating(scoreOf(ratings, left).rating), Image: images[left]},
		Right:      arenaContender{Rating: roundRating(scoreOf(ratings, right).rating), Image: images[right]},
		VotesToday: c.arenaDayVotes, DailyGoal: s.cfg.Cards.ArenaDailyGoal, VotesForBonus: status.ArenaVotesForNextPack,
		TotalVotes: c.arenaVotes, AvailablePacks: status.Available,
	}, nil
}

func (s *Server) dealArenaPair(ctx context.Context, c *collector, ident *auth.Identity) (*arenaPair, error) {
	for range 3 {
		left, right, err := s.newArenaPair(ctx)
		if err != nil {
			return nil, err
		}
		pair, err := s.buildArenaPair(ctx, c, left, right, ident)
		if err != nil {
			return nil, err
		}
		if pair == nil {
			continue
		}
		if _, err := s.db.Exec(ctx, `
			INSERT INTO "Collectors" ("UserId","PackAnchor","BonusPacks","ArenaLeft","ArenaRight")
			VALUES ($1, now() - $2 * interval '1 second', $3, $4, $5)
			ON CONFLICT ("UserId") DO UPDATE SET "ArenaLeft" = EXCLUDED."ArenaLeft", "ArenaRight" = EXCLUDED."ArenaRight"`,
			ident.UserID, s.cfg.Cards.PackInterval.Seconds()*float64(s.cfg.Cards.MaxStoredPacks), starterBonus, left, right); err != nil {
			return nil, err
		}
		return pair, nil
	}
	return nil, errConflict("The arena is being rebuilt. Please try again.")
}

func (s *Server) handleArenaPair(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	c, err := s.loadCollector(ctx, s.db, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	var pair *arenaPair
	if c.arenaLeft != nil && c.arenaRight != nil && !queryBool(r, "skip", false) {
		if pair, err = s.buildArenaPair(ctx, c, *c.arenaLeft, *c.arenaRight, ident); err != nil {
			s.writeDomainError(w, r, err)
			return
		}
	}
	if pair == nil {
		if pair, err = s.dealArenaPair(ctx, c, ident); err != nil {
			s.writeDomainError(w, r, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, pair)
}

type arenaVoteRequest struct {
	WinnerID int64 `json:"winnerId"`
	LoserID  int64 `json:"loserId"`
}

type arenaChange struct {
	ImageID int64 `json:"imageId"`
	Before  int   `json:"before"`
	After   int   `json:"after"`
}

type arenaVoteResult struct {
	Winner    arenaChange `json:"winner"`
	Loser     arenaChange `json:"loser"`
	BonusPack bool        `json:"bonusPack"`
	Next      *arenaPair  `json:"next"`
}

func (s *Server) handleArenaVote(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req arenaVoteRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	var res arenaVoteResult
	var c *collector
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var err error
		if c, err = s.lockCollector(ctx, tx, ident.UserID); err != nil {
			return err
		}
		dealt := c.arenaLeft != nil && c.arenaRight != nil &&
			((*c.arenaLeft == req.WinnerID && *c.arenaRight == req.LoserID) || (*c.arenaLeft == req.LoserID && *c.arenaRight == req.WinnerID))
		if !dealt || req.WinnerID == req.LoserID {
			return errConflict("This duel was already decided or never dealt to you. Get a new pair first.")
		}
		ids := []int64{req.WinnerID, req.LoserID}
		eligible, err := s.eligibleImages(ctx, tx, ids)
		if err != nil {
			return err
		}
		if !eligible[req.WinnerID] || !eligible[req.LoserID] {
			return errConflict("One of the images is no longer available. Get a new pair.")
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO "ArenaRatings" ("ImageId","Rating") SELECT v.id, $2 FROM unnest($1::bigint[]) AS v(id) ORDER BY v.id
			ON CONFLICT DO NOTHING`, ids, arenaStartRating); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT 1 FROM "ArenaRatings" WHERE "ImageId" = ANY($1) ORDER BY "ImageId" FOR UPDATE`, ids); err != nil {
			return err
		}
		scores, err := s.arenaScores(ctx, tx, ids)
		if err != nil {
			return err
		}
		winner, loser := scoreOf(scores, req.WinnerID), scoreOf(scores, req.LoserID)
		won, lost := arenaResult(winner, loser)
		if _, err := tx.Exec(ctx, `
			UPDATE "ArenaRatings" SET
				"Rating" = CASE WHEN "ImageId" = $1 THEN $3::float8 ELSE $4::float8 END,
				"Wins" = "Wins" + CASE WHEN "ImageId" = $1 THEN 1 ELSE 0 END,
				"Losses" = "Losses" + CASE WHEN "ImageId" = $1 THEN 0 ELSE 1 END,
				"UpdatedAt" = now()
			WHERE "ImageId" IN ($1, $2)`, req.WinnerID, req.LoserID, won, lost); err != nil {
			return err
		}
		res.Winner = arenaChange{ImageID: req.WinnerID, Before: roundRating(winner.rating), After: roundRating(won)}
		res.Loser = arenaChange{ImageID: req.LoserID, Before: roundRating(loser.rating), After: roundRating(lost)}

		c.arenaVotes++
		c.arenaDayVotes++
		if c.arenaDayVotes == s.cfg.Cards.ArenaDailyGoal && c.bonusPacks < maxBonusPacks {
			c.bonusPacks++
			res.BonusPack = true
		}
		_, err = tx.Exec(ctx, `
			UPDATE "Collectors" SET "ArenaVotes" = $2, "ArenaDay" = (now() AT TIME ZONE 'UTC')::date, "ArenaDayVotes" = $3,
				"BonusPacks" = $4, "ArenaLeft" = NULL, "ArenaRight" = NULL
			WHERE "UserId" = $1`, ident.UserID, c.arenaVotes, c.arenaDayVotes, c.bonusPacks)
		return err
	})
	if isForeignKeyViolation(err) {
		err = errConflict("One of the images is no longer available. Get a new pair.")
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if next, err := s.dealArenaPair(ctx, c, ident); err == nil {
		res.Next = next
	} else {
		s.log.Warn("dealing the next arena pair failed", "error", err)
	}
	writeJSON(w, http.StatusOK, res)
}

type arenaEntry struct {
	Rank   int64     `json:"rank"`
	Rating int       `json:"rating"`
	Wins   int       `json:"wins"`
	Losses int       `json:"losses"`
	Image  *imageDto `json:"image"`
}

type arenaRanking struct {
	entries []rankedImage
	byID    map[int64]int32
}

type rankedImage struct {
	id     int64
	rating float64
	wins   int
	losses int
}

func (r *arenaRanking) record(id int64) *arenaRecord {
	i, ok := r.byID[id]
	if !ok {
		return nil
	}
	e := r.entries[i]
	return &arenaRecord{Rating: roundRating(e.rating), Wins: e.wins, Losses: e.losses, Rank: int64(i) + 1}
}

func (s *Server) loadArenaRanking(ctx context.Context) (*arenaRanking, error) {
	build := func(ctx context.Context) (*arenaRanking, int, error) {
		rows, err := s.db.Query(ctx, `
			SELECT ar."ImageId", ar."Rating", ar."Wins", ar."Losses"
			FROM "ArenaRatings" ar JOIN "Images" i ON i."Id" = ar."ImageId" AND `+cardPool+`
			WHERE ar."Wins" + ar."Losses" > 0
			ORDER BY ar."Rating" DESC, ar."ImageId" DESC`)
		if err != nil {
			return nil, 0, err
		}
		ranking := &arenaRanking{byID: map[int64]int32{}}
		var e rankedImage
		_, err = pgx.ForEachRow(rows, []any{&e.id, &e.rating, &e.wins, &e.losses}, func() error {
			ranking.byID[e.id] = int32(len(ranking.entries))
			ranking.entries = append(ranking.entries, e)
			return nil
		})
		return ranking, 1, err
	}
	if !s.arenaRanks.enabled() {
		ranking, _, err := build(ctx)
		return ranking, err
	}
	return s.arenaRanks.load(ctx, "arena", 0, build)
}

func (s *Server) handleArenaLeaderboard(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, 24, 100)
	ranking, err := s.loadArenaRanking(ctx)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	total := len(ranking.entries)
	offset := min(offsetOf(page, pageSize), total)
	shown := ranking.entries[offset:min(offset+pageSize, total)]
	ids := make([]int64, len(shown))
	for i, e := range shown {
		ids[i] = e.id
	}
	images, err := s.poolImages(ctx, ids, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items := make([]arenaEntry, 0, len(shown))
	for i, e := range shown {
		if img := images[e.id]; img != nil {
			items = append(items, arenaEntry{Rank: int64(offset + i + 1), Rating: roundRating(e.rating), Wins: e.wins, Losses: e.losses, Image: img})
		}
	}
	writePublicJSON(w, r, s.newPaginated(items, page, pageSize, int64(total), 100, 24))
}
