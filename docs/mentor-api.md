# `/api/mentor` – read-only progress feed

A Cloudflare Pages Function (`functions/api/mentor.js`) that lets a mentor agent read Paul's live practice
progress from the same D1 database the app syncs to. It is **GET only** and runs **only SELECT
statements** – it never writes, not even the "last seen" update that sign-in does.

Inactive until two environment variables are set (see [Turning it on](#turning-it-on)). Until then every
GET answers `503 {"error":"not configured"}`.

## Usage

```bash
curl -s -H "Authorization: Bearer $MENTOR_TOKEN" https://rudiments-tracker.pages.dev/api/mentor
curl -s -H "Authorization: Bearer $MENTOR_TOKEN" "https://rudiments-tracker.pages.dev/api/mentor?days=30"
curl -s -H "Authorization: Bearer $MENTOR_TOKEN" "https://rudiments-tracker.pages.dev/api/mentor?since=2026-11-01"
```

### Query parameters

| Param | Meaning | Default / limits |
|---|---|---|
| `days=N` | Window = the last N calendar days, today included | 90; whole number 1–365 |
| `since=YYYY-MM-DD` | Window = from that day through today | a real date, not in the future, at most 364 days ago |

Give at most one of them, once. Anything else → `400 {"error":"bad request","detail":"…"}`.
Days are calendar days in `Asia/Jerusalem`.

The window filters `tempoHistory`, `recentSessions` and `practiceDays`. Plan position, weekly goal,
baseline tests, clean max and next tempo always use **all** records (the rules need the full history).

### Status codes (checked in this order)

| Status | Body | When |
|---|---|---|
| 405 | `{"error":"method not allowed"}` + `Allow: GET` | any method other than GET (incl. OPTIONS, HEAD) |
| 503 | `{"error":"not configured"}` | `MENTOR_TOKEN_SHA256` or `MENTOR_USER_ID` missing/malformed, or no `DB` binding |
| 401 | `{"error":"unauthorized"}` + `WWW-Authenticate: Bearer` | missing, malformed or wrong bearer token |
| 400 | `{"error":"bad request","detail":"…"}` | invalid `since` / `days` |
| 503 | `{"error":"not migrated"}` | `users` / `user_records` tables do not exist |
| 404 | `{"error":"unknown user"}` | `MENTOR_USER_ID` has no user row and no records |
| 500 | `{"error":"internal"}` | database error |
| 200 | the view below | |

Every response: `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`,
`X-Content-Type-Options: nosniff`, and **no** CORS headers.

## Response (schemaVersion 1)

A full example built from test fixtures (made-up data): [`mentor-sample.json`](mentor-sample.json).
Fields are only ever added within a schema version; a breaking change bumps `schemaVersion`.

| Field | Description |
|---|---|
| `schemaVersion` | `1` |
| `generatedAt` | ISO time of the response |
| `timeZone` | `"Asia/Jerusalem"` – the zone used for every `day` / `date` key |
| `account.name` | display name from the Google account (no email, no id) |
| `account.memberSince` | ISO time the account first synced |
| `account.recordCounts` | live record counts: `baselines`, `blockResults`, `tempoChanges`, `workouts` (Tempo Studio), `runs`, `handMax`, `undos`, `skips`, `blockCompletions`, `stageRecords` (adaptive plan) and `legacyEntries`, `legacySessions`, `legacyPracticeDays` (older app) |
| `window` | `{since, until, days}` actually used (inclusive) |
| `plan.started` / `plan.planStart` | whether a baseline test exists; date of the first one |
| `plan.planMonth` | month 1–12 of the 12-month plan |
| `plan.stage` | `{n, name, months, goal, exit}` – stage 1–4. **Performance based** since the adaptive plan: 1 + the stage advances Paul approved (`adaptive.stageAdvance`); `months` is the plan's nominal range only |
| `plan.rotationDay` | `{day, focus, technique, apply, coreRudiments}` – today's 5-day rotation slot (advances by completed sessions) and its two core rudiments (day 5's weekly "check" resolved to the actual rudiment) |
| `plan.completedWorkouts` | number of completed Tempo Studio sessions |
| `weeklyGoal` | `{daysTarget: 5, daysPracticedThisWeek, weekStart, weekEnd, days: [{date, practiced}]}` – Sunday–Saturday; a day counts when a session was completed or the older app marked it practised |
| `baselineTests` | `{rudimentId: [{date, bpm, subdivision}]}` – every baseline test, oldest first |
| `rudiments` | per rudiment that has data or is in today's session (keys are plan ids such as `single`, `para`, `flam`): |
| `…name`, `en`, `tier`, `subdivision` | plan metadata |
| `…inTodaysSession` | one of today's core rudiments |
| `…latestCleanMax` | `{bpm, date, source}` or `null` – latest baseline, raised only by clean results played later: a block played clean twice (`clean-block`) or two clean 16-bar runs in a row at the same tempo (`clean-runs`); `baseline` otherwise. An approved new-record raise («שיא חדש») moves the working tempo (`nextSuggestedTempo`) only, never the clean max. Same rule as the app |
| `…legacyLatestClean` | latest clean max recorded by the older app for this rudiment's library exercises, `{bpm, date, subdivision, legacySub}` or `null`. Informational; the plan does not use it |
| `…nextSuggestedTempo` | `{bpm, basis[, parent]}` – the tempo the app will use next. `basis`: `approved-change` (last tempo change Paul approved), `auto-change` (the app changed it by itself, hybrid rule), `undo` (Paul undid the last change), `clean-max` (clean max − 20), `parent` (parent rudiment's tempo − 10), `default` (60) |
| `…cleanRunStreak` | `{runs, bpm}` – clean 16-bar runs in a row at one tempo since the last tempo change or undo (2 → raise) |
| `…lastDecision` | the hybrid rule applied to the latest run: `{kind, auto, needsApproval, from, to, text, basedOnDate}` – `kind` `raise`/`down`/`stay`/`stop`; `needsApproval` `jump` (step of 8) or `record` (above clean max) or null |
| `…lastSuggestion` | what the app's raise rule says about the latest rated block: `{kind, from, to, text, basedOnDate, approved}` – `kind`: `raise` / `down` / `stay` / `stop`; `approved` is whether Paul accepted a raise/down (null for stay/stop). Suggestions never change a tempo by themselves |
| `tempoHistory` | `{key: [item…]}` oldest first, within the window. `key` is a plan rudiment id, or `legacy:<exerciseId>` for an older-app exercise that belongs to no plan rudiment |
| item `date`, `day`, `bpm`, `subdivision` | when, calendar day, tempo, subdivision (`null` when unknown) |
| item `rating`, `reasons`, `reasonNames` | `clean` / `ok` / `broke` (or `null`); "למה?" reason ids (`tension`, `weak`, `stops`, `pain`) and their Hebrew names |
| item `source` | `studio` (Tempo Studio records) or `legacy` (older app entries) |
| item `kind` | `baseline`, `block` (rated session block, with `reps`, `cleanTwice`, `block`, `sessionId`, optional `ladder: {base, top}`), `tempo-change` (approved, with `change` raise/down and `from`), `legacy-clean` (clean-max measurement, with `hard`, `breakBpm`, `brokeAt`, `notes`, `legacySub`), `legacy-work` (working tempo, with `rating`, `notes`, `legacySub`) |
| `recentSessions` | newest first, within the window. Tempo Studio: `{source: "studio", id, date, day, endedAt, done, minutes, rotationDay, stage, blocks: [{date, block, part, rudiment, bpm, subdivision, rating, reasons, reasonNames, reps}]}` (`workoutRecord: false` when blocks exist but the session record never arrived). Older app: `{source: "legacy", id, date, day, ts, minutes, kind, steps, notes}` |
| `adaptive` | the adaptive plan (direction C, "hybrid"), see below |
| `practiceDays` | `[{date, sources, countsTowardWeeklyGoal}]` oldest first, within the window. `sources`: `studio-workout`, `legacy-day`, `legacy-session` |

### `adaptive` (added within schemaVersion 1)

| Field | Description |
|---|---|
| `mode` | `"hybrid"` |
| `todaysSession` | the session the app builds right now: `{minutes: 30, rudimentPoolMinutes: 20, leader, dropped, blocks: [{key, kind, title, rudiment, label, minutes, bpm, subdivision, score, chips, why, tempoBasis, statusToday}]}`. `kind`: `warmup` (4 min), `technique` (3), `rudiment` (by need), `cooldown` (3). `why` is the Hebrew line shown on Today; `chips` e.g. `הכי חלש`, `פער ידיים`; `statusToday`: `completed`, `completed-manual`, `skipped` or null |
| `stageAdvance` | `{stage, since, lastStage, criteria: {rudiments: [{rudiment, baseline, cleanMax, gain, target, met}], hands: {gap, max, source, met}, timeInStage: {days, minDays, met}}, allMet, suggestNow, deferredUntil, history}` – stage 1 ends when single/double/para each gained ≥ 10 BPM of clean max, the hand gap is ≤ 5 and 21 days passed; the move needs Paul's approval |
| `cleanRunStreaks` | `{rudiment: {runs, bpm}}` |
| `handMax` | `{R, L, gap, gapSource}` – per-hand max of single stroke (`{bpm, date}`), gap from per-hand max (`hands`) or single − weak-hand clean max (`weak`) |
| `tempoChanges` | window: `[{id, date, rudiment, from, to, kind, auto, approved, newRecord, reason, basedOn, undone}]` – `auto: true` = applied by itself (raise of 2/4 within clean max, every drop) |
| `undos` | window: `[{date, rudiment, targetId, revertsTo}]` – an undo is a new record; the change stays |
| `runs` | window: `[{date, rudiment, bpm, bars, rating, clean, reasons, sessionId}]` – one 16-bar run each |
| `skips` | window: `[{date, day, block, key, rudiment, plannedSec, remainingSec, movedTo, sessionId}]` – "דלג על בלוק": no tempo effect, not a run |
| `blockCompletions` | window: `[{date, day, block, key, rudiment, plannedSec, actualSec, manual, sessionId}]` – saved the moment a block ends; `manual: true` = marked «סמן כהושלם» on Today (no tempo effect, never a run) |

## Security

- **One account only.** Every query is bound to `MENTOR_USER_ID` (the Google `sub`, the key of
  `users.sub` / `user_records.user_sub`). Other accounts and the unclaimed legacy sync-code table
  (`records`) are never read. Email is never returned.
- **Read-only.** Only `SELECT` statements; tests run the function against a database wrapper that rejects
  anything else and assert the data is byte-identical afterwards.
- **Token.** Only the SHA-256 hex of the token is stored (`MENTOR_TOKEN_SHA256`). The function hashes the
  presented token with `crypto.subtle` and compares the hex digests in constant time.
- **No browser access.** No CORS headers and no OPTIONS handling, so web pages cannot call it from another
  origin; it is meant for server-to-server use. `Cache-Control: no-store`.
- Rotating the token = set a new `MENTOR_TOKEN_SHA256`; revoking = delete it (the endpoint returns 503).
- Keep the token out of chats, logs and repos. Anyone holding it can read Paul's practice history.

## Turning it on

Documentation only – these steps are for Paul to run. Nothing below has been done.

1. **Create a token and its SHA-256** (on your own PC, PowerShell or Git Bash with Node):

   ```bash
   node -e "const c=require('crypto');const t=c.randomBytes(32).toString('base64url');console.log('TOKEN  ',t);console.log('SHA256 ',c.createHash('sha256').update(t).digest('hex'))"
   ```

   Give the TOKEN to the mentor agent (its secret store). Keep only the SHA256 for Cloudflare.

2. **Find your account id** (`sub`) – read-only query against production D1:

   ```bash
   npx wrangler d1 execute rudiments-sync --remote --command "SELECT sub, name FROM users"
   ```

3. **Set the two variables for Cloudflare Pages *production*:**

   ```bash
   npx wrangler pages secret put MENTOR_TOKEN_SHA256 --project-name rudiments-tracker
   npx wrangler pages secret put MENTOR_USER_ID --project-name rudiments-tracker
   ```

   (or Dashboard → Workers & Pages → rudiments-tracker → Settings → Variables and Secrets → Production;
   mark `MENTOR_TOKEN_SHA256` as a secret).

4. **Deploy** (new variables apply to the next deployment): merge to `main` / redeploy production as usual.

5. **Check:**

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $MENTOR_TOKEN" https://rudiments-tracker.pages.dev/api/mentor   # 200
   curl -s -o /dev/null -w "%{http_code}\n" https://rudiments-tracker.pages.dev/api/mentor                                          # 401
   ```

## Local testing

```bash
node tests/mentor-fixtures.js > seed.sql            # two made-up accounts, old + new record formats
npx wrangler d1 migrations apply rudiments-sync --local --persist-to .wrangler/mentor-test
npx wrangler d1 execute rudiments-sync --local --persist-to .wrangler/mentor-test --file seed.sql
npm run build:pages
npx wrangler pages dev dist --local --persist-to .wrangler/mentor-test \
  --binding MENTOR_TOKEN_SHA256=$(node -e "process.stdout.write(require('crypto').createHash('sha256').update('test-token-123').digest('hex'))") \
  --binding MENTOR_USER_ID=fixture-paul-sub
curl -s -H "Authorization: Bearer test-token-123" http://localhost:8788/api/mentor
```

Automated tests: `npx playwright test tests/mentor.spec.js`.

## Shared logic

Clean max, next tempo, raise suggestion, stage, rotation and weekly count come from `js/tempo-core.js`,
the same file the app loads (`js/studio.js` delegates to it), with plan data from `js/plan.js`. A test
loads the app in a browser with the same records and checks both give the same answers.
