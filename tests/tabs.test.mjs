// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTab, periodTabs, PERIODS } from '../web/tabs.mjs';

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

function fakeTab(period) {
  const listeners = {}, attrs = {};
  return {
    id: 'tab-' + period, dataset: { period }, tabIndex: 0, attrs,
    setAttribute: (k, v) => { attrs[k] = v; },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    focus() {},
    click: () => listeners.click(),
    key: key => listeners.keydown({ key, preventDefault() {}, stopPropagation() {} })
  };
}

test('the default tabs stay All time and This week', () => {
  assert.deepEqual(PERIODS, ['alltime', 'weekly']);
  const tabs = ['alltime', 'weekly', 'lastweek'].map(fakeTab);
  const seen = [];
  const control = periodTabs({ tabs, onChange: p => seen.push(p) });
  tabs[2].click();
  assert.equal(control.period, 'alltime');
  assert.deepEqual(seen, []);
});

test('a page can offer a Last week tab', () => {
  const periods = ['alltime', 'weekly', 'lastweek'];
  const tabs = periods.map(fakeTab);
  const seen = [];
  const control = periodTabs({ tabs, periods, initial: 'lastweek', onChange: p => seen.push(p) });
  assert.equal(control.period, 'lastweek');
  assert.equal(tabs[2].attrs['aria-selected'], 'true');
  tabs[2].key('ArrowLeft');            // Last week -> This week
  assert.equal(control.period, 'weekly');
  tabs[1].click();                     // already selected: no change event
  tabs[1].key('ArrowRight');           // This week -> Last week
  assert.equal(control.period, 'lastweek');
  assert.deepEqual(seen, ['weekly', 'lastweek']);
});
