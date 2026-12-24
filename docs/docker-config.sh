#!/bin/sh
set -eu

ROOT=${DOCS_HTML_DIR:-/usr/share/nginx/html}
MARKER="$ROOT/.configured"
[ ! -e "$MARKER" ] || exit 0

text() {
  printf '%s' "$1" | tr '\r\n\t' '   ' | tr -d '"\\<>`$' | sed "s/'/’/g; s/  */ /g; s/^ //; s/ \$//"
}

url() {
  value=$(printf '%s' "$1" | tr -cd 'A-Za-z0-9:/._~%?=@+,-' | sed 's#/*$##')
  case "$value" in
    http://?*|https://?*) printf '%s' "$value" ;;
    *) printf '%s' "$2" ;;
  esac
}

escaped() {
  printf '%s' "$1" | sed 's/[&|\\]/\\&/g'
}

rule() {
  printf 's|%s|%s|g\n' "$1" "$(escaped "$2")"
}

address() {
  rule "https://$1\.waifu-api\.invalid" "$2"
  rule "$1\.waifu-api\.invalid" "${2#*://}"
}

RULES=$(mktemp)
{
  address docs "$(url "${DOCS_URL:-}" http://localhost:8002)"
  address api "$(url "${API_BASE_URL:-}" http://localhost:8000)"
  address www "$(url "${FRONTEND_URL:-}" http://localhost:8001)"
  address git "$(url "${GITHUB_URL:-}" https://github.com/MaximilianGT500/waifu-api)"
  rule '__WAIFU_APP_NAME__' "$(text "${APP_NAME:-Waifu API}")"
  rule '__WAIFU_APP_TAGLINE__' "$(text "${APP_TAGLINE:-The API for your Waifu content.}")"
} > "$RULES"

find "$ROOT" -type f \( -name '*.html' -o -name '*.js' -o -name '*.json' -o -name '*.xml' -o -name '*.txt' \) -exec sed -i -f "$RULES" {} +
rm -f "$RULES"
: > "$MARKER"
