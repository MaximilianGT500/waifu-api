package server

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/waifu-im/waifu-api/backend/internal/config"
)

func seedImages(t *testing.T, e *testEnv, n int, tag string) []int64 {
	t.Helper()
	rows, err := e.pool.Query(t.Context(), `
		INSERT INTO "Images" ("PerceptualHash","Extension","DominantColor","UploadedAt","IsNsfw","IsAnimated","Width","Height","ByteSize","ReviewStatus")
		SELECT (('x' || substr(md5(g::text || $2), 1, 16))::bit(64)), '.png', '#aabbcc', now() - g * interval '1 minute', FALSE, FALSE, 1000, 1400, 1234, 1
		FROM generate_series(1, $1) AS g RETURNING "Id"`, n, tag)
	if err != nil {
		t.Fatal(err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		t.Fatal(err)
	}
	if tag != "" {
		e.exec(`INSERT INTO "Tags" ("Name","Slug","Description","ReviewStatus") VALUES ($1,$1,'',1) ON CONFLICT DO NOTHING`, tag)
		e.exec(`INSERT INTO "ImageTag" ("ImagesId","TagsId") SELECT v.id, t."Id" FROM unnest($1::bigint[]) AS v(id), "Tags" t WHERE t."Slug" = $2`, ids, tag)
	}
	e.srv.versions.bump(scopeContent | scopeFavorites)
	return ids
}

func giveCard(t *testing.T, e *testEnv, userID, imageID int64, rar rarity) int64 {
	t.Helper()
	e.exec(`INSERT INTO "Collectors" ("UserId","PackAnchor") VALUES ($1, now()) ON CONFLICT DO NOTHING`, userID)
	return e.scalar(`
		WITH p AS (
			INSERT INTO "CardPrints" ("ImageId","Printed") VALUES ($2,1) ON CONFLICT ("ImageId") DO UPDATE SET "Printed" = "CardPrints"."Printed" + 1 RETURNING "Printed"
		)
		INSERT INTO "Cards" ("UserId","ImageId","Rarity","Print","Source") SELECT $1,$2,$3,p."Printed",0 FROM p RETURNING "Id"`, userID, imageID, int(rar))
}

func openPack(t *testing.T, e *testEnv, tok string, body any) openPackResult {
	t.Helper()
	w := e.do("POST", "/packs/open", body, withToken(tok))
	expectStatus(t, w, http.StatusOK)
	return decode[openPackResult](t, w)
}

func TestRarityOddsAddUp(t *testing.T) {
	for name, odds := range map[string][]int{"pack": rarityOdds[:], "last card": rarityLastCardOdds[:]} {
		sum := 0
		for _, share := range odds {
			sum += share
		}
		if sum != packOddsScale {
			t.Errorf("%s odds add up to %d, want %d", name, sum, packOddsScale)
		}
	}
	if got := pickRarity(rarityOdds[:], 0); got != rarityCommon {
		t.Errorf("lowest roll = %s", got)
	}
	if got := pickRarity(rarityOdds[:], packOddsScale-1); got != rarityLegendary {
		t.Errorf("highest roll = %s", got)
	}
	for i := range rarityCraftCost {
		if rarityCraftCost[i] <= rarityRecycleValue[i] {
			t.Errorf("%s: crafting and recycling must not create shards", rarity(i))
		}
	}
}

func TestPacksFollowTheOdds(t *testing.T) {
	rnd := rand.New(rand.NewPCG(1, 2))
	const packs = 40_000
	var counts [5]int
	for range packs {
		pack := rollPack(rnd.IntN, 0)
		if pack[packSize-1] < rarityRare {
			t.Fatalf("the last card must be Rare or better, got %s", pack[packSize-1])
		}
		for _, r := range pack[:packSize-1] {
			counts[r]++
		}
	}
	for i, n := range counts {
		got, want := float64(n)/(packs*(packSize-1)), float64(rarityOdds[i])/packOddsScale
		if diff := got - want; diff > want*0.15+0.001 || diff < -want*0.15-0.001 {
			t.Errorf("%s: share %.4f, want about %.4f", rarity(i), got, want)
		}
	}
	never := func(int) int { return 0 }
	if pack := rollPack(never, packsToLegendary-1); pack[packSize-1] != rarityLegendary {
		t.Errorf("the pack after %d without a Legendary must contain one", packsToLegendary-1)
	}
	if pack := rollPack(never, packsToLegendary-2); slices.Contains(pack[:], rarityLegendary) {
		t.Error("the guarantee came too early")
	}
}

func TestStoredPacksClock(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	const interval, limit = 12 * time.Hour, 2
	for _, tc := range []struct {
		ago   time.Duration
		ready int
		next  time.Duration
	}{
		{-time.Hour, 0, 13 * time.Hour}, {0, 0, 12 * time.Hour}, {11 * time.Hour, 0, time.Hour}, {12 * time.Hour, 1, 12 * time.Hour},
		{23 * time.Hour, 1, time.Hour}, {24 * time.Hour, 2, 0}, {1000 * time.Hour, 2, 0},
	} {
		ready, next := storedPacks(now.Add(-tc.ago), now, interval, limit)
		if ready != tc.ready || (next == nil) != (tc.next == 0) || (next != nil && next.Sub(now) != tc.next) {
			t.Errorf("%s ago: ready %d, next %v; want %d, %s", tc.ago, ready, next, tc.ready, tc.next)
		}
	}
	anchor := consumeStoredPack(now.Add(-1000*time.Hour), now, interval, limit)
	if ready, next := storedPacks(anchor, now, interval, limit); ready != 1 || next.Sub(now) != interval {
		t.Errorf("opening from a full stock must leave one pack and restart the clock, got %d, %v", ready, next)
	}
	anchor = consumeStoredPack(now.Add(-13*time.Hour), now, interval, limit)
	if ready, next := storedPacks(anchor, now, interval, limit); ready != 0 || next.Sub(now) != 11*time.Hour {
		t.Errorf("opening must not lose the time already waited, got %d, %v", ready, next)
	}
}

func TestOpeningPacks(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000010001", "packer", "")

	expectStatus(t, e.do("GET", "/packs", nil), http.StatusUnauthorized)
	expectStatus(t, e.do("POST", "/packs/open", nil, withToken(tok)), http.StatusConflict)
	images := seedImages(t, e, 40, "")
	nsfw := images[0]
	e.exec(`UPDATE "Images" SET "IsNsfw" = TRUE WHERE "Id" = $1`, nsfw)
	e.exec(`UPDATE "Images" SET "ReviewStatus" = 0 WHERE "Id" = $1`, images[1])
	e.srv.versions.bump(scopeContent)

	status := decode[packStatus](t, e.do("GET", "/packs", nil, withToken(tok)))
	if status.Available != 3 || status.Stored != 2 || status.Bonus != 1 || status.NextPackAt != nil {
		t.Fatalf("a new collector starts with two stored packs and one bonus pack, got %+v", status)
	}
	before := e.srv.versions.stamp(scopeContent)
	seen := map[int64]bool{}
	for i := range 3 {
		res := openPack(t, e, tok, nil)
		if len(res.Cards) != packSize || res.Packs.Available != 2-i {
			t.Fatalf("pack %d: %d cards, %d packs left", i, len(res.Cards), res.Packs.Available)
		}
		inPack := map[int64]bool{}
		for _, c := range res.Cards {
			id := c.Image.ID
			if id == nsfw || id == images[1] || inPack[id] {
				t.Fatalf("image %d must not be in this pack", id)
			}
			if c.IsNew == seen[id] {
				t.Errorf("card of image %d: isNew = %v", id, c.IsNew)
			}
			inPack[id] = true
		}
		for id := range inPack {
			seen[id] = true
		}
		if last, _ := parseRarity(res.Cards[packSize-1].Rarity); last < rarityRare {
			t.Errorf("last card is %s", last)
		}
	}
	if e.srv.versions.stamp(scopeContent) != before {
		t.Error("opening packs must not clear the public caches")
	}
	w := e.do("POST", "/packs/open", nil, withToken(tok))
	expectStatus(t, w, http.StatusConflict)
	if s, _ := strconv.Atoi(w.Header().Get("Retry-After")); s < 12*3600-60 || s > 12*3600 {
		t.Errorf("Retry-After = %q", w.Header().Get("Retry-After"))
	}
	if n := e.scalar(`SELECT COUNT(*) FROM "Cards" WHERE "UserId" = $1`, uid); n != 15 {
		t.Fatalf("%d cards stored, want 15", n)
	}
	e.exec(`UPDATE "Collectors" SET "PackAnchor" = "PackAnchor" - interval '12 hours', "PacksSinceLegendary" = $1`, packsToLegendary-1)
	res := openPack(t, e, tok, map[string]string{})
	if !slices.ContainsFunc(res.Cards, func(c drawnCard) bool { return c.Rarity == "Legendary" }) {
		t.Error("the guaranteed Legendary is missing")
	}
	if res.Packs.PacksUntilLegendary != packsToLegendary || res.Packs.PacksOpened != 4 {
		t.Errorf("counters after the guarantee: %+v", res.Packs)
	}
}

func TestPacksCannotBeOpenedTwiceAtOnce(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000010002", "racer", "")
	other, _ := e.login("100000000000010003", "racer-two", "")
	seedImages(t, e, 6, "")
	var wg sync.WaitGroup
	codes := make([]int, 24)
	for i := range codes {
		wg.Go(func() {
			user := tok
			if i%2 == 1 {
				user = other
			}
			codes[i] = e.do("POST", "/packs/open", nil, withToken(user)).Code
		})
	}
	wg.Wait()
	opened := 0
	for _, code := range codes {
		switch code {
		case http.StatusOK:
			opened++
		case http.StatusConflict:
		default:
			t.Errorf("unexpected status %d", code)
		}
	}
	if opened != 6 {
		t.Errorf("%d packs opened, want 3 for each of the two collectors", opened)
	}
	if n := e.scalar(`SELECT COUNT(*) FROM "Cards" WHERE "UserId" = $1`, uid); n != 15 {
		t.Errorf("%d cards, want 15", n)
	}
	if n := e.scalar(`SELECT COUNT(*) FROM (SELECT "ImageId" FROM "Cards" GROUP BY "ImageId" HAVING MAX("Print") <> COUNT(*)) x`); n != 0 {
		t.Error("print numbers must be consecutive for each image")
	}
}

func TestThemePacks(t *testing.T) {
	e := newTestEnv(t)
	tok, _ := e.login("100000000000010004", "themer", "")
	seedImages(t, e, 30, "")
	maids := seedImages(t, e, 12, "maid")
	seedImages(t, e, 3, "rare-tag")
	res := openPack(t, e, tok, map[string]string{"tag": "Maid"})
	if res.Theme == nil || *res.Theme != "maid" {
		t.Errorf("theme = %v", res.Theme)
	}
	for _, c := range res.Cards {
		if !slices.Contains(maids, c.Image.ID) {
			t.Errorf("image %d does not have the tag", c.Image.ID)
		}
	}
	expectStatus(t, e.do("POST", "/packs/open", map[string]string{"tag": "rare-tag"}, withToken(tok)), http.StatusBadRequest)
	expectStatus(t, e.do("POST", "/packs/open", map[string]string{"tag": "unknown"}, withToken(tok)), http.StatusBadRequest)
	if s := decode[packStatus](t, e.do("GET", "/packs", nil, withToken(tok))); s.Available != 2 {
		t.Errorf("a rejected theme must not cost a pack: %+v", s)
	}
}

func TestSmallPoolsStillFillAPack(t *testing.T) {
	e := newTestEnv(t)
	tok, _ := e.login("100000000000010005", "tiny", "")
	seedImages(t, e, 2, "")
	res := openPack(t, e, tok, nil)
	if len(res.Cards) != packSize {
		t.Fatalf("%d cards", len(res.Cards))
	}
	fresh := 0
	for _, c := range res.Cards {
		if c.IsNew {
			fresh++
		}
	}
	if fresh != 2 {
		t.Errorf("%d new cards from two images", fresh)
	}
}

func TestCollectionListRecycleAndCraft(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000010006", "keeper", "")
	stranger, strangerID := e.login("100000000000010007", "stranger", "")
	images := seedImages(t, e, 12, "maid")
	common := giveCard(t, e, uid, images[0], rarityCommon)
	epic := giveCard(t, e, uid, images[0], rarityEpic)
	second := giveCard(t, e, uid, images[0], rarityCommon)
	single := giveCard(t, e, uid, images[1], rarityRare)
	foreign := giveCard(t, e, strangerID, images[2], rarityLegendary)

	list := func(query string) []int64 {
		t.Helper()
		w := e.do("GET", "/cards"+query, nil, withToken(tok))
		expectStatus(t, w, http.StatusOK)
		page := decode[struct {
			Items      []cardDto `json:"items"`
			TotalCount int       `json:"totalCount"`
		}](t, w)
		if page.TotalCount != len(page.Items) {
			t.Errorf("%s: total %d, items %d", query, page.TotalCount, len(page.Items))
		}
		ids := []int64{}
		for _, c := range page.Items {
			ids = append(ids, c.ID)
		}
		return ids
	}
	for query, want := range map[string][]int64{
		"?orderBy=Rarity":                              {epic, single, common, second},
		"?orderBy=Rarity&unique=true":                  {epic, single},
		"?duplicates=true&orderBy=Print":               {common, second},
		"?rarity=rare":                                 {single},
		"?orderBy=Spare":                               {second, common, single, epic},
		"?minRarity=Rare&orderBy=Rarity":               {epic, single},
		"?tag=other":                                   {},
		"?imageId=" + strconv.FormatInt(images[1], 10): {single},
	} {
		if got := list(query); !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", query, got, want)
		}
	}
	expectStatus(t, e.do("GET", "/cards?rarity=Mythic", nil, withToken(tok)), http.StatusBadRequest)
	expectStatus(t, e.do("GET", fmt.Sprintf("/cards/%d", foreign), nil, withToken(tok)), http.StatusNotFound)
	expectStatus(t, e.do("GET", fmt.Sprintf("/cards/%d", epic), nil, withToken(tok)), http.StatusOK)

	summary := decode[cardSummary](t, e.do("GET", "/cards/summary", nil, withToken(tok)))
	if summary.Cards != 4 || summary.Distinct != 2 || summary.PoolSize != 12 || summary.Duplicates != (duplicateSummary{Count: 2, Shards: 10}) {
		t.Errorf("summary: %+v", summary)
	}

	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{"cardIds": []int64{foreign}}, withToken(tok)), http.StatusNotFound)
	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{"cardIds": []int64{single, foreign}}, withToken(tok)), http.StatusNotFound)
	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{}, withToken(tok)), http.StatusBadRequest)
	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{"cardIds": []int64{single}, "duplicates": true}, withToken(tok)), http.StatusBadRequest)
	if n := e.scalar(`SELECT COUNT(*) FROM "Cards"`); n != 5 {
		t.Fatalf("a rejected request removed cards, %d left", n)
	}
	w := e.do("POST", "/cards/recycle", map[string]any{"duplicates": true}, withToken(tok))
	expectStatus(t, w, http.StatusOK)
	if res := decode[recycleResult](t, w); res != (recycleResult{Recycled: 2, Gained: 10, Shards: 10}) {
		t.Errorf("recycle = %+v", res)
	}
	if got := list("?orderBy=Rarity"); !slices.Equal(got, []int64{epic, single}) {
		t.Errorf("the best copy must stay, got %v", got)
	}

	craft := map[string]any{"imageId": images[3], "rarity": "Rare"}
	expectStatus(t, e.do("POST", "/cards/craft", craft, withToken(tok)), http.StatusConflict)
	e.exec(`UPDATE "Collectors" SET "Shards" = 260 WHERE "UserId" = $1`, uid)
	w = e.do("POST", "/cards/craft", craft, withToken(tok))
	expectStatus(t, w, http.StatusCreated)
	if res := decode[craftResult](t, w); res.Shards != 10 || res.Card.Rarity != "Rare" || res.Card.Source != "Crafted" || res.Card.Print != 1 {
		t.Errorf("craft = %+v", res)
	}
	expectStatus(t, e.do("POST", "/cards/craft", map[string]any{"imageId": 999999, "rarity": "Common"}, withToken(tok)), http.StatusNotFound)
	expectStatus(t, e.do("POST", "/cards/craft", map[string]any{"imageId": images[3], "rarity": "Shiny"}, withToken(tok)), http.StatusBadRequest)

	sets := decode[struct{ Items []cardSet }](t, e.do("GET", "/cards/sets", nil, withToken(tok)))
	if len(sets.Items) != 1 || sets.Items[0].Owned != 3 || sets.Items[0].Total != 12 || sets.Items[0].Tag.Slug != "maid" || !sets.Items[0].CanTheme {
		t.Errorf("sets = %+v", sets.Items)
	}

	info := decode[imageCardInfo](t, e.do("GET", fmt.Sprintf("/images/%d/card", images[0]), nil, withToken(tok)))
	if info.Printed != 3 || info.Collectors != 1 || len(info.Owned) != 1 || info.Owned[0].Rarity != "Epic" {
		t.Errorf("card info = %+v", info)
	}
	if info := decode[imageCardInfo](t, e.do("GET", fmt.Sprintf("/images/%d/card", images[0]), nil)); len(info.Owned) != 0 || info.Printed != 3 {
		t.Errorf("anonymous card info = %+v", info)
	}

	e.exec(`UPDATE "Images" SET "IsNsfw" = TRUE WHERE "Id" = $1`, images[0])
	e.srv.versions.bump(scopeContent)
	if got := list("?orderBy=Rarity"); slices.Contains(got, epic) {
		t.Error("cards of images marked as NSFW must be hidden")
	}
	expectStatus(t, e.do("GET", fmt.Sprintf("/images/%d/card", images[0]), nil), http.StatusNotFound)
	_ = stranger
}

func TestTrading(t *testing.T) {
	e := newTestEnv(t)
	seller, sellerID := e.login("100000000000010010", "seller", "")
	buyer, buyerID := e.login("100000000000010011", "buyer", "")
	images := seedImages(t, e, 6, "")
	rare := giveCard(t, e, sellerID, images[0], rarityRare)
	cheap := giveCard(t, e, buyerID, images[1], rarityCommon)
	fair := giveCard(t, e, buyerID, images[2], rarityRare)
	exact := giveCard(t, e, buyerID, images[3], rarityEpic)

	offer := func(tok string, body map[string]any, status int) tradeDto {
		t.Helper()
		w := e.do("POST", "/trades", body, withToken(tok))
		expectStatus(t, w, status)
		if status != http.StatusCreated {
			return tradeDto{}
		}
		return decode[tradeDto](t, w)
	}
	offer(buyer, map[string]any{"cardId": rare}, http.StatusNotFound)
	offer(seller, map[string]any{"cardId": rare, "wantedRarity": "Shiny"}, http.StatusBadRequest)
	offer(seller, map[string]any{"cardId": rare, "wantedImageId": 424242}, http.StatusNotFound)
	open := offer(seller, map[string]any{"cardId": rare, "wantedRarity": "Rare"}, http.StatusCreated)
	if !open.IsMine || open.CanAccept || open.WantedRarity != "Rare" {
		t.Errorf("offer = %+v", open)
	}
	offer(seller, map[string]any{"cardId": rare}, http.StatusConflict)
	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{"cardIds": []int64{rare}}, withToken(seller)), http.StatusConflict)

	list := decode[struct{ Items []tradeDto }](t, e.do("GET", "/trades?scope=Acceptable", nil, withToken(buyer)))
	if len(list.Items) != 1 || !list.Items[0].CanAccept || list.Items[0].Owner != nil {
		t.Fatalf("the buyer sees %+v; the name of a private collector must stay hidden", list.Items)
	}
	path := fmt.Sprintf("/trades/%d/accept", open.ID)
	expectStatus(t, e.do("POST", path, map[string]any{"cardId": rare}, withToken(seller)), http.StatusBadRequest)
	expectStatus(t, e.do("POST", path, map[string]any{"cardId": cheap}, withToken(buyer)), http.StatusConflict)
	expectStatus(t, e.do("POST", path, map[string]any{"cardId": rare}, withToken(buyer)), http.StatusNotFound)
	w := e.do("POST", path, map[string]any{"cardId": fair}, withToken(buyer))
	expectStatus(t, w, http.StatusOK)
	if got := decode[acceptTradeResult](t, w); got.Received.ID != rare || got.Received.Source != "Trade" {
		t.Errorf("received %+v", got.Received)
	}
	if e.scalar(`SELECT "UserId" FROM "Cards" WHERE "Id" = $1`, rare) != buyerID || e.scalar(`SELECT "UserId" FROM "Cards" WHERE "Id" = $1`, fair) != sellerID {
		t.Error("the cards did not change hands")
	}
	expectStatus(t, e.do("POST", path, map[string]any{"cardId": exact}, withToken(buyer)), http.StatusNotFound)
	if n := e.scalar(`SELECT SUM("Trades") FROM "Collectors"`); n != 2 {
		t.Errorf("trade counters add up to %d", n)
	}

	wish := offer(seller, map[string]any{"cardId": fair, "wantedImageId": images[3], "wantedRarity": "Epic"}, http.StatusCreated)
	expectStatus(t, e.do("POST", fmt.Sprintf("/trades/%d/accept", wish.ID), map[string]any{"cardId": rare}, withToken(buyer)), http.StatusConflict)
	expectStatus(t, e.do("DELETE", fmt.Sprintf("/trades/%d", wish.ID), nil, withToken(buyer)), http.StatusNotFound)
	expectStatus(t, e.do("DELETE", fmt.Sprintf("/trades/%d", wish.ID), nil, withToken(seller)), http.StatusNoContent)

	for i := range 3 {
		offer(buyer, map[string]any{"cardId": []int64{rare, cheap, exact}[i]}, http.StatusCreated)
	}
	extra := giveCard(t, e, buyerID, images[4], rarityCommon)
	offer(buyer, map[string]any{"cardId": extra}, http.StatusConflict)
	e.exec(`UPDATE "Users" SET "IsBlacklisted" = TRUE WHERE "Id" = $1`, buyerID)
	if list := decode[struct{ Items []tradeDto }](t, e.do("GET", "/trades", nil, withToken(seller))); len(list.Items) != 0 {
		t.Error("offers of banned users must disappear")
	}
}

func TestOnlyOneCollectorGetsAnOffer(t *testing.T) {
	e := newTestEnv(t)
	seller, sellerID := e.login("100000000000010020", "seller", "")
	images := seedImages(t, e, 10, "")
	card := giveCard(t, e, sellerID, images[0], rarityLegendary)
	w := e.do("POST", "/trades", map[string]any{"cardId": card}, withToken(seller))
	expectStatus(t, w, http.StatusCreated)
	offer := decode[tradeDto](t, w)
	const buyers = 6
	codes := make([]int, buyers)
	var wg sync.WaitGroup
	for i := range buyers {
		tok, uid := e.login(fmt.Sprintf("10000000000001003%d", i), fmt.Sprintf("buyer-%d", i), "")
		given := giveCard(t, e, uid, images[i+1], rarityCommon)
		wg.Go(func() {
			codes[i] = e.do("POST", fmt.Sprintf("/trades/%d/accept", offer.ID), map[string]any{"cardId": given}, withToken(tok)).Code
		})
	}
	wg.Wait()
	slices.Sort(codes)
	if codes[0] != http.StatusOK || codes[1] != http.StatusNotFound || codes[buyers-1] != http.StatusNotFound {
		t.Errorf("status codes = %v, want one 200 and otherwise 404", codes)
	}
	if n := e.scalar(`SELECT COUNT(*) FROM "Cards" WHERE "UserId" = $1`, sellerID); n != 1 {
		t.Errorf("the seller has %d cards, want 1", n)
	}
}

func TestArena(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000010040", "judge", "")
	expectStatus(t, e.do("GET", "/arena/pair", nil), http.StatusUnauthorized)
	expectStatus(t, e.do("GET", "/arena/pair", nil, withToken(tok)), http.StatusConflict)
	images := seedImages(t, e, 8, "")

	pair := decode[arenaPair](t, e.do("GET", "/arena/pair", nil, withToken(tok)))
	if pair.Left.Image.ID == pair.Right.Image.ID || pair.Left.Rating != 1000 {
		t.Fatalf("pair = %+v", pair)
	}
	again := decode[arenaPair](t, e.do("GET", "/arena/pair", nil, withToken(tok)))
	if again.Left.Image.ID != pair.Left.Image.ID || again.Right.Image.ID != pair.Right.Image.ID {
		t.Error("an undecided duel must stay the same")
	}
	var outsider int64
	for _, id := range images {
		if id != pair.Left.Image.ID && id != pair.Right.Image.ID {
			outsider = id
		}
	}
	vote := func(winner, loser int64) map[string]int64 {
		return map[string]int64{"winnerId": winner, "loserId": loser}
	}
	expectStatus(t, e.do("POST", "/arena/votes", vote(outsider, pair.Left.Image.ID), withToken(tok)), http.StatusConflict)
	expectStatus(t, e.do("POST", "/arena/votes", vote(pair.Left.Image.ID, pair.Left.Image.ID), withToken(tok)), http.StatusConflict)

	first := vote(pair.Right.Image.ID, pair.Left.Image.ID)
	bonus := 0
	for i := range 4 {
		w := e.do("POST", "/arena/votes", vote(pair.Right.Image.ID, pair.Left.Image.ID), withToken(tok))
		expectStatus(t, w, http.StatusOK)
		res := decode[arenaVoteResult](t, w)
		if i == 0 && (res.Winner.After != 1020 || res.Loser.After != 980) {
			t.Errorf("first duel: %+v %+v", res.Winner, res.Loser)
		}
		if res.Winner.After <= res.Winner.Before || res.Loser.After >= res.Loser.Before {
			t.Errorf("ratings moved the wrong way: %+v", res)
		}
		if res.BonusPack {
			bonus++
			if i != 2 {
				t.Errorf("bonus pack after %d votes", i+1)
			}
		}
		if res.Next == nil {
			t.Fatal("the next duel is missing")
		}
		pair = *res.Next
	}
	if bonus != 1 || pair.VotesToday != 4 || pair.VotesForBonus != 0 {
		t.Errorf("bonus packs %d, pair %+v", bonus, pair)
	}
	if s := decode[packStatus](t, e.do("GET", "/packs", nil, withToken(tok))); s.Bonus != 2 {
		t.Errorf("packs = %+v", s)
	}
	expectStatus(t, e.do("POST", "/arena/votes", first, withToken(tok)), http.StatusConflict)

	e.exec(`UPDATE "Collectors" SET "ArenaDay" = "ArenaDay" - 1 WHERE "UserId" = $1`, uid)
	if s := decode[packStatus](t, e.do("GET", "/packs", nil, withToken(tok))); s.ArenaVotesToday != 0 || s.ArenaVotesForNextPack != 3 {
		t.Errorf("the daily goal must start again: %+v", s)
	}

	board := decode[struct{ Items []arenaEntry }](t, e.do("GET", "/arena/leaderboard", nil))
	if len(board.Items) == 0 || board.Items[0].Rank != 1 || !slices.IsSortedFunc(board.Items, func(a, b arenaEntry) int { return b.Rating - a.Rating }) {
		t.Errorf("leaderboard = %+v", board.Items)
	}
	e.srv.versions.bump(scopeContent)
	ids, total := listIDs(t, e, "orderBy=Rating&pageSize=20")
	ratings := map[int64]int{}
	for _, entry := range board.Items {
		ratings[entry.Image.ID] = entry.Rating
	}
	ratingOf := func(id int64) int {
		if r, ok := ratings[id]; ok {
			return r
		}
		return 1000
	}
	if total != 8 || !slices.IsSortedFunc(ids, func(a, b int64) int { return ratingOf(b) - ratingOf(a) }) {
		t.Errorf("orderBy=Rating = %v with the ratings %v", ids, ratings)
	}
	if n := e.scalar(`SELECT ROUND(SUM("Rating") - 1000 * COUNT(*)) FROM "ArenaRatings"`); n != 0 {
		t.Errorf("new images must exchange rating points one to one, drift %d", n)
	}
}

func TestArenaMatchesSimilarRatings(t *testing.T) {
	ratings := map[int64]arenaScore{1: {rating: 1400}, 2: {rating: 1010}, 3: {rating: 700}}
	if got := closestOpponent(1000, []int64{1, 2, 3}, ratings); got != 2 {
		t.Errorf("opponent = %d", got)
	}
	if got := closestOpponent(990, []int64{1, 4, 3}, ratings); got != 4 {
		t.Errorf("an unrated image counts as 1000, opponent = %d", got)
	}
	won, lost := arenaResult(arenaScore{rating: 1400, matches: 50}, arenaScore{rating: 1000, matches: 50})
	if won-1400 > 2 || 1000-lost > 2 {
		t.Errorf("an expected win must barely matter: %.1f %.1f", won, lost)
	}
}

func TestPublicProfiles(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000010050", "showoff", "")
	key := e.do("POST", "/auth/api-keys", map[string]string{"description": "bot"}, withToken(tok))
	expectStatus(t, key, http.StatusCreated)
	apiKey := decode[struct{ Key string }](t, key).Key
	images := seedImages(t, e, 5, "")
	a, b := giveCard(t, e, uid, images[0], rarityLegendary), giveCard(t, e, uid, images[1], rarityCommon)
	page := fmt.Sprintf("/profiles/%d", uid)

	expectStatus(t, e.do("GET", page, nil), http.StatusNotFound)
	expectStatus(t, e.do("PUT", "/users/me/profile", map[string]any{"isPublic": true}, withAPIKey(apiKey)), http.StatusForbidden)
	expectStatus(t, e.do("PUT", "/users/me/profile", map[string]any{"showcase": []int64{a, 999}}, withToken(tok)), http.StatusNotFound)
	w := e.do("PUT", "/users/me/profile", map[string]any{"isPublic": true, "showcase": []int64{b, a}}, withToken(tok))
	expectStatus(t, w, http.StatusOK)
	if got := decode[profileSettings](t, w); !got.IsPublic || len(got.Showcase) != 2 || got.Showcase[0].ID != b {
		t.Errorf("settings = %+v", got)
	}
	profile := decode[profileDto](t, e.do("GET", page, nil))
	if profile.User.Name != "showoff" || profile.Stats.Distinct != 2 || profile.Stats.Legendaries != 1 || len(profile.Showcase) != 2 {
		t.Errorf("profile = %+v", profile)
	}
	if body := e.do("GET", page, nil).Body.String(); strings.Contains(body, "discordId") || strings.Contains(body, "100000000000010050") {
		t.Error("a public profile must not reveal the Discord ID")
	}
	board := decode[struct{ Items []profileEntry }](t, e.do("GET", "/profiles", nil))
	if len(board.Items) != 1 || board.Items[0].User.ID != uid || board.Items[0].Distinct != 2 {
		t.Errorf("profiles = %+v", board.Items)
	}
	if n := decode[cardSummary](t, e.do("GET", "/cards/summary", nil, withToken(tok))).Duplicates.Count; n != 0 {
		t.Errorf("%d duplicates", n)
	}
	expectStatus(t, e.do("POST", "/cards/recycle", map[string]any{"cardIds": []int64{b}}, withToken(tok)), http.StatusOK)
	if profile := decode[profileDto](t, e.do("GET", page, nil)); len(profile.Showcase) != 1 {
		t.Error("a recycled card must leave the showcase")
	}
	e.exec(`UPDATE "Users" SET "IsBlacklisted" = TRUE WHERE "Id" = $1`, uid)
	expectStatus(t, e.do("GET", page, nil), http.StatusNotFound)
}

func TestCardsCanBeTurnedOff(t *testing.T) {
	e := newTestEnv(t, func(c *config.Config) { c.Cards.Enabled = false })
	tok, _ := e.login("100000000000010060", "nobody", "")
	for _, path := range []string{"/packs", "/cards", "/trades", "/arena/pair", "/arena/leaderboard", "/profiles", "/users/me/profile"} {
		expectStatus(t, e.do("GET", path, nil, withToken(tok)), http.StatusNotFound)
	}
	rules := decode[cardRules](t, e.do("GET", "/packs/rules", nil))
	if rules.Enabled || len(rules.Rarities) != 5 {
		t.Errorf("rules = %+v", rules)
	}
	expectStatus(t, e.do("GET", "/users/me/follows", nil, withToken(tok)), http.StatusOK)
}

func TestMissingTablesAreReported(t *testing.T) {
	e := newTestEnv(t)
	tok, _ := e.login("100000000000010061", "early", "")
	e.exec(`DROP TABLE "TradeOffers", "Cards", "CardPrints", "ArenaRatings", "Collectors", "AlbumShares", "TagFollows", "ArtistFollows", "FollowMarks"`)
	w := e.do("GET", "/packs", nil, withToken(tok))
	expectStatus(t, w, http.StatusServiceUnavailable)
	if !strings.Contains(w.Body.String(), "database update") {
		t.Errorf("body = %s", w.Body.String())
	}
	expectStatus(t, e.do("GET", "/images", nil), http.StatusOK)
	expectStatus(t, e.do("GET", "/users/me/albums", nil, withToken(tok)), http.StatusOK)
	expectStatus(t, e.do("GET", "/users/me/summary", nil, withToken(tok)), http.StatusOK)
	w = e.do("GET", "/users/me/export", nil, withToken(tok))
	expectStatus(t, w, http.StatusOK)
	if !json.Valid(w.Body.Bytes()) {
		t.Error("the export must stay valid JSON")
	}
}
