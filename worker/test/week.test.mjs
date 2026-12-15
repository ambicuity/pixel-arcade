// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOf } from '../src/week.js';

const at = iso => Date.parse(iso);

test('weeks start on Monday 00:00 UTC', () => {
  assert.deepEqual(weekOf(at('2026-12-15T10:00:00Z')), { start: '2026-12-14', resetsAt: '2026-12-21T00:00:00.000Z' });
  assert.equal(weekOf(at('2026-12-14T00:00:00Z')).start, '2026-12-14');
  assert.equal(weekOf(at('2026-12-20T23:59:59Z')).start, '2026-12-14');
  assert.equal(weekOf(at('2026-12-21T00:00:00Z')).start, '2026-12-21');
});

test('weeks cross month and year boundaries', () => {
  assert.equal(weekOf(at('2027-01-01T12:00:00Z')).start, '2026-12-28');
  assert.equal(weekOf(at('2027-01-03T23:00:00Z')).start, '2026-12-28');
  assert.equal(weekOf(at('2027-01-04T00:00:00Z')).start, '2027-01-04');
  assert.equal(weekOf(at('2026-03-01T08:00:00Z')).start, '2026-02-23');
});

test('previousWeekOf steps back one whole week, across years', async () => {
  const { previousWeekOf } = await import('../src/week.js');
  assert.deepEqual(previousWeekOf(at('2026-12-15T10:00:00Z')), { start: '2026-12-07', resetsAt: '2026-12-14T00:00:00.000Z' });
  assert.equal(previousWeekOf(at('2026-12-14T00:00:00Z')).start, '2026-12-07');
  assert.equal(previousWeekOf(at('2027-01-05T12:00:00Z')).start, '2026-12-28');
});
