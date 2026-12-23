// Guarda o app no aparelho para abrir sem internet. Os dados ficam por conta do Firestore.
const CACHE = 'maanaim-v3';
const ARQUIVOS = ['./', 'config.js', 'nuvem.js', 'manifest.webmanifest', 'lib/firebase-app.js', 'lib/firebase-auth.js', 'lib/firebase-firestore.js',
  'fontes/roboto-400.woff2', 'fontes/roboto-500.woff2', 'fontes/roboto-700.woff2', 'fontes/satisfy.woff2', 'icones/ip-192.png', 'icones/logo.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('maanaim-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  // Biblioteca, letras e ícones: do aparelho. O resto: internet primeiro, aparelho se demorar ou falhar.
  const fixo = /\/(lib|fontes|icones)\//.test(u.pathname), chave = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), tem = await c.match(chave);
    if (fixo && tem) return tem;
    const rede = fetch(e.request, {cache: fixo ? 'default' : 'no-cache'}).then(r => { if (r.ok) c.put(chave, r.clone()); return r; });
    if (!tem) return rede;
    rede.catch(() => {});
    return Promise.race([rede.catch(() => tem), new Promise(r => setTimeout(() => r(tem), 3000))]);
  })());
});
