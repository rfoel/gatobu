// Service worker do Gatobu: deixa o jogo instalável e abrindo sem internet (o jogo não precisa do servidor;
// sem rede, só somem conta e ranking). Registrado em src/main.ts, só no build de produção.
//   página        rede primeiro, cópia guardada se cair (para pegar versão nova logo)
//   /assets/*     guardado para sempre (o nome muda a cada build)
//   fontes        guardadas na primeira vez
//   API, Pegada   nunca passam por aqui
const CACHE = 'gatobu-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/favicon.svg', '/site.webmanifest'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function networkFirst(req, fallback) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(CACHE)).put(fallback ?? req, res.clone());
    return res;
  } catch {
    return (await caches.match(fallback ?? req)) ?? Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, '/'));
  if (FONTS.includes(url.hostname)) return e.respondWith(cacheFirst(req));
  if (url.origin !== location.origin || url.pathname.startsWith('/v1')) return;
  if (url.pathname.startsWith('/assets/')) return e.respondWith(cacheFirst(req));
  e.respondWith(networkFirst(req));
});
