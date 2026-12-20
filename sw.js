// Service Worker for Offline Android Phone & Tablet PWA Play
const CACHE_NAME = 'wizard-duel-v10';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/cards.js',
  './js/sound.js',
  './js/engine.js',
  './js/ai.js',
  './js/net.js',
  './js/ui.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/bg_hogwarts.jpg',
  './assets/bg_beauxbatons.jpg',
  './assets/cardback_hogwarts.jpg',
  './assets/cardback_beauxbatons.jpg',
  './assets/cardbg_hogwarts.jpg',
  './assets/cardbg_beauxbatons.jpg',
  './assets/hq_hogwarts.jpg',
  './assets/hq_beauxbatons.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(resp => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return resp;
      }).catch(() => cached);
    })
  );
});
