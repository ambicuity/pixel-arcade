// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SPONSORS, SPONSOR_CONTACT } from '../web/sponsors.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const PAGES = ['web/index.html', 'web/leaderboard/index.html', 'web/player/index.html', 'web/index-pixel-block.html'];

test('lists the whatsmyip sponsors and whatsmyip itself', () => {
  assert.deepEqual(SPONSORS.map(s => s.name),
    ['New Grad Jobs', 'Utilio', 'ExpertEdge', 'Tailr', 'whatsmyip']);
  assert.equal(SPONSOR_CONTACT, 'mailto:contact@riteshrana.engineer');
});

test('every sponsor has a tagline, an https link and a logo that ships', () => {
  for (const sponsor of SPONSORS) {
    assert.ok(sponsor.tagline.length > 10, sponsor.name);
    assert.equal(new URL(sponsor.url).protocol, 'https:', sponsor.name);
    assert.match(sponsor.logo, /^\/partners\/[a-z-]+\.png$/);
    assert.ok(existsSync(new URL('web' + sponsor.logo, root)), sponsor.logo);
  }
});

test('the list cannot be changed at run time', () => {
  assert.ok(Object.isFrozen(SPONSORS));
  assert.ok(SPONSORS.every(Object.isFrozen));
});

test('every page has the sponsor strip, its script and its styles', () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /id="sponsors"/, page);
    assert.match(html, /<script type="module" src="\/sponsors\.mjs"><\/script>/, page);
    assert.match(html, /<link rel="stylesheet" href="\/sponsors\.css">/, page);
  }
});

test('the offline cache holds the sponsor files', () => {
  const sw = read('web/service-worker.js');
  for (const path of ['/sponsors.mjs', '/sponsors.css', ...SPONSORS.map(s => s.logo)]) {
    assert.ok(sw.includes(`'${path}'`), path);
  }
});

test('the README lists every sponsor with its link', () => {
  const readme = read('README.md');
  for (const { name, url } of SPONSORS) {
    assert.ok(readme.includes(name), name);
    assert.ok(readme.includes(url), url);
  }
});
