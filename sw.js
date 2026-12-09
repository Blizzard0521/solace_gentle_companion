// sw.js – the service worker: a small script the browser runs in the background,
// sitting between the page and the network. It lets the app open with no internet.
// STANDARD API: Service Worker + Cache Storage (together with the Web App Manifest).
// Strategy: CACHE-FIRST – answer from the cache if we have the file, else use the network.

// Change the version number whenever you change a file, so phones download the new copy.
const CACHE = 'gentle-companion-v1';

// The "app shell": every file the app needs to start. Relative paths, so this works
// both on localhost and under https://<username>.github.io/solace-gentle-companion/
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './js/main.js',
  './js/orb.js',
  './js/sound.js',
  './js/speech.js',
  './js/qa.js',
  './data/content.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// 1. Install: download the app shell into a versioned cache
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();                      // activate the new version straight away
});

// 2. Activate: delete caches from older versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),   // take control of open pages now
  );
});

// 3. Fetch: cache first, network as fallback
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true })   // "./?static" still finds "./"
      .then((cached) => cached || fetch(event.request)),
  );
});
