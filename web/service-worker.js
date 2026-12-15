// Offline support for Pixel Arcade.
// Code (HTML/JS/CSS/manifest) is network-first so deploys reach players
// immediately; media (sounds, images, font) is cache-first. The leaderboard
// API is cross-origin and never cached here.
const CACHE = 'pixel-arcade-v3';
const SOUNDS = ['select','start','pause','resume','win','loss','turn','fruit','wall','paddle','brick',
  'miss','slide','merge','drop','perfect','flap','gate','flag','unflag','reveal','cascade','mine'];
const CORE = ['/', '/index.html', '/leaderboard/', '/boards.mjs', '/games.css', '/play.mjs', '/games.mjs', '/art.mjs', '/sound.mjs',
  '/leaderboard.mjs', '/username-filter.mjs', '/manifest.webmanifest', '/favicon.ico', '/logo512.png', '/moonlake.jpg',
  '/upheavtt.ttf', ...SOUNDS.map(name => `/sfx/arcade/${name}.wav`)];
const CODE = /\.(?:html|mjs|js|css|webmanifest)$|\/$/;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE.map(url => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
