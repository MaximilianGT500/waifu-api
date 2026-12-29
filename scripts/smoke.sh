#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
export VERSION=${VERSION:-dev}
export IMAGE_PREFIX=${IMAGE_PREFIX:-ghcr.io/maximiliangt500/waifu-api}
export COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-waifu-smoke}
EXPECTED=${EXPECTED_VERSION:-$(tr -d '[:space:]' < "$ROOT/VERSION")}
API=http://127.0.0.1:${SMOKE_API_PORT:-18000}
WEB=http://127.0.0.1:${SMOKE_WEB_PORT:-18001}
DOCS=http://127.0.0.1:${SMOKE_DOCS_PORT:-18002}

compose() {
  docker compose --project-directory "$WORK" -f "$WORK/docker-compose.yml" "$@"
}

finish() {
  status=$?
  if [ "$status" -ne 0 ]; then
    compose ps -a || true
    compose logs --tail 60 || true
  fi
  compose down --volumes --timeout 5 > /dev/null 2>&1 || true
  rm -rf "$WORK" 2> /dev/null || sudo -n rm -rf "$WORK" 2> /dev/null || true
  exit "$status"
}
trap finish EXIT

setting() {
  sed -i "s|^$1=.*|$1=$2|" "$WORK/.env"
}

expect() {
  name=$1 wanted=$2 actual=$3
  if [[ "$actual" != *"$wanted"* ]]; then
    printf 'FAIL %s\n  wanted: %s\n  got:    %.300s\n' "$name" "$wanted" "$actual" >&2
    return 1
  fi
  printf 'ok   %s\n' "$name"
}

status() {
  curl -s -o /dev/null -w '%{http_code}' "$@"
}

cp "$ROOT/docker-compose.yml" "$WORK/docker-compose.yml"
cp "$ROOT/.env.example" "$WORK/.env"
sed -i '/^VERSION=/d' "$WORK/.env"
setting BACKEND_PORT "127.0.0.1:${SMOKE_API_PORT:-18000}"
setting FRONTEND_PORT "127.0.0.1:${SMOKE_WEB_PORT:-18001}"
setting DOCS_PORT "127.0.0.1:${SMOKE_DOCS_PORT:-18002}"
setting API_BASE_URL "$API"
setting FRONTEND_URL "$WEB"
setting DOCS_URL "$DOCS"
setting APP_NAME '"Smoke Test"'
setting JWT_KEY "$(head -c 48 /dev/urandom | base64 | tr -d '\n/+=')"
setting VALKEY_PASSWORD "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"

compose up -d --no-build --wait --wait-timeout 180

expect 'version' "\"version\":\"$EXPECTED\"" "$(curl -fsS "$API/version")"
expect 'empty database' '"totalCount":0' "$(curl -fsS "$API/images")"
expect 'no image to redirect to' 404 "$(status "$API/images/random")"

compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
INSERT INTO "Images" ("PerceptualHash", "Extension", "DominantColor", "UploadedAt", "IsNsfw", "IsAnimated", "Width", "Height", "ByteSize", "ReviewStatus")
VALUES (B'0'::bit(64), '.png', '#aabbcc', now(), false, false, 1000, 1500, 12345, 1);
SQL
sleep 1

expect 'image by number' '"dominantColor":"#aabbcc"' "$(curl -fsS "$API/images/1")"
expect 'redirect to a random image' 302 "$(status "$API/images/random?orientation=Portrait")"
expect 'pack rules' '"enabled":true' "$(curl -fsS "$API/packs/rules")"
expect 'image as a card' '"printed":0' "$(curl -fsS "$API/images/1/card")"
expect 'arena ranking' '"items":[]' "$(curl -fsS "$API/arena/leaderboard")"
head -c 2000000 /dev/zero > "$WORK/large.png"
expect 'large files reach the search by image' 400 "$(status -F "file=@$WORK/large.png" "$API/images/search")"
expect 'openapi' "\"version\": \"$EXPECTED\"" "$(curl -fsS "$API/openapi/v1.json")"
expect 'website' '<div id="root">' "$(curl -fsS "$WEB/gallery")"
expect 'website settings' "$API" "$(curl -fsS "$WEB/config.js")"
expect 'documentation' 'Smoke Test' "$(curl -fsS "$DOCS/")"
expect 'documentation settings' "$API/images" "$(curl -fsS "$DOCS/docs/getting-started")"
expect 'server command' "waifu-api $EXPECTED" "$(compose run --rm --no-deps -T backend version)"
expect 'migrations are repeatable' '' "$(compose run --rm -T backend migrate 2>&1)"

compose restart backend > /dev/null
compose up -d --no-build --wait --wait-timeout 180
expect 'data after a restart' '"totalCount":1' "$(curl -fsS "$API/images")"
