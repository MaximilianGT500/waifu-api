#!/usr/bin/env bash
set -euo pipefail

version=$(node scripts/version.mjs get)
title=$(node scripts/version.mjs title)
work=$(mktemp -d)

sed "s|ghcr.io/maximiliangt500/waifu-api|$PREFIX|g" docker-compose.yml > "$work/docker-compose.yml"
cp .env.example "$work/env.example"
cp openapi/WaifuApi.Web.json "$work/openapi.json"
(cd "$work" && sha256sum docker-compose.yml env.example openapi.json) > "$work/checksums.txt"

{
  node scripts/version.mjs notes
  printf '\n### Images\n\n```\n'
  for image in backend gateway frontend docs; do
    printf '%s-%s:%s\n' "$PREFIX" "$image" "$version"
  done
  printf '```\n'
} > "$work/notes.md"

if ! gh release view "$TAG" --repo "$GITHUB_REPOSITORY" > /dev/null 2>&1; then
  options=(--title "$title" --notes-file "$work/notes.md" --target "$GITHUB_SHA" "--latest=$LATEST")
  if [ "$PRERELEASE" = true ]; then
    options+=(--prerelease)
  fi
  gh release create "$TAG" --repo "$GITHUB_REPOSITORY" "${options[@]}"
fi

gh release upload "$TAG" --repo "$GITHUB_REPOSITORY" --clobber \
  "$work/docker-compose.yml" "$work/env.example" "$work/openapi.json"
gh release upload "$TAG" --repo "$GITHUB_REPOSITORY" --clobber "$work/checksums.txt"
