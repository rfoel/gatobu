// Service worker do Gatobu: deixa o jogo instalável e abrindo sem internet (não há servidor). Registrado em src/main.ts, só no build de produção.
//   página        rede primeiro (para pegar versão nova logo); cópia guardada se cair ou passar de 3 s, como o resto
//   /assets/*     guardado para sempre (o nome muda a cada build)
//   fontes        guardadas na primeira vez
//   Pegada        nunca passa por aqui
// O jogo mora numa pasta (play.rfoel.dev/gatobu/): os endereços saem de BASE, a pasta deste arquivo.
// A página manda, assim que o worker fica pronto, a lista do que já baixou (src/main.ts): assim o jogo abre sem
// internet depois de uma única abertura com rede, mesmo tendo baixado tudo antes de o worker existir.
const CACHE = 'gatobu-v1';
const BASE = new URL('./', self.location.href).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE, `${BASE}favicon.svg`, `${BASE}site.webmanifest`])));
  self.skipWaiting();
});

// só os caches do Gatobu: os outros jogos do play.rfoel.dev dividem a mesma origem
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('gatobu-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// ignoreVary: o pedido guardado pela lista da página não tem os mesmos cabeçalhos do pedido do <script>/<link>, e
// com Vary (o preview do Vite manda Vary: Origin) a busca não acharia; o nome do asset já muda a cada build
async function cacheFirst(req) {
  const hit = await caches.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

async function networkFirst(req, fallback, wait = 3000) {
  const key = fallback ?? req;
  const net = fetch(req).then(async (res) => {
    if (res.ok) (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  const saved = () => caches.match(key);
  try {
    // sinal fraco: passado o prazo, abre com a cópia guardada (se houver) e a rede segue atualizando o cache
    const late = new Promise((ok) => setTimeout(ok, wait)).then(saved);
    return await Promise.race([net, late.then((hit) => hit ?? net)]);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

// guarda o que a página já tinha baixado antes do worker assumir (só assets e fontes, o resto já tem regra)
const guardavel = (u) => {
  try {
    const url = new URL(u);
    return FONTS.includes(url.hostname) || (url.origin === location.origin && url.pathname.startsWith(`${BASE}assets/`));
  } catch {
    return false;
  }
};

self.addEventListener('message', (e) => {
  const urls = e.data?.guardar;
  if (!Array.isArray(urls)) return;
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        [...new Set(urls)].filter(guardavel).map(async (u) => {
          if (await c.match(u, { ignoreVary: true })) return;
          // o CSS das fontes vem de <link> sem crossorigin (no-cors); os arquivos das fontes, o navegador pede com cors
          const host = new URL(u).hostname;
          const mode = host === 'fonts.googleapis.com' ? 'no-cors' : host === 'fonts.gstatic.com' ? 'cors' : 'same-origin';
          const res = await fetch(u, { mode }).catch(() => null);
          if (res && (res.ok || res.type === 'opaque')) await c.put(u, res);
        }),
      ),
    ),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, BASE));
  if (FONTS.includes(url.hostname)) return e.respondWith(cacheFirst(req));
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith(`${BASE}assets/`)) return e.respondWith(cacheFirst(req));
  e.respondWith(networkFirst(req));
});
