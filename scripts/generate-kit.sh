#!/usr/bin/env bash
# generate-kit.sh — turn one skill folder into a Docker Sandboxes kit build context.
#
# Usage: scripts/generate-kit.sh <skill> <version> [out-dir]
#
#   <skill>    folder name under skills/ (e.g. tdd)
#   <version>  version to publish (e.g. 1.0.0)
#   [out-dir]  where to write the build context (default: build/<skill>)
#
# Output: <out-dir>/<skill>.yaml (the kit descriptor) and <out-dir>/skill/
# (a copy of the skill). Build and publish it with:
#
#   docker buildx build <out-dir> -f <out-dir>/<skill>.yaml \
#     --platform linux/amd64,linux/arm64 -t docker.io/<ns>/skill-<skill>:<version> --push
#
# If skills/<skill>/kit.yaml exists, it is used as the descriptor instead of the
# generated one (for skills that need extra capabilities such as network access).

set -euo pipefail

SKILL="${1:-}"
VERSION="${2:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${3:-$REPO_ROOT/build/$SKILL}"
SRC="$REPO_ROOT/skills/$SKILL"

die() { echo "error: $*" >&2; exit 1; }

[[ -n "$SKILL" && -n "$VERSION" ]] || die "usage: $0 <skill> <version> [out-dir]"
[[ "$SKILL" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || die "invalid skill name: $SKILL"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][A-Za-z0-9.-]+)?$ ]] || die "invalid version: $VERSION"
[[ -d "$SRC" ]] || die "no skill folder at skills/$SKILL"
[[ -f "$SRC/SKILL.md" ]] || die "skills/$SKILL has no SKILL.md"

rm -rf "$OUT"
mkdir -p "$OUT/skill"
cp -R "$SRC/." "$OUT/skill/"
rm -f "$OUT/skill/kit.yaml"

DESCRIPTOR="$OUT/$SKILL.yaml"

if [[ -f "$SRC/kit.yaml" ]]; then
  cp "$SRC/kit.yaml" "$DESCRIPTOR"
else
  cat > "$DESCRIPTOR" <<EOF
# syntax=docker/sandbox-kit:3
schemaVersion: "3"
kind: mixin
provides: ["skill-$SKILL@$VERSION"]
build: |
  FROM scratch
  COPY skill/ /usr/share/skills/$SKILL/
capabilities:
  - type: com.docker.sandbox/agent-skill@1
    config:
      path: /usr/share/skills/$SKILL
EOF
fi

echo "$DESCRIPTOR"
