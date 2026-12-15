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
