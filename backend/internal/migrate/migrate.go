package migrate

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

//go:embed sql/*.sql
var sqlFiles embed.FS

const (
	initialVersion        = 1
	lockClass             = "waifu-schema"
	insufficientPrivilege = "42501"
)

var ErrNoSchema = errors.New("the database contains no tables; start with DATABASE_AUTO_MIGRATE=true or run the migrate command")

type Migration struct {
	Version int
	Name    string
	SQL     string
}

func (m Migration) String() string { return fmt.Sprintf("%04d_%s", m.Version, m.Name) }

func All() ([]Migration, error) {
	entries, err := fs.ReadDir(sqlFiles, "sql")
	if err != nil {
		return nil, err
	}
	out := make([]Migration, 0, len(entries))
	for _, entry := range entries {
		name := strings.TrimSuffix(entry.Name(), ".sql")
		number, label, ok := strings.Cut(name, "_")
		version, err := strconv.Atoi(number)
		if !ok || err != nil {
			return nil, fmt.Errorf("migration %q must be named NNNN_description.sql", entry.Name())
		}
		body, err := fs.ReadFile(sqlFiles, path.Join("sql", entry.Name()))
		if err != nil {
			return nil, err
		}
		out = append(out, Migration{Version: version, Name: label, SQL: string(body)})
	}
	slices.SortFunc(out, func(a, b Migration) int { return a.Version - b.Version })
	for i, m := range out {
		if m.Version != i+initialVersion {
			return nil, fmt.Errorf("migration %s is out of order", m)
		}
	}
	return out, nil
}

type schemaState struct {
	tracked    bool
	hasContent bool
	applied    map[int]bool
}

func readState(ctx context.Context, conn *pgx.Conn) (*schemaState, error) {
	st := &schemaState{applied: map[int]bool{}}
	err := conn.QueryRow(ctx, `SELECT to_regclass('"SchemaMigrations"') IS NOT NULL, to_regclass('"Images"') IS NOT NULL`).
		Scan(&st.tracked, &st.hasContent)
	if err != nil || !st.tracked {
		return st, err
	}
	rows, err := conn.Query(ctx, `SELECT "Version" FROM "SchemaMigrations"`)
	if err != nil {
		return nil, err
	}
	versions, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return nil, err
	}
	for _, v := range versions {
		st.applied[v] = true
	}
	return st, nil
}

func (st *schemaState) pending(all []Migration) []Migration {
	var out []Migration
	for _, m := range all {
		if st.applied[m.Version] || (m.Version == initialVersion && st.hasContent) {
			continue
		}
		out = append(out, m)
	}
	return out
}

func connect(ctx context.Context, url string) (*pgx.Conn, error) {
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.ConnectTimeout = 10 * time.Second
	cfg.RuntimeParams["application_name"] = "waifu-api/migrations"
	return pgx.ConnectConfig(ctx, cfg)
}

func closeConn(ctx context.Context, conn *pgx.Conn) {
	cctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	_ = conn.Close(cctx)
}

func Pending(ctx context.Context, url string) ([]Migration, error) {
	all, err := All()
	if err != nil {
		return nil, err
	}
	conn, err := connect(ctx, url)
	if err != nil {
		return nil, err
	}
	defer closeConn(ctx, conn)
	st, err := readState(ctx, conn)
	if err != nil {
		return nil, err
	}
	if !st.hasContent {
		return nil, ErrNoSchema
	}
	return st.pending(all), nil
}

func Up(ctx context.Context, url string, log *slog.Logger) (int, error) {
	all, err := All()
	if err != nil {
		return 0, err
	}
	conn, err := connect(ctx, url)
	if err != nil {
		return 0, err
	}
	defer closeConn(ctx, conn)

	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock(hashtext($1), 0)`, lockClass); err != nil {
		return 0, fmt.Errorf("waiting for the migration lock: %w", err)
	}
	if _, err := conn.Exec(ctx, `SET lock_timeout = '30s'`); err != nil {
		return 0, err
	}
	st, err := readState(ctx, conn)
	if err != nil {
		return 0, err
	}
	applied, err := up(ctx, conn, st, all, log)
	var pgErr *pgconn.PgError
	if st.hasContent && errors.As(err, &pgErr) && pgErr.Code == insufficientPrivilege {
		log.Warn("the database user may not change the schema, continuing with the existing one", "error", err)
		return applied, nil
	}
	return applied, err
}

func up(ctx context.Context, conn *pgx.Conn, st *schemaState, all []Migration, log *slog.Logger) (int, error) {
	pending := st.pending(all)
	if !st.tracked || (st.hasContent && !st.applied[initialVersion]) {
		if err := track(ctx, conn, st, all[0]); err != nil {
			return 0, fmt.Errorf("preparing the migration table: %w", err)
		}
	}
	if len(pending) > 0 {
		log.Info("updating the database schema", "pending", len(pending), "newDatabase", !st.hasContent)
	}
	for i, m := range pending {
		start := time.Now()
		if err := apply(ctx, conn, m); err != nil {
			return i, fmt.Errorf("migration %s: %w", m, err)
		}
		log.Info("migration applied", "migration", m.String(), "duration", time.Since(start).Round(time.Millisecond).String())
	}
	return len(pending), nil
}

func track(ctx context.Context, conn *pgx.Conn, st *schemaState, initial Migration) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if !st.tracked {
			if _, err := tx.Exec(ctx, `
				CREATE TABLE "SchemaMigrations" (
					"Version" integer NOT NULL,
					"Name" text NOT NULL,
					"AppliedAt" timestamp with time zone NOT NULL DEFAULT now(),
					CONSTRAINT "PK_SchemaMigrations" PRIMARY KEY ("Version")
				)`); err != nil {
				return err
			}
		}
		if !st.hasContent {
			return nil
		}
		return record(ctx, tx, initial)
	})
}

func apply(ctx context.Context, conn *pgx.Conn, m Migration) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, m.SQL); err != nil {
			return err
		}
		return record(ctx, tx, m)
	})
}

func record(ctx context.Context, tx pgx.Tx, m Migration) error {
	_, err := tx.Exec(ctx, `INSERT INTO "SchemaMigrations" ("Version", "Name") VALUES ($1, $2) ON CONFLICT DO NOTHING`, m.Version, m.Name)
	return err
}
