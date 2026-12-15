// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTab, PERIODS } from '../web/tabs.mjs';

test('arrow keys move between tabs and wrap around', () => {
  assert.equal(nextTab('alltime', 'ArrowRight', PERIODS), 'weekly');
  assert.equal(nextTab('weekly', 'ArrowRight', PERIODS), 'alltime');
  assert.equal(nextTab('alltime', 'ArrowLeft', PERIODS), 'weekly');
});

test('Home and End jump to the first and last tab', () => {
  assert.equal(nextTab('weekly', 'Home', PERIODS), 'alltime');
  assert.equal(nextTab('alltime', 'End', PERIODS), 'weekly');
});

test('other keys do not change the tab', () => {
  assert.equal(nextTab('alltime', 'Enter', PERIODS), null);
  assert.equal(nextTab('alltime', 'ArrowUp', PERIODS), null);
});
