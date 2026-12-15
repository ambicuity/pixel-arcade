<!-- Made By Ritesh Rana, contact@riteshrana.engineer -->

# Pixel Arcade

Seven pixel-art games (Pixel Blocks, Snake, Breaker, Merge, Stack, Wings and Mines) with
online leaderboards.

- Site: https://pixel-arcade.riteshrana.engineer (GitHub Pages, `web/`)
- API: https://pixel-arcade-api.riteshrana.engineer (Cloudflare Worker + D1, `worker/`)

```
browser ──static files──▶ GitHub Pages (web/)
   │
   └──fetch──▶ Cloudflare Worker (worker/) ──▶ D1 database "pixel-arcade-leaderboard"
```

## Pixel Blocks

Publish the Worker before Pages. Classic uses the existing `classic` board
and 5 Colors uses the separate `fivecolor` board inside the game. Rapid is
unranked. The main arcade still lists seven games. Old `/#classic` links
redirect to `/index-pixel-block.html`.

The bundled game calls `blockFetch` in `web/block-scores.js` for its legacy
score routes and sends the active game timer in milliseconds. Keep these
hooks when updating the bundle. The standalone snapshot is not deployed.

## Layout

| Path | What |
|---|---|
| `web/` | The static site. No build step; ES modules served as-is. |
| `web/leaderboard.mjs` | Leaderboard API client (`API_BASE` switches to `127.0.0.1:8787` on localhost). |
| `web/leaderboard/`, `web/boards.mjs` | The all-games leaderboard page at `/leaderboard/`. |
| `worker/src/` | Worker: routing/CORS (`index.js`), validation (`rules.js`), SQL (`store.js`). |
| `worker/migrations/` | D1 schema. |
| `tests/`, `worker/test/` | `node:test` suites (games, client, API with an in-memory SQLite D1). |
| `.github/workflows/pages.yml` | Runs tests, then deploys `web/` to Pages on push to `main`. |

## Local development

Node 22.13+ and Wrangler.

```bash
cd worker
cp .dev.vars.example .dev.vars   # local allowed origins
npm run migrate:local      # create the local D1 tables
npm run dev                # API on http://127.0.0.1:8787
# second terminal, from the repo root:
python3 -m http.server 8000 --directory web   # open http://localhost:8000
```

Tests (no install needed):

```bash
node --test "tests/*.test.mjs" "worker/test/*.test.mjs"
```

## API

Every response is `{success, data, error}`.

Weekly boards run Monday 00:00 UTC to the next Monday 00:00 UTC (`worker/src/week.js`).
The `bests` table holds one row per game, period and player, where period is `all` or
the week's Monday date. Past weeks stay in the table; they are small, and could feed a
"last week's winners" view later.

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | Liveness. |
| GET | `/v1/leaderboard/:game?limit=10&period=alltime` | Top runs (max 50), ordered by score, then shorter play time, then earliest. `period=weekly` gives this week's board. |
| GET | `/v1/leaderboards?limit=10&period=alltime` | Top runs for all seven games in one call (one SQL query), used by `/leaderboard/`. `period=weekly` or `lastweek` responses add `week: {start, resetsAt}` (for last week, `resetsAt` is when it ended). |
| `GET /v1/players/:name` | A player's best score and rank in every game, all time and this week: `{username, week, stats: {weeksPlayed, weeklyWins}, games: [{game, allTime, weekly}]}` (entries are `null` when not played; `weeklyWins` counts finished weeks only). Profile achievement badges are worked out from this response in `web/achievements.mjs`. Names match case-insensitively; 404 when the player has no scores. |
| `GET /v1/badges?names=a,b,c` | Earned achievement ids for up to 60 players (case-insensitive, duplicates count once): `{players: [{username, badges}]}`; unknown names are left out. Used for the badges next to names on the leaderboard page and in each game's Top 10. |
| POST | `/v1/scores` | Body `{game, username, score, durationMs}`. Keeps each player's best run per game, all-time and for the current week. Returns all-time `rank` plus `weekly: {rank, isPersonalBest, best}`. |

Server-side protection:

- CORS and submissions limited to `ALLOWED_ORIGINS` (the production site).
- 10 submissions per IP per minute (Workers rate-limiting binding).
- Names: 3-20 of `A-Z a-z 0-9 _ -`, case-insensitive unique, a few reserved words blocked.
- Offensive names are refused by `web/username-filter.mjs`, which the page and the
  Worker share. It catches digit swaps (`sh1t`), separators (`f_u_c_k`) and stretched
  letters (`fuuuck`), and lets ordinary words like Scunthorpe, classic and Dickens through.
  **After editing it, redeploy the Worker as well as pushing the site.** Add any new
  wrong blocks or misses to `tests/username-filter.test.mjs`.
- Scores capped at what each game allows, and rejected if the play time is
  impossibly short for the score (`worker/src/rules.js`).
- 1 KB body limit, parameterized SQL, generic 500 messages, errors logged to Workers observability.

Scores are reported by the browser, so a determined player can still forge a
plausible score. The checks above stop impossible values and casual abuse.

## Deploying

Worker (first time, then after Worker changes):

```bash
cd worker
npm run migrate:remote
npm run deploy
```

Site: push to `main`. In the repo settings, **Pages > Source** must be
**GitHub Actions**, and the custom domain is `pixel-arcade.riteshrana.engineer`
(`web/CNAME`). DNS (Cloudflare): `CNAME pixel-arcade -> <github-user>.github.io`,
**DNS only** (grey cloud) so GitHub can issue the HTTPS certificate. Then
tick **Enforce HTTPS**.

The deploy workflow stamps `web/service-worker.js` with the commit id, so every
deploy installs a fresh offline cache; there is no version to bump by hand.

## Moderation

```bash
cd worker
# inspect
wrangler d1 execute pixel-arcade-leaderboard --remote \
  --command "SELECT * FROM bests WHERE game='snake' AND period='all' ORDER BY score DESC LIMIT 20"
# remove a player from every board (all-time and weekly)
wrangler d1 execute pixel-arcade-leaderboard --remote \
  --command "DELETE FROM bests WHERE username='bad_name'"
```

## Costs

Free tiers cover this comfortably: GitHub Pages (public repo), Workers
(100k requests/day), D1 (5 GB, 5M reads and 100k writes per day).
