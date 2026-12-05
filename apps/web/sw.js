// Service worker do app. O build (vite.config.ts) troca as duas constantes abaixo a cada deploy:
// assim o arquivo muda, o navegador percebe a versão nova e o cache antigo é descartado inteiro.
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = `app-${VERSION}`;

// index.html e os assets da mesma versão entram juntos (ou nada entra): o fallback offline nunca mistura versões.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  // claim: já controla a aba da primeira visita, para que ela também receba o aviso do próximo deploy.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Só ativa a versão nova quando o usuário pede (aviso no app): recarregar sozinho perderia formulários abertos.
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // A API (dados, login, comprovantes) nunca passa pelo cache: dado financeiro velho ou de outro usuário é pior que erro.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Páginas: sempre a rede primeiro, para que um deploy novo chegue no próximo carregamento; cache só se estiver offline.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html", { cacheName: CACHE })));
    return;
  }

  // Assets com hash no nome nunca mudam: cache primeiro. Os de outra versão caem na rede normalmente.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(caches.match(request, { cacheName: CACHE }).then((hit) => hit ?? fetch(request)));
  }
});
