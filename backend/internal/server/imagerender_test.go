package server

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/waifu-im/waifu-api/backend/internal/auth"
	"github.com/waifu-im/waifu-api/backend/internal/config"
)

func seedGallery(e *testEnv) (string, string, string) {
	e.t.Helper()
	e.exec(`INSERT INTO "Tags" ("Name","Slug","Description","ReviewStatus") VALUES
		('Waifu','waifu','A <b>female</b> & "kind" character',1),
		('Maid','maid',E'Line\u2028break \\ back',1),
		('Hidden','hidden','waiting',0)`)
	e.exec(`INSERT INTO "Artists" ("Name","Pixiv","Twitter","ReviewStatus") VALUES
		('ネコサン＠お仕事募集中','https://www.pixiv.net/users/1?a=1&b=2',NULL,1),
		('Emily','https://www.pixiv.net/users/2','https://x.com/emily',1)`)
	mod, modID := e.login("100000000000000950", "Lea", "")
	e.setRole(modID, auth.RoleModerator)
	owner, ownerID := e.login("100000000000000951", "Mia", "")
	reader, _ := e.login("100000000000000952", "Emi", "")
	for i := 1; i <= 12; i++ {
		status := 1
		if i == 12 {
			status = 0
		}
		e.exec(`INSERT INTO "Images" ("PerceptualHash","Extension","DominantColor","Source","UploaderId","UploadedAt","IsNsfw","IsAnimated","Width","Height","ByteSize","ReviewStatus")
			VALUES ($1::bigint::bit(64), '.png', $2, $3, $4, $5, $6, false, 1000, 1500, 1234, $7)`,
			int64(1)<<(i*4)-1, fmt.Sprintf("#%02x40ff", i*10), fmt.Sprintf(`https://example.com/%d?x=<"uploaderId":null>&y=%d`, i, i),
			ownerID, time.Date(2026, 12, i, 10, 0, 0, i*1000, time.UTC), i%4 == 0, status)
		e.exec(`INSERT INTO "ImageTag" SELECT $1, "Id" FROM "Tags" WHERE "Slug" = ANY($2)`, i, []string{"waifu", "hidden", []string{"maid", "waifu"}[i%2]})
		if i%3 != 0 {
			e.exec(`INSERT INTO "ArtistImage" SELECT "Id", $1 FROM "Artists" WHERE "Id" = $2`, i, i%2+1)
		}
	}
	for _, id := range []int{1, 2, 5} {
		expectStatus(e.t, e.do("POST", fmt.Sprintf("/users/me/albums/favorites/images/%d", id), nil, withToken(reader)), http.StatusNoContent)
	}
	return mod, owner, reader
}

func TestRenderedImagesMatchTheEncoder(t *testing.T) {
	endpoints := func(c *config.Config) {
		c.CDNEndpoints = []config.CDNEndpoint{{Name: "aws", Label: "AWS", URL: "https://aws.test/i"}, {Name: "b2", Label: "B2", URL: "https://b2.test"}}
	}
	for name, mutate := range map[string]func(*config.Config){"single CDN": func(*config.Config) {}, "several CDNs": endpoints} {
		t.Run(name, func(t *testing.T) {
			rendered := newTestEnv(t, mutate)
			mod, owner, reader := seedGallery(rendered)
			plain := rendered.peer()
			uncached := *rendered.cfg
			uncached.Cache.PublicTTL = 0
			plain.cfg = &uncached
			plain.srv = plain.newServer()
			plain.h = plain.srv.Handler()
			if plain.srv.canRender(hydrateOptions{withUserData: true}) || !rendered.srv.canRender(hydrateOptions{withUserData: true}) {
				t.Fatal("the two servers must use different code paths")
			}

			paths := []string{
				"/images?orderBy=UploadedAt&pageSize=5", "/images?orderBy=UploadedAt&pageSize=5&page=2", "/images?orderBy=UploadedAt&page=50",
				"/images?orderBy=Favorites&pageSize=50&isNsfw=All", "/images?orderBy=UploadedAt&includedTags=maid&pageSize=50",
				"/images?orderBy=UploadedAt&includedArtists=emily&pageSize=50", "/images?orderBy=UploadedAt&color=%2314ff40&colorTolerance=60&pageSize=50",
				"/images/1", "/images/4", "/images/12", "/images/999", "/images/3/similar", "/images/3/similar?isNsfw=All&limit=4&maxDistance=20", "/images/12/similar",
			}
			for who, opts := range map[string][]reqOpt{"anonymous": nil, "moderator": {withToken(mod)}, "uploader": {withToken(owner)}, "reader": {withToken(reader)}} {
				for _, path := range paths {
					want := plain.do("GET", path, nil, opts...)
					for round := 1; round <= 2; round++ {
						got := rendered.do("GET", path, nil, opts...)
						a, b := want.Body.String(), got.Body.String()
						if want.Code >= 400 {
							a, b, _ = strings.Cut(a, "traceId")
							b, _, _ = strings.Cut(got.Body.String(), "traceId")
						}
						if got.Code != want.Code || a != b || got.Header().Get("ETag") != want.Header().Get("ETag") {
							t.Fatalf("%s, %s, round %d: status %d/%d\n got %s\nwant %s", who, path, round, got.Code, want.Code, b, a)
						}
					}
				}
			}
		})
	}
}

func TestRenderedImagesFollowWrites(t *testing.T) {
	e := newTestEnv(t)
	mod, _, _ := seedGallery(e)
	peer := e.peer()

	first := decode[imageDto](t, e.do("GET", "/images/1", nil))
	if len(first.Tags) != 1 || first.Tags[0].Name != "Waifu" {
		t.Fatalf("unexpected tags %+v", first.Tags)
	}
	decode[imageDto](t, peer.do("GET", "/images/1", nil))

	expectStatus(t, e.do("PATCH", fmt.Sprintf("/tags/%d", first.Tags[0].ID), map[string]any{"name": "Waifus", "slug": "waifu", "description": "Renamed"}, withToken(mod)), http.StatusOK)
	if got := decode[imageDto](t, e.do("GET", "/images/1", nil)); got.Tags[0].Name != "Waifus" {
		t.Fatalf("a renamed tag must show up at once, got %q", got.Tags[0].Name)
	}

	e.exec(`UPDATE "Images" SET "Source" = 'https://example.com/changed' WHERE "Id" = 1`)
	for name, env := range map[string]*testEnv{"writer": e, "other instance": peer} {
		if got := decode[imageDto](t, env.do("GET", "/images/1", nil)); got.Source == nil || *got.Source != "https://example.com/changed" {
			t.Errorf("%s: changed row served from the cache: %v", name, got.Source)
		}
	}

	if ids, _ := listIDs(t, peer, "orderBy=UploadedAt&pageSize=50"); len(ids) != 9 {
		t.Fatalf("expected 9 safe images, got %v", ids)
	}
	e.exec(`UPDATE "Images" SET "IsNsfw" = true WHERE "Id" = 2`)
	e.exec(`DELETE FROM "Images" WHERE "Id" = 3`)
	if ids, total := listIDs(t, peer, "orderBy=UploadedAt&pageSize=50"); len(ids) != 7 || total != 7 {
		t.Fatalf("changed and deleted images must disappear from other instances immediately, got %v (total %d)", ids, total)
	}
	expectStatus(t, peer.do("GET", "/images/3", nil), http.StatusNotFound)
}

func TestRenderedImagesLiveLongerWhileInstancesAreInSync(t *testing.T) {
	s := &Server{cfg: &config.Config{Cache: config.CacheConfig{PublicTTL: 30 * time.Second}}}
	if got := s.renderedMaxAge(); got != 30*time.Second {
		t.Errorf("without a version sync the TTL applies, got %s", got)
	}
	s.versionSync.lastPoll.Store(time.Now().UnixNano())
	if got := s.renderedMaxAge(); got != renderedImagesMaxAge {
		t.Errorf("in sync: %s, want %s", got, renderedImagesMaxAge)
	}
	s.versionSync.lastPoll.Store(time.Now().Add(-time.Minute).UnixNano())
	if got := s.renderedMaxAge(); got != 30*time.Second {
		t.Errorf("a stalled sync must fall back to the TTL, got %s", got)
	}
}

func TestRenderedImagesAreDroppedWhenTheDataChanges(t *testing.T) {
	var versions dataVersion
	age := time.Minute
	c := newRenderedImages(func() time.Duration { return age }, &versions, 3)
	_, missing, stamp := c.lookup([]int64{1, 2})
	if len(missing) != 2 {
		t.Fatalf("missing = %v", missing)
	}
	c.store(stamp, map[int64]*renderedImage{1: {version: 7}, 2: {version: 8}})
	if found, missing, _ := c.lookup([]int64{1, 2, 3}); len(found) != 2 || len(missing) != 1 || found[1].version != 7 {
		t.Fatalf("found %v, missing %v", found, missing)
	}
	versions.bump(scopeContent)
	c.store(stamp, map[int64]*renderedImage{3: {version: 9}})
	if found, _, _ := c.lookup([]int64{1, 2, 3}); len(found) != 0 {
		t.Fatalf("outdated fragments survived: %v", found)
	}
	_, _, stamp = c.lookup(nil)
	c.store(stamp, map[int64]*renderedImage{1: {}, 2: {}, 3: {}, 4: {}})
	if found, _, _ := c.lookup([]int64{1}); len(found) != 0 {
		t.Fatal("the cache must be cleared when it exceeds its limit")
	}
	_, _, stamp = c.lookup(nil)
	c.store(stamp, map[int64]*renderedImage{1: {}})
	age = 0
	if found, _, _ := c.lookup([]int64{1}); len(found) != 0 {
		t.Fatal("expired fragments must not be used")
	}
}

func TestSimilarImagesAreRankedByDistance(t *testing.T) {
	index := &imageIndex{images: []indexedImage{
		{id: 9, hash: 0b0001}, {id: 8, hash: 0b0111, isNsfw: true}, {id: 7, hash: 0b0010}, {id: 6, hash: 0b1111}, {id: 5, hash: 0}, {id: 4, hash: ^uint64(0)},
	}}
	for _, tc := range []struct {
		nsfw        string
		maxDistance int
		limit       int
		want        []int64
	}{
		{"False", 64, 10, []int64{9, 7, 6, 4}},
		{"All", 64, 3, []int64{9, 7, 8}},
		{"True", 64, 10, []int64{8}},
		{"False", 1, 1, []int64{9}},
		{"False", 0, 10, nil},
	} {
		got := index.similar(5, 0, tc.nsfw, tc.maxDistance, tc.limit)
		if fmt.Sprint(got) != fmt.Sprint(tc.want) {
			t.Errorf("similar(%s, %d, %d) = %v, want %v", tc.nsfw, tc.maxDistance, tc.limit, got, tc.want)
		}
	}
}

func BenchmarkSimilarImages(b *testing.B) {
	index := &imageIndex{images: make([]indexedImage, 50_000)}
	for i := range index.images {
		index.images[i] = indexedImage{id: int64(len(index.images) - i), hash: uint64(i) * 0x9E3779B97F4A7C15}
	}
	for b.Loop() {
		index.similar(1, 42, "False", 64, 12)
	}
}
