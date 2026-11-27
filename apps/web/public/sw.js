const CACHE = 'chess-coach-offline-v2';
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([
          '/',
          '/analysis',
          '/play',
          '/engine/stockfish-19-lite-single.js',
          '/engine/stockfish-19-lite-single.wasm',
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith('chess-coach-offline-') && key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.searchParams.has('_rsc')
  )
    return;
  const navigation = request.mode === 'navigate';
  const asset =
    url.pathname.startsWith('/_next/static/') ||
    /^\/engine\/stockfish-19-lite-single\.(js|wasm)$/.test(url.pathname);
  if (!navigation && !asset) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(navigation ? url.pathname : request);
      if (asset && cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(
            navigation ? url.pathname : request,
            response.clone(),
          );
          const keys = await cache.keys();
          for (const key of keys.slice(0, Math.max(0, keys.length - 120)))
            await cache.delete(key);
        }
        return response;
      } catch {
        return (
          cached ||
          new Response('Offline. Reconnect once to load this page.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          })
        );
      }
    })(),
  );
});
