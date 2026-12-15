const CACHE_NAME = 'arslanoglu-egitim-v5';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './css/worksheet.css',
  './js/store.js',
  './js/textbook-db.js',
  './js/ai-router.js',
  './js/cropper.js',
  './js/paginator.js',
  './js/qa-engine.js',
  './js/pdf-exporter.js',
  './js/docx-exporter.js',
  './js/app.js',
  './vendor/jszip.min.js',
  './vendor/jspdf.umd.min.js',
  './vendor/html2canvas.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './assets/logo-icon.png',
  './assets/logo-badge.png',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never intercept AI API calls
  if (url.hostname.includes('googleapis.com') || url.hostname.includes('workers.dev') || url.hostname.includes('pollinations.ai') || url.pathname.includes('/api/')) return;
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
