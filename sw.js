/* Rumo aos 90 — service worker: deixa o app funcionando offline.
   Os seus dados NÃO ficam aqui: ficam no armazenamento do navegador (IndexedDB + localStorage).
   Atualizar este arquivo nunca apaga dados; só troca os arquivos do app guardados para uso offline. */
const VERSION = '2.0.0';
const CACHE = 'rumo90-' + VERSION + '-a1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' ignora o cache HTTP do navegador: garante os arquivos novos de verdade
    await Promise.all(ASSETS.map(async (u) => {
      try { const res = await fetch(new Request(u, { cache: 'reload' })); if (res.ok) await cache.put(u, res); } catch (e) {}
    }));
    // a página do app é indispensável offline: se falhar, a instalação falha e a versão anterior continua
    if (!(await cache.match('./index.html'))) throw new Error('index.html não baixou');
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('rumo90-') && k !== CACHE).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.disable(); } catch (e) {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // rede primeiro (até 4 s): assim você sempre recebe a versão mais nova; sem internet, usa a guardada
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(url.href, { cache: 'no-store', credentials: 'same-origin' }), timeout(4000)]);
        if (res && res.ok && res.type === 'basic' && (res.headers.get('content-type') || '').indexOf('text/html') >= 0) { event.waitUntil(cache.put('./index.html', res.clone())); return res; }
        const hit0 = await cache.match('./index.html');
        if (hit0) return hit0;
        if (res) return res;
      } catch (e) {}
      const hit = await cache.match('./index.html');
      if (hit) return hit;
      try { return await fetch(req); } catch (e) { return new Response('Sem conexão e sem cópia offline ainda.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }
  // demais arquivos (ícones, manifesto): responde do cache e atualiza em segundo plano
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { event.waitUntil(net); return hit; }
    const res = await net;
    return res || new Response('', { status: 504 });
  })());
});
