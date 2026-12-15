// Made By Ritesh Rana, contact@riteshrana.engineer
// Weekly boards run Monday 00:00 UTC to the next Monday 00:00 UTC, so every
// player sees the same reset moment regardless of time zone.
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {number} now epoch milliseconds
 * @returns {{start: string, resetsAt: string}} week start date (YYYY-MM-DD) and reset time (ISO)
 */
export function weekOf(now) {
  const date = new Date(now);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday);
  return {
    start: new Date(start).toISOString().slice(0, 10),
    resetsAt: new Date(start + 7 * DAY_MS).toISOString()
  };
}

/** The week before the one containing `now`. */
export function previousWeekOf(now) {
  return weekOf(Date.parse(`${weekOf(now).start}T00:00:00Z`) - 1);
}
