# Rudiments Tracker (אולפן קצב): instructions for Claude

Paul's drum-rudiments practice app for a practice pad: a 12-month plan, a 30-minute daily session built from his
data, an adaptive tempo, a metronome, and sync between devices. UI entirely Hebrew, RTL. Full product description:
`README.md` (Hebrew). It is a standalone project; it is not related to NIPO or any other repo.

Production: **https://rudiments-tracker.pages.dev** (Cloudflare Pages, Git-linked: every branch gets a preview at
`<branch>.rudiments-tracker.pages.dev`). On any other address sync is read-only and a preview banner shows.

## Layout
| Path | What |
|---|---|
| `index.html`, `css/`, `js/` | Static app, no framework. `plan.js` builds the session, `tempo-core.js` the tempo rules, `studio.js`/`session.js` the screens, `sync.js` the client side of sync |
| `functions/api/` | Pages Functions: `sync`, `claim`, `config`, `mentor` (read-only progress feed, see `docs/mentor-api.md`) |
| `migrations/` | D1 schema (`rudiments-sync`) |
| `tests/` | Playwright specs; `d1-fake.js` stands in for D1 |
| `docs/decisions/` | Decisions; `docs/rebuild/` the Tempo Studio design brief |
| `reference/` | v1 app, sample v1 data and the original spec (historic input) |
| `docs/v2-build-brief.md` | The one-time brief the v2 build followed (historic) |

## Commands
```bash
npm ci                    # once (the cloud setup script already does this)
npm test                  # Playwright, about 1 min; must stay green
npm run screenshots       # screenshots of every screen
npm run build:pages       # copies the static app to dist/ (what Pages publishes)
```
Cloud sessions: the environment sets `PW_CHROMIUM_PATH` so Playwright uses the preinstalled Chromium; do not run
`npx playwright install`. On Paul's PC the variable is unset and Playwright uses its own browser.

## Product rules
- Every record is append-only. Nothing is rewritten or deleted; an undo is a new record.
- Clean max never goes down because of sync, and never rises without two clean runs at the new tempo.
- Tempo changes that need approval ("אשר") never happen without it. Pain stops the session for the day.
- The demo (`?demo=adaptive`) uses its own storage key and never calls the server.
- Keep v1 data migration and v1/v2 JSON import working (`tests/migration.spec.js`).

## Rules
- Work on a branch, push it, and let Paul review and merge. Never push to or rewrite `main`, never force-push.
- Never write to the production D1 (`--remote`) or set Pages secrets without Paul's explicit approval for that
  exact action. Schema changes go in a new numbered migration.
- Never print or commit secrets or tokens (`.dev.vars`, `SYNC_CODE`, `SESSION_SECRET`, the Google client id value).
- UI text in Hebrew; code, comments and commit messages in English.
- Commit identity:
  `git -c user.name=Deadpaul134 -c user.email=166498949+Deadpaul134@users.noreply.github.com commit ...`
- Replies to Paul in short, plain Hebrew.
