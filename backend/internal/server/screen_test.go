package server

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestScreenValidation(t *testing.T) {
	for _, q := range []string{"screen=0x1", "screen=240", "screen=800x-1", "screen=1x16385", "screen=", "maxCrop=50", "screen=20x30&screen=10x20", "screen=1x1&maxCrop=101", "screen=1x1&maxCrop=-1", "screen=1x1&maxCrop=0.1", "screen=1x1&maxCrop=", "screen=1x1&maxCrop=0&maxCrop=1"} {
		if _, err := parseScreen(httptest.NewRequest("GET", "/images?"+q, nil)); err == nil {
			t.Errorf("accepted %s", q)
		}
	}
	for query, want := range map[string]string{"": "", "screen=100X80": "100x80:35", "screen=1x16384&maxCrop=0": "1x16384:0"} {
		got, err := parseScreen(httptest.NewRequest("GET", "/images?"+query, nil))
		if err != nil || got.key() != want {
			t.Errorf("%s: %v, %v", query, got, err)
		}
	}
	seen := map[string]bool{}
	for _, screen := range []*screenFit{nil, {1, 1, 0}, {1, 1, 1}, {2, 1, 0}, {1, 2, 0}} {
		k := imageListKey(&imageFilter{screen: screen}, orderNewest)
		if seen[k] {
			t.Error("screen cache collision")
		}
		seen[k] = true
	}
}

func TestScreenLists(t *testing.T) {
	e := newTestEnv(t)
	token := trustedUploader(t, e)
	ids := uploadMany(t, e, token, 8901, 3, nil)
	// Portrait (160x200), square (160x160) and wide (200x160).
	e.exec(`UPDATE "Images" SET "Height"=160 WHERE "Id"=$1`, ids[1])
	e.exec(`UPDATE "Images" SET "Width"=200,"Height"=160 WHERE "Id"=$1`, ids[2])
	for _, c := range []struct {
		query string
		count int
	}{
		{"", 3}, {"screen=100x100&maxCrop=19", 1}, {"screen=100x100&maxCrop=20", 3},
		{"screen=160x200&maxCrop=0", 1}, {"screen=161x161&maxCrop=100", 0},
		{"screen=160x128&maxCrop=0&orderBy=Trending", 1}, {"screen=80x100&orderBy=Favorites", 2},
		{"screen=160x128&maxCrop=0&orientation=Portrait", 0},
		{fmt.Sprintf("screen=100x100&maxCrop=0&includedIds=%d", ids[0]), 0},
	} {
		for _, endpoint := range []string{"/images?", "/images/facets?"} {
			w := e.do("GET", endpoint+c.query, nil)
			expectStatus(t, w, 200)
			if got := decode[struct{ TotalCount int }](t, w).TotalCount; got != c.count {
				t.Errorf("%s%s: got %d, want %d", endpoint, c.query, got, c.count)
			}
		}
	}
	expectStatus(t, e.do("GET", "/images?maxCrop=5", nil), 400)
	feed := e.do("GET", "/images/feed?screen=100x100&maxCrop=0", nil)
	expectStatus(t, feed, 200)
	if body := feed.Body.String(); strings.Count(body, "<entry>") != 1 || !strings.Contains(body, "screen=100x100") || !strings.Contains(body, "maxCrop=0") {
		t.Errorf("unexpected feed: %s", body)
	}
	album := "/users/me/albums/favorites/images"
	expectStatus(t, e.do("POST", fmt.Sprintf("%s/%d", album, ids[0]), nil, withToken(token)), 204)
	for query, want := range map[string]int{"screen=80x100&maxCrop=0": 1, "screen=80x80&maxCrop=0": 0} {
		w := e.do("GET", album+"?"+query, nil, withToken(token))
		expectStatus(t, w, 200)
		if got := decode[struct{ TotalCount int }](t, w).TotalCount; got != want {
			t.Errorf("album %s: got %d, want %d", query, got, want)
		}
	}
}
