package migrate

import (
	"context"
	"errors"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
)

func quiet() *slog.Logger { return slog.New(slog.DiscardHandler) }

func newDatabase(t *testing.T, name string) (string, *pgx.Conn) {
	t.Helper()
	admin := os.Getenv("WAIFU_TEST_DATABASE_URL")
	if admin == "" {
		t.Skip("WAIFU_TEST_DATABASE_URL not set; skipping integration test")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `DROP DATABASE IF EXISTS `+name+` WITH (FORCE)`); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `CREATE DATABASE `+name); err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(admin)
	u.Path = "/" + name
	db, err := pgx.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = db.Close(ctx)
		_, _ = conn.Exec(ctx, `DROP DATABASE IF EXISTS `+name+` WITH (FORCE)`)
		_ = conn.Close(ctx)
	})
	return u.String(), db
}

func count(t *testing.T, conn *pgx.Conn, query string, args ...any) int {
	t.Helper()
	var n int
	if err := conn.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestMigrationsAreNumberedConsecutively(t *testing.T) {
	all, err := All()
	if err != nil {
		t.Fatal(err)
	}
	if len(all) < 3 || all[0].Version != initialVersion {
		t.Fatalf("unexpected migrations: %v", all)
	}
	for _, m := range all {
		if strings.TrimSpace(m.SQL) == "" {
			t.Errorf("%s is empty", m)
		}
	}
}

func TestUpCreatesAnEmptyDatabase(t *testing.T) {
	dbURL, conn := newDatabase(t, "waifu_migrate_new")
	ctx := context.Background()
	all, _ := All()

	if _, err := Pending(ctx, dbURL); !errors.Is(err, ErrNoSchema) {
		t.Fatalf("Pending on an empty database: %v", err)
	}
	n, err := Up(ctx, dbURL, quiet())
	if err != nil || n != len(all) {
		t.Fatalf("Up = %d, %v; want %d migrations", n, err, len(all))
	}
	if n, err := Up(ctx, dbURL, quiet()); err != nil || n != 0 {
		t.Fatalf("second Up = %d, %v; want no migrations", n, err)
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "SchemaMigrations"`); got != len(all) {
		t.Fatalf("recorded %d migrations, want %d", got, len(all))
	}
	if pending, err := Pending(ctx, dbURL); err != nil || len(pending) != 0 {
		t.Fatalf("Pending = %v, %v", pending, err)
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "Images"`); got != 0 {
		t.Fatalf("new database holds %d images", got)
	}
}

func TestUpAdoptsAnExistingDatabase(t *testing.T) {
	dbURL, conn := newDatabase(t, "waifu_migrate_existing")
	ctx := context.Background()
	all, _ := All()

	if _, err := conn.Exec(ctx, all[0].SQL); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `
		CREATE TABLE "__EFMigrationsHistory" ("MigrationId" text PRIMARY KEY, "ProductVersion" text NOT NULL);
		INSERT INTO "Tags" ("Name","Slug","Description","ReviewStatus") VALUES ('Waifu','waifu','A female anime character',1)`); err != nil {
		t.Fatal(err)
	}
	pending, err := Pending(ctx, dbURL)
	if err != nil || len(pending) != len(all)-1 {
		t.Fatalf("Pending = %v, %v; want everything except the initial schema", pending, err)
	}
	if n, err := Up(ctx, dbURL, quiet()); err != nil || n != len(all)-1 {
		t.Fatalf("Up = %d, %v", n, err)
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "Tags" WHERE "Slug" = 'waifu'`); got != 1 {
		t.Fatal("existing rows were lost")
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "SiteBanners"`); got != 0 {
		t.Fatal("the banner table should exist and be empty")
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "SchemaMigrations"`); got != len(all) {
		t.Fatalf("recorded %d migrations, want %d", got, len(all))
	}
}

func TestUpRunsOnceForSeveralInstances(t *testing.T) {
	dbURL, conn := newDatabase(t, "waifu_migrate_cluster")
	ctx := context.Background()
	all, _ := All()

	const instances = 6
	applied := make([]int, instances)
	errs := make([]error, instances)
	var wg sync.WaitGroup
	for i := range instances {
		wg.Go(func() { applied[i], errs[i] = Up(ctx, dbURL, quiet()) })
	}
	wg.Wait()
	total := 0
	for i := range instances {
		if errs[i] != nil {
			t.Errorf("instance %d: %v", i, errs[i])
		}
		total += applied[i]
	}
	if total != len(all) {
		t.Errorf("instances applied %d migrations in total, want %d", total, len(all))
	}
	if got := count(t, conn, `SELECT COUNT(*) FROM "SchemaMigrations"`); got != len(all) {
		t.Errorf("recorded %d migrations, want %d", got, len(all))
	}
}

func TestUpContinuesWithoutSchemaPrivileges(t *testing.T) {
	dbURL, conn := newDatabase(t, "waifu_migrate_readonly")
	ctx := context.Background()
	all, _ := All()
	if _, err := conn.Exec(ctx, all[0].SQL+all[1].SQL); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `
		DROP ROLE IF EXISTS waifu_migrate_limited;
		CREATE ROLE waifu_migrate_limited LOGIN PASSWORD 'limited';
		REVOKE CREATE ON SCHEMA public FROM PUBLIC;
		GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO waifu_migrate_limited`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = conn.Exec(ctx, `DROP OWNED BY waifu_migrate_limited; DROP ROLE waifu_migrate_limited`)
	})
	u, _ := url.Parse(dbURL)
	u.User = url.UserPassword("waifu_migrate_limited", "limited")
	if n, err := Up(ctx, u.String(), quiet()); err != nil || n != 0 {
		t.Fatalf("Up = %d, %v; a complete schema must be usable without schema privileges", n, err)
	}
}

func TestUpFailsOnAnEmptyDatabaseWithoutPrivileges(t *testing.T) {
	dbURL, conn := newDatabase(t, "waifu_migrate_denied")
	ctx := context.Background()
	if _, err := conn.Exec(ctx, `
		DROP ROLE IF EXISTS waifu_migrate_denied_user;
		CREATE ROLE waifu_migrate_denied_user LOGIN PASSWORD 'denied';
		REVOKE CREATE ON SCHEMA public FROM PUBLIC`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = conn.Exec(ctx, `DROP ROLE waifu_migrate_denied_user`) })
	u, _ := url.Parse(dbURL)
	u.User = url.UserPassword("waifu_migrate_denied_user", "denied")
	if _, err := Up(ctx, u.String(), quiet()); err == nil {
		t.Fatal("expected an error when the schema cannot be created")
	}
}
