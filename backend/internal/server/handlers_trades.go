package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/auth"
)

type tradeRow struct {
	id           int64
	createdAt    time.Time
	wantedImage  *int64
	wantedRarity rarity
	ownerID      int64
	ownerName    string
	ownerAvatar  *string
	ownerPublic  bool
	acceptable   bool
	card         cardRow
}

type tradeDto struct {
	ID           int64           `json:"id"`
	Card         cardDto         `json:"card"`
	WantedRarity string          `json:"wantedRarity"`
	WantedImage  *imageDto       `json:"wantedImage"`
	Owner        *userMinimalDto `json:"owner"`
	IsMine       bool            `json:"isMine"`
	CanAccept    bool            `json:"canAccept"`
	CreatedAt    time.Time       `json:"createdAt"`
}

const tradeFrom = `
	FROM "TradeOffers" t
	JOIN "Cards" c ON c."Id" = t."CardId"
	JOIN "Images" i ON i."Id" = c."ImageId" AND ` + cardPool + `
	JOIN "Users" u ON u."Id" = t."UserId" AND NOT u."IsBlacklisted"
	LEFT JOIN "Collectors" co ON co."UserId" = t."UserId"`

const tradeWantedVisible = `(t."WantedImageId" IS NULL OR EXISTS (SELECT 1 FROM "Images" i WHERE i."Id" = t."WantedImageId" AND ` + cardPool + `))`

const tradeAcceptable = `(t."UserId" <> $1 AND (
	(t."WantedImageId" IS NULL AND t."WantedRarity" <= $2)
	OR EXISTS (
		SELECT 1 FROM "Cards" m WHERE m."UserId" = $1 AND m."ImageId" = t."WantedImageId" AND m."Rarity" >= t."WantedRarity"
			AND NOT EXISTS (SELECT 1 FROM "TradeOffers" x WHERE x."CardId" = m."Id"))))`

func (s *Server) bestTradableRarity(ctx context.Context, userID int64) (int, error) {
	best := -1
	err := s.db.QueryRow(ctx, `
		SELECT c."Rarity" FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId" AND `+cardPool+`
		WHERE c."UserId" = $1 AND NOT `+cardOffered+` ORDER BY c."Rarity" DESC LIMIT 1`, userID).Scan(&best)
	if errors.Is(err, pgx.ErrNoRows) {
		return -1, nil
	}
	return best, err
}

func (s *Server) queryTrades(ctx context.Context, where, order string, args ...any) ([]tradeRow, error) {
	rows, err := s.db.Query(ctx, `
		SELECT t."Id", t."CreatedAt", t."WantedImageId", t."WantedRarity", t."UserId", u."Name", u."AvatarUrl",
			COALESCE(co."PublicProfile", FALSE), `+tradeAcceptable+`, `+cardColumns+tradeFrom+`
		WHERE `+tradeWantedVisible+` AND `+where+order, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []tradeRow{}
	for rows.Next() {
		var t tradeRow
		dest := append([]any{&t.id, &t.createdAt, &t.wantedImage, &t.wantedRarity, &t.ownerID, &t.ownerName, &t.ownerAvatar,
			&t.ownerPublic, &t.acceptable}, t.card.dest()...)
		if err := rows.Scan(dest...); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Server) tradeDtos(ctx context.Context, trades []tradeRow, ident *auth.Identity) ([]tradeDto, error) {
	ids := make([]int64, 0, len(trades)*2)
	for i := range trades {
		ids = append(ids, trades[i].card.imageID)
		if trades[i].wantedImage != nil {
			ids = append(ids, *trades[i].wantedImage)
		}
	}
	images, err := s.poolImages(ctx, ids, ident)
	if err != nil {
		return nil, err
	}
	out := make([]tradeDto, 0, len(trades))
	for i := range trades {
		t := &trades[i]
		img := images[t.card.imageID]
		if img == nil {
			continue
		}
		dto := tradeDto{
			ID: t.id, Card: t.card.dto(img), WantedRarity: t.wantedRarity.String(), IsMine: t.ownerID == ident.UserID,
			CanAccept: t.acceptable, CreatedAt: t.createdAt,
		}
		if !dto.IsMine {
			dto.Card.Copies = 0
		}
		if t.wantedImage != nil {
			if dto.WantedImage = images[*t.wantedImage]; dto.WantedImage == nil {
				continue
			}
		}
		if t.ownerPublic || dto.IsMine {
			dto.Owner = &userMinimalDto{ID: t.ownerID, Name: t.ownerName, AvatarURL: t.ownerAvatar}
		}
		out = append(out, dto)
	}
	return out, nil
}

func (s *Server) handleListTrades(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	page, pageSize := s.paginationParams(r, 24, 100)
	scope := "All"
	if v := queryGet(r, "scope"); v != "" {
		var ok bool
		if scope, ok = enumValue(v, "All", "Acceptable", "Mine"); !ok {
			invalidEnumProblem(w, r, "scope", v)
			return
		}
	}
	best, err := s.bestTradableRarity(ctx, ident.UserID)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	a := &sqlArgs{}
	me := a.add(ident.UserID)
	conds := []string{me + `::bigint IS NOT NULL AND ` + a.add(best) + `::int IS NOT NULL`}
	switch scope {
	case "Acceptable":
		conds = append(conds, tradeAcceptable)
	case "Mine":
		conds = append(conds, `t."UserId" = `+me)
	}
	rar, err := rarityParam(r, "rarity")
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if rar != nil {
		conds = append(conds, `c."Rarity" = `+a.add(int(*rar)))
	}
	if v := strings.TrimSpace(queryGet(r, "imageId")); v != "" {
		id, err := parseID(v)
		if err != nil {
			s.writeDomainError(w, r, errFieldValidation("imageId", "The image ID must be a number."))
			return
		}
		conds = append(conds, `c."ImageId" = `+a.add(id))
	}
	where := strings.Join(conds, " AND ")
	var total int64
	if err := s.db.QueryRow(ctx, `SELECT COUNT(*)`+tradeFrom+` WHERE `+tradeWantedVisible+` AND `+where, a.args...).Scan(&total); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	trades, err := s.queryTrades(ctx, where, fmt.Sprintf(` ORDER BY t."CreatedAt" DESC, t."Id" DESC LIMIT %d OFFSET %d`, pageSize, offsetOf(page, pageSize)), a.args...)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items, err := s.tradeDtos(ctx, trades, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, s.newPaginated(items, page, pageSize, total, 100, 24))
}

type createTradeRequest struct {
	CardID        int64  `json:"cardId"`
	WantedRarity  string `json:"wantedRarity"`
	WantedImageID *int64 `json:"wantedImageId"`
}

func (s *Server) handleCreateTrade(w http.ResponseWriter, r *http.Request) {
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req createTradeRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	wanted := rarityCommon
	if req.WantedRarity != "" {
		var ok bool
		if wanted, ok = parseRarity(req.WantedRarity); !ok {
			s.writeDomainError(w, r, errFieldValidation("wantedRarity", "The rarity must be one of "+strings.Join(rarityNames[:], ", ")+"."))
			return
		}
	}
	var id int64
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := s.lockCollector(ctx, tx, ident.UserID); err != nil {
			return err
		}
		card, err := lockTradeCard(ctx, tx, req.CardID, ident.UserID)
		if err != nil {
			return err
		}
		if req.WantedImageID != nil {
			if *req.WantedImageID == card.imageID && wanted <= card.rarity {
				return errFieldValidation("wantedImageId", "You already have this image in the wanted rarity or better.")
			}
			eligible, err := s.eligibleImages(ctx, tx, []int64{*req.WantedImageID})
			if err != nil {
				return err
			}
			if !eligible[*req.WantedImageID] {
				return imageGone(*req.WantedImageID)
			}
		}
		var open int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM "TradeOffers" WHERE "UserId" = $1`, ident.UserID).Scan(&open); err != nil {
			return err
		}
		if open >= s.cfg.Cards.MaxOffersPerUser {
			return errConflict(fmt.Sprintf("You can have at most %d open offers.", s.cfg.Cards.MaxOffersPerUser))
		}
		return tx.QueryRow(ctx, `
			INSERT INTO "TradeOffers" ("UserId","CardId","WantedImageId","WantedRarity") VALUES ($1,$2,$3,$4) RETURNING "Id"`,
			ident.UserID, req.CardID, req.WantedImageID, int(wanted)).Scan(&id)
	})
	if isForeignKeyViolation(err) {
		err = errConflict("The card or the wanted image was removed meanwhile.")
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	trades, err := s.queryTrades(ctx, `t."Id" = $3`, "", ident.UserID, -1, id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	items, err := s.tradeDtos(ctx, trades, ident)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if len(items) == 0 {
		s.writeDomainError(w, r, errConflict("The card or the wanted image was removed meanwhile."))
		return
	}
	w.Header().Set("Location", "/trades/"+strconv.FormatInt(id, 10))
	writeJSON(w, http.StatusCreated, items[0])
}

func lockTradeCard(ctx context.Context, tx pgx.Tx, cardID, userID int64) (*cardRow, error) {
	var c cardRow
	err := tx.QueryRow(ctx, `
		SELECT `+cardColumns+` FROM "Cards" c JOIN "Images" i ON i."Id" = c."ImageId" AND `+cardPool+`
		WHERE c."Id" = $1 AND c."UserId" = $2 FOR UPDATE OF c`, cardID, userID).Scan(c.dest()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound(fmt.Sprintf("Card with ID %d not found.", cardID))
	}
	if err != nil {
		return nil, err
	}
	if c.offered {
		return nil, errConflict(fmt.Sprintf("Card %d is already offered for trade.", cardID))
	}
	return &c, nil
}

func (s *Server) handleDeleteTrade(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r.PathValue("id"))
	if err != nil {
		RouteNotFound(w, r)
		return
	}
	ident := IdentityFromContext(r.Context())
	tag, err := s.db.Exec(r.Context(), `DELETE FROM "TradeOffers" WHERE "Id" = $1 AND ("UserId" = $2 OR $3)`, id, ident.UserID, isModerator(ident))
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		NotFound(w, r, fmt.Sprintf("Trade offer with ID %d not found.", id))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type acceptTradeRequest struct {
	CardID int64 `json:"cardId"`
}

type acceptTradeResult struct {
	Received cardDto `json:"received"`
}

func (s *Server) handleAcceptTrade(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r.PathValue("id"))
	if err != nil {
		RouteNotFound(w, r)
		return
	}
	ident := IdentityFromContext(r.Context())
	ctx := r.Context()
	var req acceptTradeRequest
	if err := decodeJSON(r, &req); err != nil {
		BadRequest(w, r, "The request body is not valid JSON.")
		return
	}
	var received int64
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var ownerID int64
		var wantedImage *int64
		var wantedRarity rarity
		err := tx.QueryRow(ctx, `
			SELECT t."UserId", t."CardId", t."WantedImageId", t."WantedRarity" FROM "TradeOffers" t
			JOIN "Users" u ON u."Id" = t."UserId" AND NOT u."IsBlacklisted"
			WHERE t."Id" = $1 FOR UPDATE OF t`, id).Scan(&ownerID, &received, &wantedImage, &wantedRarity)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound(fmt.Sprintf("Trade offer with ID %d not found. Somebody else may have been faster.", id))
		}
		if err != nil {
			return err
		}
		if ownerID == ident.UserID {
			return errInvalidOperation("You cannot accept your own offer.")
		}
		users := []int64{ownerID, ident.UserID}
		slices.Sort(users)
		for _, user := range users {
			if _, err := s.lockCollector(ctx, tx, user); err != nil {
				return err
			}
		}
		given, err := lockTradeCard(ctx, tx, req.CardID, ident.UserID)
		if err != nil {
			return err
		}
		if given.rarity < wantedRarity {
			return errConflict(fmt.Sprintf("The offer asks for a card of the rarity %s or better.", wantedRarity))
		}
		if wantedImage != nil && given.imageID != *wantedImage {
			return errConflict(fmt.Sprintf("The offer asks for a card of image #%d.", *wantedImage))
		}
		if _, err := tx.Exec(ctx, `DELETE FROM "TradeOffers" WHERE "Id" = $1`, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE "Cards" SET "UserId" = CASE WHEN "Id" = $1 THEN $3::bigint ELSE $4::bigint END, "Source" = $5, "ObtainedAt" = now()
			WHERE "Id" = $1 OR "Id" = $2`, received, given.id, ident.UserID, ownerID, cardSourceTrade); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE "Collectors" SET "Trades" = "Trades" + 1 WHERE "UserId" = ANY($1)`, users)
		return err
	})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	cards, err := s.loadCards(ctx, s.db, `c."Id" = $1`, received)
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
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeJSON(w, http.StatusOK, acceptTradeResult{Received: dtos[0]})
}
