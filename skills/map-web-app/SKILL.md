---
name: map-web-app
description: Map a web app's public and logged-in pages, what each screen does, and the API behind it (endpoints with request and response shapes), then write it up as docs and Mermaid diagrams for planning. Use when asked to map, document, audit or reverse engineer how a website or web app works, or to plan building something similar.
compatibility: Needs agent-browser and Node.js (the web kit set provides both). The target hosts must be allowed in the sandbox network policy.
allowed-tools: Bash(agent-browser:*), Bash(node:*), Bash(curl:*)
---

# Map a web app

Explore a site like a careful new user, record its traffic, and write down what you
found so someone can plan from it. Everything goes in `site-map/<host>/` in the
workspace.

```
site-map/<host>/
  README.md        overview, scope, what wasn't covered, open questions
  pages.md         every route, public and private, plus a navigation diagram
  features.md      what each screen does: actions, fields, validation, states
  api.md           endpoints with request and response shapes (generated)
  data-model.md    entities and relations as a Mermaid ER diagram
  flows.md         key user flows as Mermaid sequence diagrams
  screens/         one screenshot per distinct screen
  raw/             HAR files and login state: secrets, never committed
```

## Rules

These hold for the whole session. When in doubt, stop and ask.

- **Only the user's own test account**, filled with fake data. Never type real people's
  details or card numbers. Never open ids or accounts that aren't the user's.
- **Ask first** before anything that reaches the outside world or can't be undone:
  sending emails, SMS or notifications, inviting people, payments or refunds, connecting
  integrations (calendars, payment or invoicing providers), changing billing, plan,
  password or security settings, publishing public pages, or deleting data you didn't
  create.
- **Free to do:** navigate, open menus, tabs, modals and filters, search, paginate,
  submit forms empty or with invalid input to see validation, and create, edit and
  delete records you created in this session. Name them `MAP TEST ...`.
- **Go slowly**: one action at a time, no loops over many ids, no fuzzing, no attempts
  to get around logins or permissions.
- **Never write secret values** (tokens, cookies, passwords, personal data) into the
  docs. Field names and types only.
- Remind the user once to check the site's terms on automated access and reverse
  engineering.

## 1. Set up

Read the browser guide once: `agent-browser skills get core`. Use your own session on
every command:

```bash
S=map-<host>
mkdir -p site-map/<host>/raw site-map/<host>/screens
grep -qx 'site-map/\*/raw/' .gitignore 2>/dev/null || echo 'site-map/*/raw/' >> .gitignore
```

**Network.** Open the site. A proxy error means the host isn't allowed. Only the user
can fix that, on their computer, for each host the app uses (often a separate API host):

```bash
sbx policy allow network --sandbox <sandbox-name> <host>
```

**Login.** Never ask for the password in chat. Ask the user to save a logged-in session
on their own computer and put the file at `site-map/<host>/raw/auth-state.json`:

```bash
npx agent-browser@latest install                         # first time: downloads Chrome
npx agent-browser@latest --headed open https://<app>/login
# log in by hand in the window that opens, then:
npx agent-browser@latest state save ./auth-state.json
npx agent-browser@latest close
```

## 2. Public pages

```bash
curl -fsS https://<host>/robots.txt
curl -fsS https://<host>/sitemap.xml        # follow <sitemapindex> entries if present
```

List every route in `pages.md`. Without a sitemap, collect links from the navigation and
footer with `agent-browser --session $S snapshot -i -u`. Open one page per template (one
blog post, one product page), not every page.

## 3. Logged-in app

Start from the saved login, then work through the main navigation one area at a time:

```bash
agent-browser --session $S --state site-map/<host>/raw/auth-state.json open https://<app>/
```

For each area:

```bash
agent-browser --session $S network har start
agent-browser --session $S open https://<app>/<area>     # or click the nav link
agent-browser --session $S snapshot -i -u
# ... explore the area within the rules above ...
agent-browser --session $S screenshot site-map/<host>/screens/<area>-<state>.png
agent-browser --session $S wait 2000       # let the last response bodies arrive
agent-browser --session $S network har stop site-map/<host>/raw/<NN>-<area>.har
```

While exploring, note for each screen: its route, purpose, the actions on it, form
fields with their validation messages, empty, loading and error states, and which
requests each action sends (`agent-browser --session $S network requests --type xhr,fetch`).
Do each important action twice with different inputs, so ids and parameters stand out.

If the app logs you out, stop and ask the user for a fresh `auth-state.json`.

## 4. API catalogue

```bash
node <this skill's folder>/scripts/summarize-har.mjs site-map/<host>/raw/*.har | head -20
node <this skill's folder>/scripts/summarize-har.mjs --host <api-host> \
  site-map/<host>/raw/*.har > site-map/<host>/api.md
```

The first run's hosts table shows which hosts to keep. Treat third-party hosts (payments,
maps, calendars) as integrations and list them in `README.md` instead.

Then edit `api.md`: add one line under each endpoint saying what it's for. If an
endpoint says "body not recorded", record that action again.

The script never prints values, but read the result once before saving to be sure.

## 5. Write it up

- **pages.md**: a table of route, public or logged in, purpose and screenshot, then a
  Mermaid `flowchart` of how the pages link together.
- **features.md**: one section per area: what the user can do, fields and validation,
  states, and the endpoints each action uses.
- **data-model.md**: a Mermaid `erDiagram` of the entities in the responses, their key
  fields, and how they reference each other (for example `serviceId` on a booking).
- **flows.md**: a Mermaid `sequenceDiagram` per key flow (sign-up, the main create
  action, the main paid feature), from user action to requests to result.
- **README.md**: what was covered, the account and plan used, what was skipped and why,
  and open questions.

## 6. Finish

```bash
agent-browser --session $S close
```

Tell the user that `site-map/<host>/raw/` holds live session tokens: log out of the app
in a browser to invalidate them, then delete the folder.
