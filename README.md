<!-- Made By Ritesh Rana, contact@riteshrana.engineer -->

# Pixel Arcade

Seven pixel-art games (Pixel Blocks, Snake, Breaker, Merge, Stack, Wings and
Mines) with online all-time and weekly leaderboards, player profiles and
achievement badges. Free to play, no account needed, and it works offline.

- Site: https://pixel-arcade.riteshrana.engineer (GitHub Pages, `web/`)
- API: https://pixel-arcade-api.riteshrana.engineer (Cloudflare Worker + D1, `worker/`)

```
browser ──static files──▶ GitHub Pages (web/)
   │
   └──fetch──▶ Cloudflare Worker (worker/) ──▶ D1 database "pixel-arcade-leaderboard"
```

| Doc | Read it when |
|---|---|
| This README | you want to run, test or call the API |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | you change the code: module map, adding a game, rules that keep deploys safe |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | you deploy, roll back, moderate names or check the live site |

## The games

| Game | Board id | Controls |
|---|---|---|
| Pixel Blocks | `classic` (Classic mode), `fivecolor` (5 Colors mode) | Arrows move, Up rotates, Down drops |
| Snake | `snake` | Arrow keys or swipe |
| Breaker | `breaker` | Arrows or drag |
| Merge | `merge` | Arrow keys or swipe |
| Stack | `stack` | Tap or Space |
| Wings | `wings` | Tap or Space to flap |
| Mines | `mines` | Tap to reveal; Flag or right-click to mark |

Pixel Blocks runs on its own page, `/index-pixel-block.html`. Old `/#classic`
links redirect there. Its Classic mode posts to the `classic` board and its
5 Colors mode to a separate `fivecolor` board. Rapid mode is unranked. The
arcade home, the leaderboard page and the profiles show only the seven main
boards, so `fivecolor` appears only inside Pixel Blocks.

The six other games run inside `/` and are chosen by the URL hash (`/#snake`).

## Local development

You need Node 22.13 or newer (the Worker tests use `node:sqlite`) and Wrangler.

```bash
cd worker
cp .dev.vars.example .dev.vars   # local allowed origins
npm run migrate:local            # create the local D1 tables
npm run dev                      # API on http://127.0.0.1:8787
# second terminal, from the repo root:
python3 -m http.server 8000 --directory web   # open http://localhost:8000
```

On `localhost` and `127.0.0.1`, `web/leaderboard.mjs` sends API calls to
`http://127.0.0.1:8787` instead of production.

## Tests

No install is needed:

```bash
node --test "tests/*.test.mjs" "worker/test/*.test.mjs"
```

| Suite | Covers |
|---|---|
| `tests/games.test.mjs` | the rules of the arcade games |
| `tests/leaderboard-client.test.mjs` | the API client in `web/leaderboard.mjs` |
| `tests/achievements.test.mjs`, `tests/winners.test.mjs` | badges and weekly winners |
| `tests/username-filter.test.mjs` | the offensive-name filter |
| `tests/tabs.test.mjs` | the All time / This week tabs |
| `worker/test/api.test.mjs` | every API route, against an in-memory SQLite D1 (`fake-d1.mjs`) |
| `worker/test/week.test.mjs` | the Monday 00:00 UTC week boundaries |
| `worker/test/house-scores.test.mjs` | the house scores that fill empty boards ([OPERATIONS.md](docs/OPERATIONS.md#house-scores)) |

CI runs the same command on every push and pull request (Node 24), and deploys
only if it passes.

## Layout

| Path | What |
|---|---|
| `web/` | The static site. No build step; ES modules are served as they are. |
| `web/index.html`, `web/play.mjs`, `web/games.mjs`, `web/art.mjs`, `web/sound.mjs` | The arcade home and the six hash-routed games. |
| `web/index-pixel-block.html`, `web/pixelblocks.min.js`, `web/arcade.js` | Pixel Blocks. |
| `web/block-scores.js` | Adapts Pixel Blocks' score requests (`/scores`, `/submit`, `/gameover`) to the Worker API. |
| `web/leaderboard.mjs` | The API client. |
| `web/leaderboard/`, `web/boards.mjs` | The all-games leaderboard page at `/leaderboard/`, with All time, This week (`#weekly`) and Last week (`#lastweek`) tabs. |
| `web/player/`, `web/profile.mjs` | Player profiles at `/player/#name`. |
| `web/achievements.mjs`, `web/name-badges.mjs`, `web/winners.mjs` | Badges and weekly winners. Shared with the Worker. |
| `web/sponsors.mjs`, `web/sponsors.css`, `web/partners/` | The "Sponsored by" strip on every page. |
| `web/username-filter.mjs` | The offensive-name filter. Shared with the Worker. |
| `web/service-worker.js` | The offline cache. CI stamps it with the commit id. |
| `worker/src/` | The Worker: routing, CORS and the cron handler (`index.js`), validation (`rules.js`), SQL (`store.js`), weeks (`week.js`), house scores (`house.js`). |
| `worker/migrations/` | The D1 schema. |
| `worker/src/house.js` | House scores: the daily cron job that fills each new week. `worker/scripts/house-scores.mjs` is the one-off seed. |
| `.github/workflows/pages.yml` | Runs the tests, then deploys `web/` to Pages on a push to `main`. |

## API

Base URL: `https://pixel-arcade-api.riteshrana.engineer`. Every response is
JSON in the envelope `{success, data, error}`.

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{status: "ok"}` |
| GET | `/v1/leaderboard/:game?limit=10&period=alltime` | The top runs for one board (`limit` up to 50). `:game` is one of the seven ids or `fivecolor`. |
| GET | `/v1/leaderboards?limit=10&period=alltime` | The top runs for all seven main boards in one query. Used by `/leaderboard/`. |
| GET | `/v1/players/:name` | A player's best score and rank in each game, all time and this week: `{username, week, stats: {weeksPlayed, weeklyWins}, games: [{game, allTime, weekly}]}`. An entry is `null` for a game not played, and `weeklyWins` counts finished weeks only. 404 if the player has no scores. |
| GET | `/v1/badges?names=a,b,c` | Earned achievement ids for up to 70 players (ten per board): `{players: [{username, badges}]}`. Unknown names are left out. |
| POST | `/v1/scores` | Body `{game, username, score, durationMs}`. Keeps the player's best run, all time and for this week. Returns the all-time `rank` plus `weekly: {rank, isPersonalBest, best}`. |

`period` is `alltime` (the default), `weekly` or `lastweek`. Weekly and
last-week responses add `week: {start, resetsAt}`; for last week, `resetsAt`
is when that week ended. Weeks run from Monday 00:00 UTC to the next Monday
00:00 UTC (`worker/src/week.js`).

Runs are ranked by score, then shorter play time, then earliest run. Player
names match case-insensitively everywhere.

### Storage

The `bests` table holds one row per game, period and player. `period` is `all`
or the Monday (`YYYY-MM-DD`, UTC) that starts the week. A run updates both its
`all` row and its week's row. Past weeks stay in the table because they feed
last week's winners and the `weeklyWins` count.

### Server-side protection

- CORS and submissions are limited to `ALLOWED_ORIGINS` (the production site).
- 10 submissions per IP per minute (the Workers rate-limiting binding).
- Names are 3-20 characters of `A-Z a-z 0-9 _ -`, unique regardless of case,
  with a few reserved words blocked. Names starting with `CPU_` belong to the
  house players ([OPERATIONS.md](docs/OPERATIONS.md#house-scores)).
- `web/username-filter.mjs` refuses offensive names. The page and the Worker
  share it. It catches digit swaps (`sh1t`), separators (`f_u_c_k`) and
  stretched letters (`fuuuck`), and lets ordinary words like Scunthorpe,
  classic and Dickens through.
- Scores are capped at what each game allows, and refused if the play time is
  impossibly short for the score (`worker/src/rules.js`).
- 1 KB body limit (counted in bytes), parameterized SQL, generic 500 messages. Errors are logged
  to Workers observability.

Scores are reported by the browser, so a determined player can still forge a
plausible score. The checks stop impossible values and casual abuse.

## Sponsors

Pixel Arcade is free to play thanks to these sponsors. They appear in the
"Sponsored by" strip on the arcade home, the leaderboards, player profiles and
the Pixel Blocks footer.

| | Sponsor | What they do |
|---|---|---|
| <img src="web/partners/new-grad-jobs.png" width="24" height="24" alt=""> | [New Grad Jobs](https://jobs.riteshrana.engineer/) | New grad and entry-level jobs, updated every 30 minutes. |
| <img src="web/partners/utilio.png" width="24" height="24" alt=""> | [Utilio](https://utilio.riteshrana.engineer/) | 546 free online tools that run in your browser. |
| <img src="web/partners/expertedge.png" width="24" height="24" alt=""> | [ExpertEdge](https://www.expertedge.org/roles/devops-engineer?utm_source=riteshrana&utm_medium=newsletter&utm_campaign=team-partner) | DevOps courses: Kubernetes, Terraform, Argo CD and OpenTelemetry. |
| <img src="web/partners/tailr.png" width="24" height="24" alt=""> | [Tailr](https://tailr.uk/) | Truthful, ATS-ready resumes tailored to every job. |
| <img src="web/partners/whatsmyip.png" width="24" height="24" alt=""> | [whatsmyip](https://whatsmyip.riteshrana.engineer/) | Privacy-first network toolkit: your IP, leak tests, speed, MTR, DNS and more. |

Want to sponsor Pixel Arcade? Email [contact@riteshrana.engineer](mailto:contact@riteshrana.engineer).

The list lives in `web/sponsors.mjs`, with the logos in `web/partners/`. To
add or change a sponsor, update that list, this table and the
`/partners/` entries in `web/service-worker.js`. `tests/sponsors.test.mjs`
fails until all of them agree.

## Costs

The free tiers cover this comfortably: GitHub Pages (public repo), Workers
(100k requests a day) and D1 (5 GB, 5M reads and 100k writes a day).
