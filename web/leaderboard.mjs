// Made By Ritesh Rana, contact@riteshrana.engineer
// Client for the leaderboard Worker. All errors become user-readable messages.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
export const API_BASE = LOCAL_HOSTS.has(globalThis.location?.hostname)
  ? 'http://127.0.0.1:8787'
  : 'https://pixel-arcade-api.riteshrana.engineer';

export const NAME_PATTERN = /^[A-Za-z0-9_-]{3,20}$/;
const TIMEOUT_MS = 8000;

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(API_BASE + path, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Error('Leaderboard is offline. Check your connection.');
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok || !body?.success) {
    throw new Error(body?.error || `Leaderboard error (${response.status}).`);
  }
  return body.data;
}

// period: 'alltime' (default), 'weekly' or 'lastweek'.
const periodParam = period => (period && period !== 'alltime' ? `&period=${encodeURIComponent(period)}` : '');

export function fetchTop(game, limit = 10, period = 'alltime') {
  return request(`/v1/leaderboard/${encodeURIComponent(game)}?limit=${limit}${periodParam(period)}`);
}

export function fetchAll(limit = 10, period = 'alltime') {
  return request(`/v1/leaderboards?limit=${limit}${periodParam(period)}`);
}

export function submitScore({ game, username, score, durationMs }) {
  return request('/v1/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game, username, score, durationMs: Math.round(durationMs) })
  });
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

// Mines ranks ties by clear time, so its board shows the time too.
export function formatScore(game, { score, durationMs }) {
  return game === 'mines' ? `${score} · ${formatDuration(durationMs)}` : String(score);
}

// "Resets in 5d 14h" / "Resets in 2h 30m" / "Resets in 1m".
export function formatResetsIn(resetsAt, now = Date.now()) {
  const minutes = Math.ceil((Date.parse(resetsAt) - now) / 60000);
  if (!(minutes > 0)) return 'Resetting now';
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
  if (days) return `Resets in ${days}d ${hours}h`;
  if (hours) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${mins}m`;
}

// The message shown after posting a run, from the API's submit response.
export function describeSaved({ rank, isPersonalBest, best, weekly }) {
  if (isPersonalBest) return weekly ? `Saved! #${rank} all-time · #${weekly.rank} this week.` : `Saved! #${rank} all-time.`;
  if (weekly?.isPersonalBest) return `Best this week! #${weekly.rank} this week · all-time best ${best.score} stays at #${rank}.`;
  return `Your best of ${best.score} stays at #${rank}` + (weekly ? ` (#${weekly.rank} this week).` : '.');
}

// "Dec 7 – 13" or "Nov 30 – Dec 6" for the week starting on `start` (YYYY-MM-DD, UTC).
export function formatWeekRange(start, locale) {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(first.getTime() + 6 * 24 * 60 * 60 * 1000);
  const day = { day: 'numeric', timeZone: 'UTC' };
  const monthDay = { month: 'short', ...day };
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  return `${first.toLocaleDateString(locale, monthDay)} – ${last.toLocaleDateString(locale, sameMonth ? day : monthDay)}`;
}

// A player's bests and ranks in every game: {username, week, games:[{game, allTime, weekly}]}.
export async function fetchPlayer(name) {
  return request(`/v1/players/${encodeURIComponent(name)}`);
}

// Link to a player's profile page.
export function profileHref(name) {
  return `/player/#${encodeURIComponent(name)}`;
}

// Earned achievement ids for many players: {players:[{username, badges}]}.
export async function fetchBadges(names) {
  const seen = new Set();
  const unique = names.filter(n => !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
  return request(`/v1/badges?names=${unique.map(encodeURIComponent).join(',')}`);
}
