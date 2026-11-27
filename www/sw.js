// Service worker do Album Dex: faz o app abrir e funcionar sem internet.
const SHELL_C = 'album-dex-shell-v4';
const DATA_C = 'album-dex-data-v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest', 'fonts/fredoka-500.woff2', 'fonts/fredoka-700.woff2', 'fonts/bangers.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
const VENDOR = ['vendor/tesseract.min.js', 'vendor/worker.min.js', 'vendor/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract-core-lstm.wasm.js', 'vendor/lang/eng.traineddata.gz'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL_C);
    await c.addAll(SHELL);
    try { await c.addAll(VENDOR); } catch (_) { /* o OCR é guardado depois, no primeiro uso */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL_C && k !== DATA_C) await caches.delete(k);
    await self.clients.claim();
  })());
});

// arquivos do app: mostra o guardado na hora e atualiza em segundo plano
async function swr(req) {
  const c = await caches.open(SHELL_C);
  const hit = await c.match(req, { ignoreSearch: true });
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  return (await net) || (req.mode === 'navigate' ? await c.match('index.html') : null) || Response.error();
}
// arquivos pesados que não mudam (OCR)
async function cacheFirst(req) {
  const c = await caches.open(SHELL_C);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; } catch (_) { return Response.error(); }
}
// dados da API: tenta a internet; se falhar ou estiver offline, usa o que foi guardado
async function networkFirst(req, ms) {
  const c = await caches.open(DATA_C);
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(req, { signal: ctl.signal }); clearTimeout(t);
    if (r.ok) { c.put(req.url, r.clone()); return r; }
    return (await c.match(req.url)) || r;
  } catch (_) { return (await c.match(req.url)) || Response.error(); }
}
// imagens e sprites: guardadas para sempre depois da 1ª vez
async function imgFirst(req) {
  const c = await caches.open(DATA_C);
  const hit = await c.match(req.url);
  if (hit) return hit;
  try { const r = await fetch(req.url, { mode: 'cors' }); if (r.ok) c.put(req.url, r.clone()); return r; } catch (_) { return Response.error(); }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin) return e.respondWith(u.pathname.includes('/vendor/') ? cacheFirst(req) : swr(req));
  if (u.hostname === 'api.pokemontcg.io') return e.respondWith(networkFirst(req, 12000));
  if (u.hostname === 'images.pokemontcg.io' || u.hostname === 'cdn.jsdelivr.net') return e.respondWith(imgFirst(req));
});
