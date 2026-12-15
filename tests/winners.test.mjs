// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickWinners } from '../web/winners.mjs';

const week = { start: '2026-12-07', resetsAt: '2026-12-14T00:00:00.000Z' };
const entry = (username, score) => ({ rank: 1, username, score, durationMs: 1000, createdAt: 1 });

test('keeps catalog order and marks games without a winner', () => {
  const data = { week, games: [
    { game: 'mines', entries: [entry('sweeper', 71)] },
    { game: 'snake', entries: [entry('viper', 64)] },
    { game: 'wings', entries: [] }
  ] };
  const result = pickWinners(data, ['snake', 'wings', 'mines']);
  assert.deepEqual(result.week, week);
  assert.deepEqual(result.all.map(w => [w.game, w.entry?.username ?? null]), [['snake', 'viper'], ['wings', null], ['mines', 'sweeper']]);
  assert.deepEqual(result.winners.map(w => w.game), ['snake', 'mines']);
});

test('ignores games the page does not know and only uses each #1', () => {
  const data = { week, games: [
    { game: 'snake', entries: [entry('first', 9), entry('second', 5)] },
    { game: 'retired_game', entries: [entry('ghost', 1)] }
  ] };
  const result = pickWinners(data, ['snake']);
  assert.deepEqual(result.winners.map(w => w.entry.username), ['first']);
  assert.equal(result.all.length, 1);
});

test('no winners at all gives an empty list', () => {
  const result = pickWinners({ week, games: [{ game: 'snake', entries: [] }] }, ['snake']);
  assert.equal(result.winners.length, 0);
});
