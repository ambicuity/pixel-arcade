// Made By Ritesh Rana, contact@riteshrana.engineer
// Offline support for Pixel Arcade.
// Code (HTML/JS/CSS/manifest) is network-first so deploys reach players
// immediately; media (sounds, images, font) is cache-first. The leaderboard
// API is cross-origin and never cached here.
// CI replaces __BUILD__ with the commit id, so every deploy ships a new worker
// (and a new cache) without a manual version bump. Locally it stays 'dev'.
const BUILD = '__BUILD__';
const CACHE = `pixel-arcade-${BUILD.startsWith('__') ? 'dev' : BUILD}`;
const SOUNDS = ['select','start','pause','resume','win','loss','turn','fruit','wall','paddle','brick',
  'miss','slide','merge','drop','perfect','flap','gate','flag','unflag','reveal','cascade','mine'];
const CORE = ['/index-pixel-block.html', '/block-scores.js', '/pixelblocks.min.js', '/arcade.css', '/arcade.js', '/nunito.css', '/minecraft.json', '/moonlake.png', '/Logo.png','/', '/index.html', '/leaderboard/', '/player/', '/boards.mjs', '/games.css', '/play.mjs', '/games.mjs', '/art.mjs', '/sound.mjs',
  '/leaderboard.mjs', '/username-filter.mjs', '/tabs.mjs', '/winners.mjs', '/profile.mjs', '/achievements.mjs', '/name-badges.mjs', '/manifest.webmanifest', '/favicon.ico', '/logo192.png', '/logo512.png', '/moonlake.jpg',
  '/upheavtt.ttf', '/sponsors.mjs', '/sponsors.css',
  '/partners/new-grad-jobs.png', '/partners/utilio.png', '/partners/expertedge.png', '/partners/tailr.png',
  '/partners/whatsmyip.png', ...SOUNDS.map(name => `/sfx/arcade/${name}.wav`)];
const CODE = /\.(?:html|mjs|js|css|webmanifest)$|\/$/;

// Cache each file on its own: while a deploy propagates, one file can briefly
// 404, and with addAll that would fail the whole install and leave players on
// the previous worker. Anything missed is fetched on demand later.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const results = await Promise.allSettled(CORE.map(url => cache.add(new Request(url, { cache: 'reload' }))));
    const failed = CORE.filter((_, i) => results[i].status === 'rejected');
    if (failed.length) console.warn('[sw] could not precache', failed);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // Bypass the HTTP cache so a deploy never mixes old and new modules.
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    console.warn('[sw] network failed, using cache for', request.url, error);
    const cached = await cache.match(request, { ignoreSearch: true })
      || (request.mode === 'navigate' ? await cache.match('/') : undefined);
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isCode = request.mode === 'navigate' || CODE.test(url.pathname);
  event.respondWith(isCode ? networkFirst(request) : cacheFirst(request));
});
