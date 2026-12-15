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

export function fetchTop(game, limit = 10) {
  return request(`/v1/leaderboard/${encodeURIComponent(game)}?limit=${limit}`);
}

export function fetchAll(limit = 10) {
  return request(`/v1/leaderboards?limit=${limit}`);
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
