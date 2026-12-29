const CACHE_NAME = 'med-review-v22';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=19',
  './xi-mengti.css?v=17',
  './data.js?v=21',
  './xi-mengti-data.js?v=13',
  './xi-mengti.js?v=13',
  './xi144-tips.js?v=16',
  './pharma-sprint.js?v=20',
  './app.js?v=22',
  './manifest.json',
];

// Only reuse unchanged, verified v21 banks. Local Windows builds use CRLF.
const previousBanks = {
  './data.js?v=21': '8plJfci0hl0uiNPYrjgWwdezJUtccUmcEgkl1w/RNFc=',
  './xi-mengti-data.js?v=13': 'ssS1C4BmTYcoKA0RVi5P4WwkJe4HMSt2kvotPDVvVCA=',
};
async function reuseBank(path, cache) {
  if (!previousBanks[path] || !self.crypto?.subtle) return false;
  const response = await caches.match(path, { cacheName: 'med-review-v21' });
  if (!response?.ok || response.redirected) return false;
  const text = (await response.clone().text()).replaceAll('\r\n', '\n');
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (btoa(String.fromCharCode(...new Uint8Array(hash))) !== previousBanks[path]) return false;
  await cache.put(path, response);
  return true;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(ASSETS.filter(path => path !== './index.html').map(async path => {
      if (await reuseBank(path, cache).catch(() => false)) return;
      const response = await fetch(path, { cache: 'no-cache' });
      const type = response.headers.get('content-type') || '';
      if (!response.ok || response.redirected ||
          (path.includes('.js?') && !type.includes('javascript')) ||
          (path.includes('.css?') && !type.includes('text/css')) ||
          (path === './' && !(await response.clone().text()).includes('id="mainContent"'))) {
        throw new Error('Invalid offline asset: ' + path);
      }
      await cache.put(path, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('med-review-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only serve this release's own static assets. Never intercept sync requests.
const root = self.registration.scope;
const assets = new Set(ASSETS.map(path => new URL(path, root).href));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const home = request.mode === 'navigate' &&
    [root, root + 'index.html'].includes(url.origin + url.pathname);
  if (!home && !assets.has(url.href)) return;
  event.respondWith((async () => {
    const cached = await caches.open(CACHE_NAME)
      .then(cache => cache.match(home ? root : request)).catch(() => null);
    if (!cached) return fetch(request);
    if (!home) return cached;
    // Keep a known good shell when the network stalls or returns an error page.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(request, { cache: 'no-cache', signal: controller.signal });
      if (!response.ok || response.redirected) return cached;
      const html = await response.clone().text();
      return html.includes('id="mainContent"') && html.includes('</html>') ? response : cached;
    } catch {
      return cached;
    } finally {
      clearTimeout(timer);
    }
  })());
});
