package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/waifu-im/waifu-api/backend/internal/config"
)

func shrinkToJPEG(t *testing.T, data []byte, w, h int) []byte {
	t.Helper()
	src, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	b := src.Bounds()
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			dst.Set(x, y, src.At(b.Min.X+x*b.Dx()/w, b.Min.Y+y*b.Dy()/h))
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestSearchByImage(t *testing.T) {
	e := newTestEnv(t)
	tok := trustedUploader(t, e)
	ids := uploadMany(t, e, tok, 5000, 4, nil)
	search := func(query string, file []byte, contentType string) (int, imageSearchResult) {
		t.Helper()
		w := e.multipart("POST", "/images/search"+query, uploadSpec{file: file, filename: "query", contentType: contentType})
		if w.Code != http.StatusOK {
			return w.Code, imageSearchResult{}
		}
		return w.Code, decode[imageSearchResult](t, w)
	}

	original := noisePNG(t, 5002, 160, 200)
	before := e.srv.versions.stamp(scopeContent)
	code, res := search("", original, "image/png")
	if code != http.StatusOK || len(res.Items) == 0 || res.Items[0].Image.ID != ids[2] || res.Items[0].Match != "Same" || res.Items[0].Distance != 0 || res.Items[0].Similarity != 1 {
		t.Fatalf("status %d, result %+v", code, res)
	}
	if stored := e.do("GET", fmt.Sprintf("/images/%d", ids[2]), nil); decode[imageDto](t, stored).PerceptualHash != res.PerceptualHash {
		t.Error("the search must report the same hash format as the image list")
	}
	if e.srv.versions.stamp(scopeContent) != before {
		t.Error("a search must not clear the public caches")
	}
	if e.store.count() != 4 {
		t.Error("the searched file must not be stored")
	}
	if _, small := search("?limit=1", shrinkToJPEG(t, original, 80, 100), "image/jpeg"); len(small.Items) != 1 || small.Items[0].Image.ID != ids[2] {
		t.Errorf("a smaller JPEG copy must find the original, got %+v", small.Items)
	}
	if _, none := search("?maxDistance=0", noisePNG(t, 77, 160, 200), "image/png"); len(none.Items) != 0 {
		t.Errorf("an unknown image matched %+v", none.Items)
	}

	e.exec(`UPDATE "Images" SET "IsNsfw" = TRUE WHERE "Id" = $1`, ids[2])
	e.srv.versions.bump(scopeContent)
	if _, hidden := search("", original, "image/png"); hidden.HiddenNsfw != 1 || slices.ContainsFunc(hidden.Items, func(m imageMatch) bool { return m.Image.ID == ids[2] }) {
		t.Errorf("NSFW matches are only counted by default: %+v", hidden)
	}
	if _, all := search("?isNsfw=All", original, "image/png"); len(all.Items) == 0 || all.Items[0].Image.ID != ids[2] {
		t.Errorf("isNsfw=All = %+v", all.Items)
	}
	e.exec(`UPDATE "Images" SET "IsNsfw" = FALSE, "ReviewStatus" = 0 WHERE "Id" = $1`, ids[2])
	e.srv.versions.bump(scopeContent)
	if _, pending := search("?isNsfw=All", original, "image/png"); slices.ContainsFunc(pending.Items, func(m imageMatch) bool { return m.Image.ID == ids[2] }) {
		t.Error("pending images must stay private")
	}

	for name, file := range map[string][]byte{"text": []byte("hello"), "tiny": noisePNG(t, 1, 16, 16), "broken": original[:200]} {
		if code, _ := search("", file, "image/png"); code != http.StatusBadRequest {
			t.Errorf("%s: status %d", name, code)
		}
	}
	expectStatus(t, e.multipart("POST", "/images/search", uploadSpec{fields: map[string][]string{"a": {"b"}}}), http.StatusBadRequest)
	expectStatus(t, e.multipart("POST", "/images/search?limit=99", uploadSpec{file: original}), http.StatusBadRequest)
}

func TestFollowing(t *testing.T) {
	e := newTestEnv(t)
	tok := trustedUploader(t, e)
	fan, _ := e.login("100000000000020001", "fan", "")
	tag, other := createTag(t, e, tok, "Maid"), createTag(t, e, tok, "Uniform")
	artist := createArtist(t, e, tok, "Some Artist")
	old := uploadMany(t, e, tok, 6000, 1, map[string][]string{"tags": {tag.Slug}})

	follow := func(method, kind string, id int64, status int) {
		t.Helper()
		expectStatus(t, e.do(method, fmt.Sprintf("/users/me/follows/%s/%d", kind, id), nil, withToken(fan)), status)
	}
	follows := func() followList {
		t.Helper()
		w := e.do("GET", "/users/me/follows", nil, withToken(fan))
		expectStatus(t, w, http.StatusOK)
		return decode[followList](t, w)
	}
	if got := follows(); got.Tags == nil || got.SeenAt != nil || len(got.Tags)+len(got.Artists) != 0 {
		t.Errorf("empty follows = %+v", got)
	}
	expectStatus(t, e.do("GET", "/users/me/follows", nil), http.StatusUnauthorized)
	follow("PUT", "tags", 9999, http.StatusNotFound)
	follow("PUT", "tags", tag.ID, http.StatusNoContent)
	follow("PUT", "tags", tag.ID, http.StatusNoContent)
	follow("PUT", "artists", artist.ID, http.StatusNoContent)
	if got := follows(); len(got.Tags) != 1 || len(got.Artists) != 1 || got.NewImages != 0 || got.SeenAt == nil {
		t.Errorf("follows = %+v", got)
	}

	both := uploadMany(t, e, tok, 6100, 1, map[string][]string{"tags": {tag.Slug}, "artists": {fmt.Sprint(artist.ID)}})
	byArtist := uploadMany(t, e, tok, 6200, 1, map[string][]string{"artists": {fmt.Sprint(artist.ID)}})
	uploadMany(t, e, tok, 6300, 1, map[string][]string{"tags": {other.Slug}})
	page := decode[struct {
		Items      []imageDto
		TotalCount int
	}](t, e.do("GET", "/users/me/following/images", nil, withToken(fan)))
	got := []int64{}
	for _, img := range page.Items {
		got = append(got, img.ID)
	}
	if want := []int64{byArtist[0], both[0], old[0]}; page.TotalCount != 3 || !slices.Equal(got, want) {
		t.Errorf("following feed = %v, want %v", got, want)
	}
	if n := follows().NewImages; n != 2 {
		t.Errorf("%d new images, want 2", n)
	}
	expectStatus(t, e.do("POST", "/users/me/following/seen", nil, withToken(fan)), http.StatusNoContent)
	if n := follows().NewImages; n != 0 {
		t.Errorf("%d new images after reading", n)
	}
	follow("PUT", "tags", other.ID, http.StatusNoContent)
	extra := createTag(t, e, tok, "Extra")
	follow("PUT", "tags", extra.ID, http.StatusConflict)
	follow("DELETE", "tags", other.ID, http.StatusNoContent)
	follow("DELETE", "artists", artist.ID, http.StatusNoContent)
	if got := follows(); len(got.Tags) != 1 || len(got.Artists) != 0 {
		t.Errorf("after unfollowing: %+v", got)
	}
}

func TestRecommendations(t *testing.T) {
	e := newTestEnv(t)
	fan, _ := e.login("100000000000020010", "taste", "")
	plain := seedImages(t, e, 20, "common")
	maids := seedImages(t, e, 8, "maid")
	expectStatus(t, e.do("GET", "/images/recommended", nil), http.StatusUnauthorized)

	type result struct {
		Items        []imageDto          `json:"items"`
		Personalized bool                `json:"personalized"`
		BasedOn      recommendationBasis `json:"basedOn"`
	}
	load := func(query string) result {
		t.Helper()
		w := e.do("GET", "/images/recommended"+query, nil, withToken(fan))
		expectStatus(t, w, http.StatusOK)
		return decode[result](t, w)
	}
	if got := load(""); got.Personalized || len(got.Items) != 24 {
		t.Errorf("without favorites: personalized %v, %d items", got.Personalized, len(got.Items))
	}
	for _, id := range append(slices.Clone(maids[:3]), plain[0]) {
		expectStatus(t, e.do("POST", fmt.Sprintf("/users/me/albums/favorites/images/%d", id), nil, withToken(fan)), http.StatusNoContent)
	}
	got := load("?pageSize=5")
	if !got.Personalized || len(got.Items) != 5 || got.BasedOn.Tags[0].Slug != "maid" {
		t.Fatalf("personalized = %v, %d items, based on %+v", got.Personalized, len(got.Items), got.BasedOn)
	}
	for _, img := range got.Items {
		if !slices.Contains(maids[3:], img.ID) {
			t.Errorf("image %d was recommended before the remaining maids", img.ID)
		}
	}
	for _, img := range load("?pageSize=60").Items {
		if slices.Contains(maids[:3], img.ID) || img.ID == plain[0] {
			t.Errorf("image %d is already a favorite", img.ID)
		}
	}
	expectStatus(t, e.do("GET", "/images/recommended?pageSize=0", nil, withToken(fan)), http.StatusBadRequest)
}

func TestSharedAlbums(t *testing.T) {
	e := newTestEnv(t)
	owner, ownerID := e.login("100000000000020020", "owner", "")
	stranger, _ := e.login("100000000000020021", "stranger", "")
	images := seedImages(t, e, 4, "")
	w := e.do("POST", "/users/me/albums", map[string]string{"name": "Autumn", "description": "Leaves"}, withToken(owner))
	expectStatus(t, w, http.StatusCreated)
	album := decode[albumDto](t, w)
	path := fmt.Sprintf("/users/me/albums/%d", album.ID)
	expectStatus(t, e.do("PATCH", path+"/images", map[string]any{"add": images}, withToken(owner)), http.StatusOK)
	e.exec(`UPDATE "Images" SET "IsNsfw" = TRUE WHERE "Id" = $1`, images[0])
	e.exec(`UPDATE "Images" SET "ReviewStatus" = 0 WHERE "Id" = $1`, images[1])

	if share := decode[albumShare](t, e.do("GET", path+"/share", nil, withToken(owner))); share.IsShared || share.Token != nil {
		t.Errorf("albums are private by default: %+v", share)
	}
	expectStatus(t, e.do("PUT", path+"/share", nil, withToken(stranger)), http.StatusNotFound)
	first := decode[albumShare](t, e.do("PUT", path+"/share", nil, withToken(owner)))
	second := decode[albumShare](t, e.do("PUT", path+"/share", nil, withToken(owner)))
	if !first.IsShared || *first.Token != *second.Token || *first.URL != "https://app.test/shared/"+*first.Token {
		t.Fatalf("share = %+v, %+v", first, second)
	}
	public := "/shared/" + *first.Token
	w = e.do("GET", public, nil)
	expectStatus(t, w, http.StatusOK)
	if got := decode[sharedAlbum](t, w); got.Name != "Autumn" || got.ImageCount != 3 || got.NsfwCount != 1 {
		t.Errorf("shared album = %+v", got)
	}
	if body := w.Body.String(); strings.Contains(body, "owner") || strings.Contains(body, fmt.Sprintf(`"userId":%d`, ownerID)) {
		t.Errorf("the owner must stay anonymous: %s", body)
	}
	count := func(query string) int {
		t.Helper()
		w := e.do("GET", public+"/images"+query, nil)
		expectStatus(t, w, http.StatusOK)
		return len(decode[struct{ Items []imageDto }](t, w).Items)
	}
	if n := count(""); n != 2 {
		t.Errorf("%d safe images", n)
	}
	if n := count("?isNsfw=All"); n != 3 {
		t.Errorf("%d images with NSFW", n)
	}
	expectStatus(t, e.do("GET", public+"/images?reviewStatus=All", nil), http.StatusForbidden)
	expectStatus(t, e.do("GET", "/shared/AAAAAAAAAAAAAAAAAAAAAA", nil), http.StatusNotFound)
	expectStatus(t, e.do("GET", "/shared/x", nil), http.StatusNotFound)
	expectStatus(t, e.do("DELETE", path+"/share", nil, withToken(owner)), http.StatusNoContent)
	expectStatus(t, e.do("GET", public, nil), http.StatusNotFound)
	third := decode[albumShare](t, e.do("PUT", path+"/share", nil, withToken(owner)))
	if *third.Token == *first.Token {
		t.Error("sharing again must create a new link")
	}
	e.exec(`UPDATE "Users" SET "IsBlacklisted" = TRUE WHERE "Id" = $1`, ownerID)
	expectStatus(t, e.do("GET", "/shared/"+*third.Token, nil), http.StatusNotFound)
}

func TestExportContainsTheNewData(t *testing.T) {
	e := newTestEnv(t)
	tok, uid := e.login("100000000000020030", "exporter", "")
	images := seedImages(t, e, 3, "maid")
	card := giveCard(t, e, uid, images[0], rarityEpic)
	expectStatus(t, e.do("POST", "/trades", map[string]any{"cardId": card}, withToken(tok)), http.StatusCreated)
	expectStatus(t, e.do("PUT", fmt.Sprintf("/users/me/follows/tags/%d", e.scalar(`SELECT "Id" FROM "Tags" WHERE "Slug" = 'maid'`)), nil, withToken(tok)), http.StatusNoContent)
	expectStatus(t, e.do("PUT", "/users/me/albums/favorites/share", nil, withToken(tok)), http.StatusOK)
	var out struct {
		Collection   exportCollection `json:"collection"`
		Follows      exportFollows    `json:"follows"`
		SharedAlbums []exportShare    `json:"sharedAlbums"`
	}
	if err := json.Unmarshal(e.do("GET", "/users/me/export", nil, withToken(tok)).Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Collection.Cards) != 1 || out.Collection.Cards[0].Rarity != "Epic" || len(out.Collection.TradeOffers) != 1 ||
		len(out.Follows.Tags) != 1 || len(out.SharedAlbums) != 1 {
		t.Errorf("export = %+v", out)
	}
}

func TestNewFeaturesWithoutPublicCache(t *testing.T) {
	e := newTestEnv(t, func(c *config.Config) { c.Cache.PublicTTL = 0 })
	tok, _ := e.login("100000000000020040", "uncached", "")
	seedImages(t, e, 15, "maid")
	if res := openPack(t, e, tok, map[string]string{"tag": "maid"}); len(res.Cards) != packSize {
		t.Errorf("%d cards", len(res.Cards))
	}
	for _, path := range []string{"/cards/summary", "/cards/sets", "/arena/pair", "/images/recommended", "/images?orderBy=Rating"} {
		expectStatus(t, e.do("GET", path, nil, withToken(tok)), http.StatusOK)
	}
}

func TestMissingTableAnswersServiceUnavailable(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/images?orderBy=Rating", nil)
	InternalError(rec, req, nil, fmt.Errorf("listing images: %w", &pgconn.PgError{Code: "42P01"}))
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "database update") {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
}
