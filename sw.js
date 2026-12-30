const CACHE_NAME = 'ginasticlube-pwa-v2';

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/css/responsive.css',
  '/manifest.json',
  '/js/app.js',
  '/js/auth.js',
  '/js/supabase.js',
  '/js/financeiro.js',
  '/js/utils.js',
  '/assets/logo.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ignora requisições que não sejam GET e chamadas ao Supabase
  if (req.method !== 'GET' || req.url.includes('supabase.co')) {
    return;
  }

  // Stale-While-Revalidate: responde instantâneo do cache e atualiza em segundo plano
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
