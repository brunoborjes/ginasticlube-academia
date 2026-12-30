const CACHE_NAME = 'ginasticlube-pwa-v1';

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
  '/js/utils.js'
];

// Instala o Service Worker e guarda os arquivos básicos em cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// Remove caches antigos ao atualizar versão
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

// Estratégia Network First (sempre busca o mais novo na internet; ignora chamadas do Supabase)
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Não faz cache de POST/PUT/DELETE nem da API do Supabase
  if (req.method !== 'GET' || req.url.includes('supabase.co')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
