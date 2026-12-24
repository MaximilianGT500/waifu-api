package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/waifu-im/waifu-api/backend/internal/buildinfo"
)

func usage() {
	out := flag.CommandLine.Output()
	fmt.Fprintf(out, `Usage: %s [flags] [command]

Commands:
  serve        start the API (default)
  migrate      create or update the database tables and exit
  healthcheck  ask a running instance for its health and exit
  version      print the version and exit

Flags:
`, os.Args[0])
	flag.PrintDefaults()
}

func printVersion(w io.Writer) {
	info := buildinfo.Get()
	fmt.Fprintf(w, "waifu-api %s", info.Version)
	if info.Commit != "" {
		fmt.Fprintf(w, " (%s)", info.Commit)
	}
	fmt.Fprintf(w, " %s\n", info.GoVersion)
}

func healthURL(addr, basePath string) (string, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "", err
	}
	if ip := net.ParseIP(host); host == "" || ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	path := "/healthz"
	if base := strings.Trim(strings.TrimSpace(basePath), "/"); base != "" {
		path = "/" + base + path
	}
	return "http://" + net.JoinHostPort(host, port) + path, nil
}

func healthcheck(addr string) error {
	target, err := healthURL(addr, os.Getenv("API_BASE_PATH"))
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return err
	}
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("unhealthy: %s", res.Status)
	}
	return nil
}
