// Made By Ritesh Rana, contact@riteshrana.engineer
// One-off seed of house scores for the weeks around now (all time, this week,
// last week). After that, the Worker's daily job (src/house.js) fills each new
// week by itself. See docs/OPERATIONS.md.
//
//   node scripts/house-scores.mjs > house.sql
//   npx wrangler d1 execute pixel-arcade-leaderboard --remote --file=house.sql
//
// Remove every house player with:
//   DELETE FROM bests WHERE username LIKE 'CPU\_%' ESCAPE '\';
import { pathToFileURL } from 'node:url';
import { houseSql } from '../src/house.js';

export { HOUSE_PREFIX, houseRows, houseSql, houseWeekRows } from '../src/house.js';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.stdout.write(houseSql(Date.now()));
}
