# Contributing

## Set up

You need Go 1.27, Node 26 and Docker. The [README](README.md#local-development) describes how to run the parts separately.

## Checks

```bash
cd backend && gofmt -l . && go vet ./... && go test ./...
```

Tests that need PostgreSQL or Valkey are skipped unless `WAIFU_TEST_DATABASE_URL` and `WAIFU_TEST_REDIS_URL` are set. Use a database that may be emptied.

```bash
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```

The complete stack with freshly built images:

```bash
TAGS=smoke VERSION=$(cat VERSION) docker buildx bake -f docker-bake.hcl --load
VERSION=smoke bash scripts/smoke.sh
```

Changes to the database are new files in `backend/internal/migrate/sql`. Files that were part of a release are never edited.

## Release

1. `node scripts/version.mjs set 10.1.0` writes the version everywhere and starts a section in `CHANGELOG.md`.
2. Write the notes in that section.
3. Push to `main`.

The *Release* workflow runs all checks, builds the images for `linux/amd64` and `linux/arm64`, publishes them and creates the tag `v10.1.0` with a GitHub release from the notes. Pushes without a new version update the `main` images only. A version such as `10.1.0-rc.1` becomes a pre-release and leaves `latest` untouched.

If a run fails halfway, start it again: a version counts as released once its GitHub release contains `checksums.txt`.
