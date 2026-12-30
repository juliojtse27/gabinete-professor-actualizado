/* Gabinete do Professor Júlio — service worker
   Estratégia:
   - Casca da app (index, manifest, ícones) guardada na instalação → funciona offline.
   - Navegação: rede primeiro (o _headers usa no-cache, por isso as actualizações chegam logo), cache como recurso.
   - Bibliotecas externas (ex.: QRCode no cdnjs): guardadas na 1.ª utilização, servidas da cache depois.
   - APIs (Supabase, OpenAI, Anthropic, Workers, WhatsApp) e pedidos não-GET: nunca passam pela cache.
   Para forçar actualização em todos os telemóveis, altere VERSAO. */
const VERSAO = 'gpj-v125';
const CACHE_APP = VERSAO + '-app';
const CACHE_EXT = VERSAO + '-ext';
const CASCA = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];
const EXTERNOS_PERMITIDOS = ['cdnjs.cloudflare.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_APP)
      .then((c) => Promise.all(CASCA.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      
  ).then(() => self.skipWaiting());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gpj-') && k !== CACHE_APP && k !== CACHE_EXT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING' || (e.data && e.data.type === 'SKIP_WAITING')) self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Mesmo domínio
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      e.respondWith(
        fetch(req)
          .then((r) => {
            if (r && r.ok) { const cp = r.clone(); caches.open(CACHE_APP).then((c) => c.put('./index.html', cp)); }
            return r;
          })
          .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
      );
      return;
    }
    // Restantes ficheiros: rede primeiro, cache como recurso
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r && r.ok && r.type === 'basic') { const cp = r.clone(); caches.open(CACHE_APP).then((c) => c.put(req, cp)); }
          return r;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // Bibliotecas externas permitidas: cache primeiro, actualiza em segundo plano
  if (EXTERNOS_PERMITIDOS.includes(url.hostname)) {
    e.respondWith(
      caches.open(CACHE_EXT).then((c) =>
        c.match(req).then((hit) => {
          const rede = fetch(req).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => hit);
          return hit || rede;
        })
      )
    );
  }
  // Tudo o resto (APIs, etc.): comportamento normal do navegador
});
