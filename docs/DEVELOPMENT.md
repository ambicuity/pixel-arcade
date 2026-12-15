<!-- Made By Ritesh Rana, contact@riteshrana.engineer -->

# Development guide

How the code fits together, and the rules that keep a change from breaking the
live site. For setup and tests, see the [README](../README.md).

## How a run reaches the leaderboard

1. A game ends in the browser. `web/play.mjs` (or `web/block-scores.js` for
   Pixel Blocks) calls `submitScore()` in `web/leaderboard.mjs`.
2. The client checks the name against `web/username-filter.mjs` and sends
   `POST /v1/scores` with the score and the play time in milliseconds.
3. `worker/src/index.js` checks the origin, the rate limit and the body size.
   Then `worker/src/rules.js` validates the game, the name, the score cap and
   the minimum play time.
4. `worker/src/store.js` upserts two rows into `bests`: the `all` row and the
   current week's row. Each keeps only the player's best run.
5. The response carries the new ranks. The page shows them and refreshes its
   Top 10.

Badges are never stored. `web/achievements.mjs` works them out from a player's
scores, both in the browser and in the Worker's `/v1/badges` route.

## Code shared by the page and the Worker

The Worker imports these files straight from `web/`, so Wrangler bundles them
into the Worker:

- `web/username-filter.mjs`
- `web/achievements.mjs`

A change to either one needs a Worker deploy as well as a push. Otherwise the
page and the API disagree about a name or a badge.

## Rules for safe deploys

### Version skew while Pages deploys

While a GitHub Pages deploy rolls out, the CDN updates files one at a time. A
new page script (`play.mjs`, `boards.mjs`, `profile.mjs`) can load next to the
previous build's shared module (`name-badges.mjs`, `achievements.mjs`,
`leaderboard.mjs`). A static `import {x}` of an export that the older module
lacks is a SyntaxError, and the whole page script fails to load.

- Keep new constants local to the page script, or add an optional parameter to
  an existing export. An older module ignores an extra argument.
- To use a new export of a shared module, import the namespace
  (`import * as mod from './x.mjs'`) and check `typeof mod.fn === 'function'`
  before calling it. `profile.mjs` does this for `badgeDetail`.
- Treat new DOM elements as optional in JavaScript (`if (!el) return;`), since
  the older HTML may still be served.
- Before shipping, run the new page scripts against the previous versions of
  the shared modules (`git show HEAD:web/<module>`).

### Deploy order

Deploy the Worker before pushing the site. A new page can then rely on the new
API, and the old page keeps working because the API only adds things. Never
remove or rename an API field the live page reads in the same release that
stops reading it. See [OPERATIONS.md](OPERATIONS.md).

### Content Security Policy

Each HTML page sets its own CSP in a `<meta>` tag: `index.html`,
`leaderboard/index.html`, `player/index.html` and `index-pixel-block.html`.
Everything is `'self'`, plus the API origin in `connect-src`. To call a new
origin, add it to the CSP of every page that needs it. Fonts and textures are
copied into `web/vendor/` instead of being loaded from other sites.

### Offline cache

`web/service-worker.js` precaches the files listed in `CORE`. When you add a
file that a page needs to start, add it to `CORE`. The cache name comes from
`BUILD`, which CI replaces with the commit id, so you never bump a version by
hand. Locally the cache is named `pixel-arcade-dev`. Use the browser's
"Update on reload" option while you work.

## Adding a game

A new game id has to appear in each of these places:

| File | What to add |
|---|---|
| `web/games.mjs` | An entry in `catalog` (name, one-line goal, controls), plus the rules in `create`, `act` and `tick`. |
| `web/art.mjs` | The card thumbnail and the drawing code. |
| `web/play.mjs` | Any game-specific input, status line or loop handling. |
| `web/sound.mjs` | The game's sound effects, plus the WAV files in `web/sfx/arcade/` and the `SOUNDS` list in `web/service-worker.js`. |
| `web/achievements.mjs` | A score goal for the game. |
| `web/leaderboard.mjs` | Only if its scores display differently (Mines shows the time too). |
| `worker/src/rules.js` | An entry in `GAMES` with `maxScore` and `msPerPoint`. The Worker refuses scores for an id that isn't listed. |
| `tests/games.test.mjs`, `worker/test/api.test.mjs` | The game's rules, and a submission that is accepted and one that is refused. |

Then deploy the Worker before pushing the site, so the new board exists when
the first run is posted.

**Known issue:** `MAX_BADGE_NAMES` in `worker/src/index.js` (60) was sized
for six boards of ten. The leaderboard page sends every unique name on its
seven boards in one `fetchBadges` call, which can be up to 70 names. Past 60
the Worker answers 400 and no badges appear. Raise the limit (and deploy the
Worker), or split the request, before the boards fill up. Check it again
whenever you add a board.

## Pixel Blocks

`web/pixelblocks.min.js` is a prebuilt, minified bundle. It is not built from
source in this repo. It makes its score requests through `blockFetch` in
`web/block-scores.js`, which maps them to the Worker:

| Bundle request | Worker call |
|---|---|
| `GET /scores` | the `classic` weekly and all-time boards (the bundle labels the weekly one "monthly") |
| `GET /scores?tables=fiveColor` | the `fivecolor` board |
| `POST /submit` | `POST /v1/scores` to `classic`, or to `fivecolor` when `tables` is `fiveColor` |
| `POST /gameover` | nothing; it answers `{}` |

When you replace the bundle, keep it calling `blockFetch` for these routes and
sending the game timer as `durationMs`. Otherwise Pixel Blocks scores stop
reaching the leaderboard.

## Coding conventions

- Plain ES modules in the browser, with no framework and no build step.
- Every API response uses `{success, data, error}`. Error messages are short
  and readable by players, and never contain internal details.
- SQL is parameterized. Never build a query with string concatenation.
- Every new rule gets a `node:test` test, written before the code.
- Commits follow `<type>: <description>`, with types feat, fix, refactor, docs,
  test, chore, perf and ci.
