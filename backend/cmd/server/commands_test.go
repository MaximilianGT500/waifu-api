package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthURL(t *testing.T) {
	for _, tc := range []struct{ addr, base, want string }{
		{":8080", "", "http://127.0.0.1:8080/healthz"},
		{":8080", "/", "http://127.0.0.1:8080/healthz"},
		{"0.0.0.0:9000", "/api/", "http://127.0.0.1:9000/api/healthz"},
		{"[::]:8080", "api/v9", "http://127.0.0.1:8080/api/v9/healthz"},
		{"10.0.0.5:8080", "", "http://10.0.0.5:8080/healthz"},
	} {
		got, err := healthURL(tc.addr, tc.base)
		if err != nil || got != tc.want {
			t.Errorf("healthURL(%q, %q) = %q, %v; want %q", tc.addr, tc.base, got, err, tc.want)
		}
	}
	if _, err := healthURL("8080", ""); err == nil {
		t.Error("an address without a port separator must be rejected")
	}
}

func TestHealthcheck(t *testing.T) {
	status := http.StatusOK
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/healthz" {
			t.Errorf("unexpected path %q", r.URL.Path)
		}
		w.WriteHeader(status)
	}))
	defer srv.Close()
	t.Setenv("API_BASE_PATH", "/api")
	addr := strings.TrimPrefix(srv.URL, "http://")
	if err := healthcheck(addr); err != nil {
		t.Errorf("healthy instance reported %v", err)
	}
	status = http.StatusServiceUnavailable
	if err := healthcheck(addr); err == nil {
		t.Error("an unavailable instance must fail the check")
	}
	srv.Close()
	if err := healthcheck(addr); err == nil {
		t.Error("an unreachable instance must fail the check")
	}
}
