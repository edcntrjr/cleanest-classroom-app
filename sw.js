// Only the public offline notice is stored; never cache the app shell,
// Firebase requests, scores, profiles, authentication or other school sites.
const PREFIX = 'lrnhs-cleanest-classroom-offline-';
const CACHE = PREFIX + 'v3.2.0';
const OFFLINE = new URL('./offline.html', self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.add(new Request(OFFLINE, {cache: 'reload'}))
  ));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Never substitute a cached app or intercept other applications/assets.
  if (![scope.pathname, scope.pathname + 'index.html', scope.pathname + 'offline.html'].includes(url.pathname)) return;
  event.respondWith(fetch(request, {cache: 'no-store'}).catch(async () =>
    (await caches.open(CACHE)).match(OFFLINE).then(response =>
      response || new Response('Offline. Reconnect and reopen Cleanest Classroom.', {
        status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}
      })
    )
  ));
});
