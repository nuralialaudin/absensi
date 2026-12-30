/**
 * Service worker PWA Absensi Edge.
 * - Menyimpan kerangka aplikasi (halaman, CSS, JS) agar cepat dibuka ulang.
 * - Permintaan API (metode selain GET atau path /api/) tidak pernah di-cache.
 * - Aset vendor/model Human di-cache saat pertama kali dimuat (runtime cache).
 */
const CACHE_NAME = 'absensi-shell-v30';

const SHELL_FILES = [
  './',
  './index.html',
  './login.html',
  './activate.html',
  './forgot-password.html',
  './reset-password.html',
  './attendance.html',
  './attendance-verify.html',
  './assets/attendance-app/attendance-app.css',
  './assets/attendance-app/attendance-app.js',
  './history.html',
  './profile.html',
  './face-enroll.html',
  './admin.html',
  './manifest.webmanifest',
  './assets/css/app.css',
  './assets/icons/icon.svg',
  './assets/js/common.js',
  './assets/js/login.js',
  './assets/js/activate.js',
  './assets/js/password.js',
  './assets/js/attendance.js',
  './assets/js/history.js',
  './assets/js/profile.js',
  './assets/js/admin.js',
  './assets/js/face-enroll.js',
  './assets/js/face-quality.js',
  './assets/js/human-engine.js',
  './assets/js/geo.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Jangan cache API (termasuk permintaan lintas origin seperti backend API)
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  // Navigasi halaman: ambil dari jaringan, jatuh ke cache bila offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html'))),
    );
    return;
  }

  // Aset statis: cache lebih dulu, lalu perbarui di latar belakang
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
