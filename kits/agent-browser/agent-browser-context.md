## agent-browser

`agent-browser` is on PATH and drives the headless Chromium from the Playwright kit.

- Before the first command, read the version-matched guide: `agent-browser skills get core`.
  `agent-browser skills list` shows the others, such as `derive-client` for recording
  a site's API.
- Headless only: the sandbox has no display, so `--headed` won't work.
- External sites fail with a proxy error until their host is allowed. That can only be
  done on the host: ask the user to run
  `sbx policy allow network --sandbox <sandbox-name> <host>`.
- HAR recordings and saved browser state contain live session tokens. Keep them out of
  git and delete them when done.
