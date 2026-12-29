package server

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/waifu-im/waifu-api/backend/internal/db"
)

type exportCard struct {
	ID         int64     `json:"id"`
	ImageID    int64     `json:"imageId"`
	Rarity     string    `json:"rarity"`
	Print      int       `json:"print"`
	Source     string    `json:"source"`
	ObtainedAt time.Time `json:"obtainedAt"`
}

type exportTrade struct {
	ID            int64     `json:"id"`
	CardID        int64     `json:"cardId"`
	WantedImageID *int64    `json:"wantedImageId"`
	WantedRarity  string    `json:"wantedRarity"`
	CreatedAt     time.Time `json:"createdAt"`
}

type exportCollection struct {
	Shards        int           `json:"shards"`
	PacksOpened   int64         `json:"packsOpened"`
	Trades        int           `json:"trades"`
	ArenaVotes    int64         `json:"arenaVotes"`
	PublicProfile bool          `json:"publicProfile"`
	Showcase      []int64       `json:"showcase"`
	Cards         []exportCard  `json:"cards"`
	TradeOffers   []exportTrade `json:"tradeOffers"`
}

type exportFollows struct {
	Tags    []followedTag    `json:"tags"`
	Artists []followedArtist `json:"artists"`
}

type exportShare struct {
	AlbumID   int64     `json:"albumId"`
	Token     string    `json:"token"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Server) exportCollecting(ctx context.Context, userID int64, out *accountExport) error {
	out.SharedAlbums = []exportShare{}
	out.Follows = exportFollows{Tags: []followedTag{}, Artists: []followedArtist{}}
	b := &pgx.Batch{}
	var c *collector
	b.Queue(`SELECT `+collectorColumns+` FROM "Collectors" co WHERE co."UserId" = $1`, userID).QueryRow(func(row pgx.Row) error {
		found, err := scanCollector(row, userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		c = found
		return err
	})
	cards := []exportCard{}
	b.Queue(`SELECT "Id","ImageId","Rarity","Print","Source","ObtainedAt" FROM "Cards" WHERE "UserId" = $1 ORDER BY "Id"`, userID).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var card exportCard
			var rar rarity
			var source int
			if err := rows.Scan(&card.ID, &card.ImageID, &rar, &card.Print, &source, &card.ObtainedAt); err != nil {
				return err
			}
			card.Rarity, card.Source = rar.String(), cardSourceString(source)
			cards = append(cards, card)
		}
		return rows.Err()
	})
	trades := []exportTrade{}
	b.Queue(`SELECT "Id","CardId","WantedImageId","WantedRarity","CreatedAt" FROM "TradeOffers" WHERE "UserId" = $1 ORDER BY "Id"`, userID).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var t exportTrade
			var rar rarity
			if err := rows.Scan(&t.ID, &t.CardID, &t.WantedImageID, &rar, &t.CreatedAt); err != nil {
				return err
			}
			t.WantedRarity = rar.String()
			trades = append(trades, t)
		}
		return rows.Err()
	})
	b.Queue(`SELECT t."Id", t."Name", t."Slug", f."CreatedAt" FROM "TagFollows" f JOIN "Tags" t ON t."Id" = f."TagId" WHERE f."UserId" = $1 ORDER BY t."Id"`, userID).
		Query(func(rows pgx.Rows) (err error) {
			out.Follows.Tags, err = pgx.CollectRows(rows, pgx.RowToStructByPos[followedTag])
			return err
		})
	b.Queue(`SELECT a."Id", a."Name", f."CreatedAt" FROM "ArtistFollows" f JOIN "Artists" a ON a."Id" = f."ArtistId" WHERE f."UserId" = $1 ORDER BY a."Id"`, userID).
		Query(func(rows pgx.Rows) (err error) {
			out.Follows.Artists, err = pgx.CollectRows(rows, pgx.RowToStructByPos[followedArtist])
			return err
		})
	b.Queue(`SELECT sh."AlbumId", sh."Token", sh."CreatedAt" FROM "AlbumShares" sh JOIN "Albums" al ON al."Id" = sh."AlbumId" WHERE al."UserId" = $1 ORDER BY sh."AlbumId"`, userID).
		Query(func(rows pgx.Rows) (err error) {
			out.SharedAlbums, err = pgx.CollectRows(rows, pgx.RowToStructByPos[exportShare])
			return err
		})
	err := s.db.SendBatch(ctx, b).Close()
	if db.IsUndefinedTable(err) {
		return nil
	}
	if err != nil {
		return err
	}
	if c != nil {
		out.Collection = &exportCollection{
			Shards: c.shards, PacksOpened: c.packsOpened, Trades: c.trades, ArenaVotes: c.arenaVotes,
			PublicProfile: c.publicProfile, Showcase: c.showcase, Cards: cards, TradeOffers: trades,
		}
	}
	return nil
}
