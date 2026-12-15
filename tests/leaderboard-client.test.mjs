// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE, fetchTop, submitScore, formatDuration, NAME_PATTERN } from '../web/leaderboard.mjs';

function mockFetch(t, impl) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return impl(url, options);
  });
  return calls;
}
const reply = (status, body) => new Response(JSON.stringify(body), { status });

test('uses the production API outside localhost', () => {
  assert.equal(API_BASE, 'https://pixel-arcade-api.riteshrana.engineer');
});

test('fetchTop requests the game board and returns data', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: { game: 'snake', entries: [] }, error: null }));
  const data = await fetchTop('snake');
  assert.deepEqual(data, { game: 'snake', entries: [] });
  assert.equal(calls[0].url, `${API_BASE}/v1/leaderboard/snake?limit=10`);
});

test('submitScore posts JSON with a rounded duration', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: { rank: 3 }, error: null }));
  const data = await submitScore({ game: 'mines', username: 'ace', score: 71, durationMs: 41234.7 });
  assert.equal(data.rank, 3);
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].options.body), { game: 'mines', username: 'ace', score: 71, durationMs: 41235 });
});

test('surfaces server error messages', async t => {
  mockFetch(t, () => reply(429, { success: false, data: null, error: 'Too many submissions. Try again in a minute.' }));
  await assert.rejects(fetchTop('snake'), /Too many submissions/);
});

test('handles non-JSON errors and network failures', async t => {
  mockFetch(t, () => new Response('<html>bad gateway</html>', { status: 502 }));
  await assert.rejects(fetchTop('snake'), /Leaderboard error \(502\)/);
  t.mock.restoreAll();
  mockFetch(t, () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchTop('snake'), /offline/);
});

test('formats durations and validates names like the server', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65400), '1:05');
  assert.equal(formatDuration(-10), '0:00');
  assert.ok(NAME_PATTERN.test('pixel_ace-1'));
  assert.ok(!NAME_PATTERN.test('no'));
  assert.ok(!NAME_PATTERN.test('bad name'));
});

test('fetchAll requests every board in one call', async t => {
  const games = [{ game: 'snake', entries: [] }];
  const calls = mockFetch(t, () => reply(200, { success: true, data: { games }, error: null }));
  const { fetchAll } = await import('../web/leaderboard.mjs');
  assert.deepEqual(await fetchAll(), { games });
  assert.equal(calls[0].url, `${API_BASE}/v1/leaderboards?limit=10`);
});

test('formatScore shows Mines with its clear time', async () => {
  const { formatScore } = await import('../web/leaderboard.mjs');
  assert.equal(formatScore('snake', { score: 42, durationMs: 1000 }), '42');
  assert.equal(formatScore('mines', { score: 71, durationMs: 83000 }), '71 · 1:23');
});

test('fetchAll and fetchTop pass the weekly period', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: {}, error: null }));
  const { fetchAll: all, fetchTop: top } = await import('../web/leaderboard.mjs');
  await all(10, 'weekly');
  await top('mines', 10, 'weekly');
  assert.equal(calls[0].url, `${API_BASE}/v1/leaderboards?limit=10&period=weekly`);
  assert.equal(calls[1].url, `${API_BASE}/v1/leaderboard/mines?limit=10&period=weekly`);
});

test('formatResetsIn counts down to the weekly reset', async () => {
  const { formatResetsIn } = await import('../web/leaderboard.mjs');
  const reset = '2026-12-21T00:00:00.000Z';
  const now = iso => Date.parse(iso);
  assert.equal(formatResetsIn(reset, now('2026-12-15T10:00:00Z')), 'Resets in 5d 14h');
  assert.equal(formatResetsIn(reset, now('2026-12-20T21:30:00Z')), 'Resets in 2h 30m');
  assert.equal(formatResetsIn(reset, now('2026-12-20T23:59:30Z')), 'Resets in 1m');
  assert.equal(formatResetsIn(reset, now('2026-12-21T00:00:01Z')), 'Resetting now');
});

test('describeSaved reports all-time and weekly standing', async () => {
  const { describeSaved } = await import('../web/leaderboard.mjs');
  const weekly = (rank, isPersonalBest) => ({ rank, isPersonalBest, best: { score: 9, durationMs: 1 } });
  assert.equal(describeSaved({ rank: 4, isPersonalBest: true, best: { score: 9 }, weekly: weekly(1, true) }),
    'Saved! #4 all-time · #1 this week.');
  assert.equal(describeSaved({ rank: 4, isPersonalBest: false, best: { score: 30 }, weekly: weekly(2, true) }),
    'Best this week! #2 this week · all-time best 30 stays at #4.');
  assert.equal(describeSaved({ rank: 4, isPersonalBest: false, best: { score: 30 }, weekly: weekly(3, false) }),
    'Your best of 30 stays at #4 (#3 this week).');
  assert.equal(describeSaved({ rank: 2, isPersonalBest: true, best: { score: 9 } }), 'Saved! #2 all-time.');
});

test('fetchAll passes the lastweek period', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: {}, error: null }));
  const { fetchAll: all } = await import('../web/leaderboard.mjs');
  await all(1, 'lastweek');
  assert.equal(calls[0].url, `${API_BASE}/v1/leaderboards?limit=1&period=lastweek`);
});

test('formatWeekRange names the Monday-Sunday span', async () => {
  const { formatWeekRange } = await import('../web/leaderboard.mjs');
  assert.equal(formatWeekRange('2026-12-07', 'en-US'), 'Dec 7 – 13');
  assert.equal(formatWeekRange('2026-11-30', 'en-US'), 'Nov 30 – Dec 6');
  assert.equal(formatWeekRange('2026-12-28', 'en-US'), 'Dec 28 – Jan 3');
});

test('fetchPlayer encodes the name and profileHref builds the page link', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: { username: 'a_b' }, error: null }));
  const { fetchPlayer, profileHref } = await import('../web/leaderboard.mjs');
  assert.deepEqual(await fetchPlayer('a_b'), { username: 'a_b' });
  assert.equal(calls[0].url, `${API_BASE}/v1/players/a_b`);
  assert.equal(profileHref('Ace-1'), '/player/#Ace-1');
});

test('fetchBadges sends each distinct name once', async t => {
  const calls = mockFetch(t, () => reply(200, { success: true, data: { players: [] }, error: null }));
  const { fetchBadges } = await import('../web/leaderboard.mjs');
  assert.deepEqual(await fetchBadges(['amy', 'Bob', 'AMY']), { players: [] });
  assert.equal(calls[0].url, `${API_BASE}/v1/badges?names=amy,Bob`);
});
