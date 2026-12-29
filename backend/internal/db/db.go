package db

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Pool struct {
	*pgxpool.Pool
}

type Options struct {
	MaxConns         int
	MinConns         int
	StatementTimeout time.Duration
	ApplicationName  string
	KeepAlive        bool
}

func poolSize(n int) int32 {
	switch {
	case n > math.MaxInt32:
		return math.MaxInt32
	case n < 0:
		return 0
	default:
		return int32(n)
	}
}

func Connect(ctx context.Context, url string, opts Options) (*Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = poolSize(opts.MaxConns)
	if cfg.MaxConns == 0 {
		cfg.MaxConns = 20
	}
	cfg.MinConns = poolSize(opts.MinConns)
	if opts.MinConns == 0 {
		cfg.MinConns = 2
	}
	cfg.MinConns = min(cfg.MinConns, cfg.MaxConns)
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second
	cfg.ConnConfig.ConnectTimeout = 10 * time.Second
	if cfg.ConnConfig.RuntimeParams == nil {
		cfg.ConnConfig.RuntimeParams = map[string]string{}
	}
	if opts.StatementTimeout > 0 {
		cfg.ConnConfig.RuntimeParams["statement_timeout"] = strconv.FormatInt(opts.StatementTimeout.Milliseconds(), 10)
	}
	cfg.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"] = "60000"
	name := opts.ApplicationName
	if name == "" {
		name = "waifu-api"
	}
	if len(name) > 63 {
		name = name[:63]
	}
	cfg.ConnConfig.RuntimeParams["application_name"] = name
	if opts.KeepAlive {
		cfg.ConnConfig.RuntimeParams["tcp_keepalives_idle"] = "15"
		cfg.ConnConfig.RuntimeParams["tcp_keepalives_interval"] = "5"
		cfg.ConnConfig.RuntimeParams["tcp_keepalives_count"] = "3"
	}

	cfg.AfterConnect = useUTC

	p, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := p.Ping(pingCtx); err != nil {
		p.Close()
		return nil, err
	}
	return &Pool{Pool: p}, nil
}

func useUTC(_ context.Context, conn *pgx.Conn) error {
	conn.TypeMap().RegisterType(&pgtype.Type{
		Name:  "timestamptz",
		OID:   pgtype.TimestamptzOID,
		Codec: &pgtype.TimestamptzCodec{ScanLocation: time.UTC},
	})
	return nil
}

func WaitReady(ctx context.Context, url string, timeout time.Duration, log *slog.Logger) error {
	deadline := time.Now().Add(timeout)
	for delay := 500 * time.Millisecond; ; delay = min(delay*2, 5*time.Second) {
		err := ping(ctx, url)
		if err == nil || ctx.Err() != nil || isPermanent(err) || time.Now().Add(delay).After(deadline) {
			return err
		}
		log.Info("database not reachable yet, retrying", "in", delay.String(), "error", err)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
	}
}

func ping(ctx context.Context, url string) error {
	pctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	conn, err := pgx.Connect(pctx, url)
	if err != nil {
		return err
	}
	defer conn.Close(pctx)
	return conn.Ping(pctx)
}

func isPermanent(err error) bool {
	return hasCode(err, "28P01") || hasCode(err, "28000") || hasCode(err, "3D000")
}

func IsUniqueViolation(err error) bool {
	return hasCode(err, "23505")
}

func IsForeignKeyViolation(err error) bool {
	return hasCode(err, "23503")
}

func IsUndefinedTable(err error) bool {
	return hasCode(err, "42P01")
}

func ConstraintName(err error) string {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.ConstraintName
	}
	return ""
}

func hasCode(err error, code string) bool {
	if err == nil {
		return false
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == code
	}
	type coded interface{ SQLState() string }
	var c coded
	if errors.As(err, &c) {
		return c.SQLState() == code
	}
	return false
}
