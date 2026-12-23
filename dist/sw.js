// Офлайн режим: желі бар кезде әрқашан жаңа нұсқа алынады, жоқ кезде соңғы сақталғаны көрсетіледі.
'use strict';
const CACHE = 'spectra-lab-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim())
));

// бет алғашқы ашылғанда service worker әлі басқармайды: сол кезде жүктелген файлдарды беттің өзі жібереді
self.addEventListener('message', event => {
  const urls = event.data && event.data.cache;
  if (!Array.isArray(urls)) return;
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(urls.map(url => cache.add(url).catch(() => {})))));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
      }
      return response;
    }).catch(async () => {
      const hit = await caches.match(request, { ignoreSearch: true });
      if (hit) return hit;
      if (request.mode === 'navigate') {
        const page = await caches.match('./') || await caches.match('spectra_lab.html');
        if (page) return page;
      }
      return Response.error();
    })
  );
});
