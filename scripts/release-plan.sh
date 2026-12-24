#!/usr/bin/env bash
set -euo pipefail

release=true
tag="v$VERSION"

for candidate in "v$VERSION" "$VERSION"; do
  if ! git rev-parse -q --verify "refs/tags/$candidate" > /dev/null; then
    continue
  fi
  tag=$candidate
  assets=$(gh release view "$candidate" --repo "$GITHUB_REPOSITORY" --json assets --jq '.assets[].name' 2> /dev/null || true)
  if grep -qx 'checksums.txt' <<< "$assets"; then
    release=false
  elif [ "$(git rev-parse "refs/tags/$candidate^{commit}")" != "$GITHUB_SHA" ]; then
    echo "::warning::Tag $candidate exists and points to another commit. The images are built from $GITHUB_SHA."
  fi
  break
done

highest=$(printf '%s\n' "$(git tag --list | sed 's/^v//' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' || true)" "${VERSION%%-*}" | sort -V | tail -n 1)
latest=false
if [ "$PRERELEASE" = false ] && [ "$VERSION" = "$highest" ]; then
  latest=true
fi

tags="main,sha-${GITHUB_SHA:0:7}"
if [ "$release" = true ]; then
  tags="$tags,$VERSION"
  if [ "$latest" = true ]; then
    tags="$tags,$MINOR,$MAJOR,latest"
  fi
fi

{
  echo "release=$release"
  echo "tag=$tag"
  echo "latest=$latest"
  echo "prefix=ghcr.io/${GITHUB_REPOSITORY,,}"
  echo "image-tags=$tags"
  echo "created=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} | tee -a "$GITHUB_OUTPUT"

if [ "$release" = true ]; then
  echo "Version $VERSION is new: images \`$tags\` and release \`$tag\`." >> "$GITHUB_STEP_SUMMARY"
else
  echo "Version $VERSION is already released: images \`$tags\` only." >> "$GITHUB_STEP_SUMMARY"
fi
