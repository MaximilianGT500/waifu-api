package server

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/waifu-im/waifu-api/backend/internal/config"
)

func redirect(t *testing.T, e *testEnv, query string, opts ...reqOpt) (string, string) {
	t.Helper()
	w := e.do("GET", "/images/random"+query, nil, opts...)
	expectStatus(t, w, http.StatusFound)
	if got := w.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, a random redirect must never be cached", got)
	}
	if w.Body.Len() != 0 {
		t.Fatalf("unexpected body %q", w.Body.String())
	}
	return w.Header().Get("Location"), w.Header().Get("X-Image-Id")
}

func TestRandomImageRedirectsToTheFile(t *testing.T) {
	e := newTestEnv(t)
	seedGallery(e)

	seen := map[string]bool{}
	for range 80 {
		location, id := redirect(t, e, "")
		if location != "https://cdn.test/"+id+".png" {
			t.Fatalf("Location %q does not belong to image %q", location, id)
		}
		if slices.Contains([]string{"4", "8", "12"}, id) {
			t.Fatalf("image %s is NSFW or not reviewed yet", id)
		}
		seen[id] = true
	}
	if len(seen) < 5 {
		t.Fatalf("80 requests returned only %d different images", len(seen))
	}

	w := e.do("GET", "/images/random?includedTags=maid&orderBy=UploadedAt", nil)
	expectStatus(t, w, http.StatusFound)
	if link := w.Header().Get("Link"); link != `<https://app.test/images/`+w.Header().Get("X-Image-Id")+`>; rel="canonical"` {
		t.Errorf("Link = %q", link)
	}
	if _, id := redirect(t, e, "?includedIds=5"); id != "5" {
		t.Errorf("includedIds was ignored, got image %s", id)
	}
	if _, id := redirect(t, e, "?isNsfw=True&uploadedAfter=2026-12-05"); id != "8" {
		t.Errorf("filters were ignored, got image %s", id)
	}
	w = e.do("HEAD", "/images/random", nil)
	expectStatus(t, w, http.StatusFound)
}

func TestRandomImageHidesDeletedImages(t *testing.T) {
	e := newTestEnv(t)
	seedGallery(e)
	peer := e.peer()
	redirect(t, peer, "?uploadedBefore=2026-12-03")
	e.exec(`DELETE FROM "Images" WHERE "Id" = 1`)
	for range 20 {
		if _, id := redirect(t, peer, "?uploadedBefore=2026-12-03"); id != "2" {
			t.Fatalf("the cached list still serves image %s", id)
		}
	}
	e.exec(`DELETE FROM "Images" WHERE "Id" = 2`)
	expectStatus(t, peer.do("GET", "/images/random?uploadedBefore=2026-12-03", nil), http.StatusNotFound)
}

func TestRandomImageErrors(t *testing.T) {
	e := newTestEnv(t)
	mod, _, _ := seedGallery(e)
	expectStatus(t, e.do("GET", "/images/random?includedTags=unknown", nil), http.StatusNotFound)
	expectStatus(t, e.do("GET", "/images/random?orientation=Diagonal", nil), http.StatusBadRequest)
	expectStatus(t, e.do("GET", "/images/random?size=huge", nil), http.StatusBadRequest)
	expectStatus(t, e.do("GET", "/images/random?reviewStatus=Pending", nil), http.StatusForbidden)
	if _, id := redirect(t, e, "?reviewStatus=Pending&isNsfw=All", withToken(mod)); id != "12" {
		t.Errorf("moderators must be able to pick pending images, got %s", id)
	}
	w := e.do("GET", "/images/random?cdn=aws", nil)
	expectStatus(t, w, http.StatusBadRequest)
	if !strings.Contains(w.Body.String(), "no additional CDN endpoints") {
		t.Errorf("unhelpful message: %s", w.Body.String())
	}
}

func TestRandomImageSizesAndEndpoints(t *testing.T) {
	e := newTestEnv(t, func(c *config.Config) {
		c.CDNEndpoints = []config.CDNEndpoint{{Name: "aws", Label: "AWS", URL: "https://aws.test/files"}}
		c.ImgTransform = config.ImgTransformConfig{Enabled: true, Path: "/cdn-cgi/image/format=auto", WidthParam: "width", CardWidth: 640, PreviewWidth: 1280}
	})
	seedGallery(e)
	for query, want := range map[string]string{
		"?includedIds=5":                       "https://cdn.test/5.png",
		"?includedIds=5&size=original":         "https://cdn.test/5.png",
		"?includedIds=5&size=card":             "https://cdn.test/cdn-cgi/image/format=auto,width=640/5.png",
		"?includedIds=5&size=Preview":          "https://cdn.test/cdn-cgi/image/format=auto,width=1280/5.png",
		"?includedIds=5&cdn=AWS":               "https://aws.test/files/5.png",
		"?includedIds=5&cdn=aws&size=card":     "https://aws.test/cdn-cgi/image/format=auto,width=640/files/5.png",
		"?includedIds=5&size=card&unused=1234": "https://cdn.test/cdn-cgi/image/format=auto,width=640/5.png",
	} {
		if got, _ := redirect(t, e, query); got != want {
			t.Errorf("%s redirects to %q, want %q", query, got, want)
		}
	}
	w := e.do("GET", "/images/random?cdn=gcore", nil)
	expectStatus(t, w, http.StatusBadRequest)
	if !strings.Contains(w.Body.String(), "Available: aws.") {
		t.Errorf("the error must name the endpoints: %s", w.Body.String())
	}
}

func TestVersionEndpoint(t *testing.T) {
	e := newTestEnv(t)
	w := e.do("GET", "/version", nil)
	expectStatus(t, w, http.StatusOK)
	if v := decode[map[string]string](t, w); v["version"] == "" {
		t.Fatalf("no version in %s", w.Body.String())
	}
	expectStatus(t, e.do("GET", "/version", nil, withHeader("If-None-Match", w.Header().Get("ETag"))), http.StatusNotModified)
}
