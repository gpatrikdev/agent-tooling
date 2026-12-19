# syntax=docker/dockerfile:1.7
#
# Builds the agent-browser overlay: the native binary, the skills it serves, and a
# wrapper on PATH. No browser: Chromium comes from Docker's Playwright kit.

FROM node:24-bookworm-slim AS build
ARG AGENT_BROWSER_VERSION=0.45.1
ARG TARGETARCH

# npm checks every tarball against the registry's integrity hash. The native
# binary arrives as the per-architecture optional dependency
# @agent-browser/cli-linux-<arch>-gnu. --ignore-scripts skips the postinstall,
# which would only look for Chrome and, if that package were missing, download
# the binary from GitHub instead.
# --jitless keeps Node stable under the QEMU emulation used for the arm64 build.
RUN NODE_OPTIONS=--jitless npm install --no-audit --no-fund --ignore-scripts \
      --prefix /tmp/ab "agent-browser@${AGENT_BROWSER_VERSION}"

RUN <<'EOF'
set -eux
case "$TARGETARCH" in
  amd64) arch=x64 ;;
  arm64) arch=arm64 ;;
  *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;;
esac

pkg=/tmp/ab/node_modules/agent-browser
bin="/tmp/ab/node_modules/@agent-browser/cli-linux-${arch}-gnu/bin/agent-browser"
test -x "$bin"
test -f "$pkg/skill-data/core/SKILL.md"

# The CLI finds its skills by walking up from its own location to a folder that
# holds skill-data/core/SKILL.md, so they sit next to bin/.
dest=/out/usr/local/lib/agent-browser
mkdir -p "$dest/bin" /out/usr/local/bin
cp "$bin" "$dest/bin/agent-browser"
cp -R "$pkg/skill-data" "$pkg/skills" "$dest/"
cp "$pkg/LICENSE" "$dest/LICENSE"

# npm tarballs keep their publisher's uid; normalise to root.
chown -R 0:0 /out
EOF

# Everything the wrapper sets can still be overridden from the environment.
COPY --chmod=0755 <<'EOF' /out/usr/local/bin/agent-browser
#!/bin/sh
# agent-browser wrapper from the agent-browser kit (gpatrikdev/agent-tooling).
set -eu

# Use the Chromium that Docker's Playwright kit installs.
if [ -z "${AGENT_BROWSER_EXECUTABLE_PATH:-}" ]; then
  chrome="$(find "${PLAYWRIGHT_BROWSERS_PATH:-/opt/ms-playwright}" -type f -name chrome \
    ! -path '*headless*' 2>/dev/null | sort | tail -n 1)"
  if [ -n "$chrome" ]; then
    AGENT_BROWSER_EXECUTABLE_PATH="$chrome"
    export AGENT_BROWSER_EXECUTABLE_PATH
  fi
fi

# Container-safe Chromium flags: no user namespace for its sandbox, a small
# /dev/shm, no GPU.
: "${AGENT_BROWSER_ARGS:=--no-sandbox,--disable-dev-shm-usage,--disable-gpu}"
# The Chrome version check fetches a Google blog the sandbox can't reach.
: "${AGENT_BROWSER_NO_VERSION_CHECK:=1}"
export AGENT_BROWSER_ARGS AGENT_BROWSER_NO_VERSION_CHECK

exec /usr/local/lib/agent-browser/bin/agent-browser "$@"
EOF

# Check the overlay works on a plain glibc base, offline.
FROM debian:bookworm-slim AS verified
COPY --from=build /out /
RUN --network=none agent-browser --version \
 && agent-browser skills list | grep -q core

FROM scratch
COPY --from=build /out /
