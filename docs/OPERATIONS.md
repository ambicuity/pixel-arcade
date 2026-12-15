<!-- Made By Ritesh Rana, contact@riteshrana.engineer -->

# Operations runbook

Deploying, rolling back and moderating Pixel Arcade in production.

| Piece | Where | Deployed by |
|---|---|---|
| Site | `pixel-arcade.riteshrana.engineer` (GitHub Pages) | a push to `main` |
| API | `pixel-arcade-api.riteshrana.engineer` (Cloudflare Worker) | `npm run deploy` in `worker/` |
| Data | D1 database `pixel-arcade-leaderboard` | `npm run migrate:remote` in `worker/` |

## Deploying

Always deploy in this order: **migration, Worker, site.**

```bash
cd worker
npm run migrate:remote   # applies any new files in migrations/
npm run deploy           # publishes the Worker
cd ..
git push origin main     # CI runs the tests, then publishes web/ to Pages
```

Run the migration and the Worker deploy back to back, so the live Worker never
runs against a schema it doesn't expect. Push the site last, so the new pages
find the API they need.

Redeploy the Worker as well as pushing the site after you change anything it
imports from `web/` (`username-filter.mjs`, `achievements.mjs`) or anything in
`worker/`.

CI stamps `web/service-worker.js` with the commit id, so each deploy installs
a fresh offline cache. Returning players get the new version the next time
they load the page after the new service worker activates.

### Checking a deploy

- Site build: the **Actions** tab, workflow "Test and deploy to GitHub Pages".
- API: `curl https://pixel-arcade-api.riteshrana.engineer/health` should
  return `{"success":true,"data":{"status":"ok"},"error":null}`.
- Games: play every arcade game in headless Chromium against the live site.
  From the parent `pixel-arcade/` folder:

  ```bash
  CHECK_BASE=https://pixel-arcade.riteshrana.engineer CHECK_PAGE=/ \
    .venv/bin/python scripts/check_games.py
  ```

  On the live site `/#classic` redirects to Pixel Blocks, so for that entry
  the script checks the redirect, the board, the three modes and the
  leaderboard ticker instead of the arcade game flow.

- Worker errors: Cloudflare dashboard, **Workers > pixel-arcade-leaderboard >
  Observability**.

## Rolling back

- **Site:** revert the bad commit and push (`git revert <sha> && git push`).
  CI publishes the previous files under a new service-worker build id.
- **Worker:** `npx wrangler rollback` in `worker/` returns to the previous
  version. `npx wrangler deployments list` shows the version history.
- **Database:** D1 Time Travel restores the database to any minute in the last
  30 days. Find a bookmark with
  `npx wrangler d1 time-travel info pixel-arcade-leaderboard --timestamp=<ISO time>`,
  then restore it with
  `npx wrangler d1 time-travel restore pixel-arcade-leaderboard --bookmark=<bookmark>`.
  A restore overwrites every score posted since then.

Migrations only move forward. To undo one, write a new migration.

## Moderation

Run these from `worker/`:

```bash
# Look at the top of a board
npx wrangler d1 execute pixel-arcade-leaderboard --remote \
  --command "SELECT * FROM bests WHERE game='snake' AND period='all' ORDER BY score DESC LIMIT 20"

# Remove one player from every board, all time and weekly
npx wrangler d1 execute pixel-arcade-leaderboard --remote \
  --command "DELETE FROM bests WHERE username='bad_name'"
```

Names match case-insensitively (the column is `COLLATE NOCASE`), so
`'Bad_Name'` deletes the same rows.

To stop a name from coming back, add the word to `web/username-filter.mjs`.
Add a test to `tests/username-filter.test.mjs`, check for false positives
against `/usr/share/dict/words`, then deploy the Worker and push the site.

## House scores

The boards start filled with clearly labelled house players (`CPU_Ace`,
`CPU_Bolt` and so on), like the default high-score table on an arcade cabinet.
Each board gets ten house runs for last week, this week and all time. Every
house score sits below that game's score badge, so a player who earns the
badge is above all of them. A real player who beats a house score simply
ranks above it.

New weeks fill themselves. A cron trigger runs the Worker's `scheduled`
handler daily at 00:05 UTC (`triggers` in `worker/wrangler.jsonc`). The first
run in a week writes that week's house runs, dated just after Monday 00:00
UTC, and raises a house player's all-time best if the new run beats it. Later
runs that week change nothing, so a missed Monday is covered on Tuesday. The
code is `worker/src/house.js`; its tests are `worker/test/house-scores.test.mjs`.
Failures are logged to Workers observability as `house scores failed`.

Names starting with `CPU_` are reserved. The Worker refuses them from
players, so only the job writes house rows and it never touches a real
player's row.

`worker/scripts/house-scores.mjs` was the one-off seed for the first two weeks
and all time. It writes nothing that already exists, so it is safe to rerun:

```bash
cd worker
node scripts/house-scores.mjs > house.sql
npx wrangler d1 execute pixel-arcade-leaderboard --remote --file=house.sql
```

To stop the weekly house runs, remove `triggers` from `wrangler.jsonc` and
redeploy the Worker. To remove every house player from every board:

```bash
npx wrangler d1 execute pixel-arcade-leaderboard --remote \
  --command "DELETE FROM bests WHERE username LIKE 'CPU\_%' ESCAPE '\'"
```

## Configuration

| Setting | Where | Notes |
|---|---|---|
| `ALLOWED_ORIGINS` | `worker/wrangler.jsonc` `vars` | The comma-separated origins allowed to read and submit. Locally it comes from `worker/.dev.vars`. |
| Submission rate limit | `worker/wrangler.jsonc` `ratelimits` | 10 per IP per minute, keyed on `CF-Connecting-IP`. |
| D1 binding | `worker/wrangler.jsonc` `d1_databases` | The binding is `DB`. |
| Custom domain | `worker/wrangler.jsonc` `routes` | There is no `*.workers.dev` URL and no preview URLs. |
| Pages domain | `web/CNAME` | Must match the repo's **Settings > Pages > Custom domain**. |

The Worker needs no secrets.

## DNS and hosting

Both names are on the `riteshrana.engineer` zone in Cloudflare.

- `pixel-arcade`: a `CNAME` to the GitHub Pages host, **DNS only** (grey
  cloud), so GitHub can issue the HTTPS certificate. **Enforce HTTPS** is on
  in the repo's Pages settings, and **Pages > Source** is **GitHub Actions**.
- `pixel-arcade-api`: the Worker's custom domain, which Wrangler manages from
  `routes`.

## Limits and costs

The free tiers cover this comfortably: GitHub Pages (public repo), Workers
(100k requests a day) and D1 (5 GB, 5M reads and 100k writes a day). Each
submitted run costs two D1 writes.
