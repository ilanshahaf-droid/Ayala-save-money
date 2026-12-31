// שומר את מעטפת האפליקציה כדי שתיפתח מהר; הנתונים תמיד מגיעים מהרשת
const C = 'pm-shell-v8';
const SHELL = ['./', 'index.html', 'config.js', 'manifest.json', 'icon.svg', 'index.inline1.js', 'index.inline2.js', 'vendor/supabase.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // cache:'no-cache' — always checks with the server, so a new version shows up right away (not after ~10 minutes)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
