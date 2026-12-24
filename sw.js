// ارفع رقم النسخة مع كل تعديل على الملفات، وإلا بقي الهاتف على النسخة السابقة.
const VERSION = 'wallety-1';
const FILES = ['./', 'app.css', 'js/app.js', 'js/ui.js', 'js/calc.js', 'js/db.js', 'manifest.webmanifest',
  'fonts/alexandria-arabic-wght-normal.woff2', 'fonts/alexandria-latin-wght-normal.woff2',
  'icons/192.png', 'icons/512.png', 'icons/maskable.png', 'icons/apple.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wallety-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const home = e.request.mode === 'navigate' && new URL(e.request.url).pathname === new URL('./', location).pathname;
  e.respondWith(caches.open(VERSION).then(c => c.match(home ? './' : e.request)).then(r => r || fetch(e.request)));
});
