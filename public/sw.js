const CACHE_PREFIX = "atheer-quran-";
const CACHE_NAME = `${CACHE_PREFIX}v16`;
const SCOPE_URL = new URL(self.registration.scope);
const INDEX_URL = new URL("index.html", SCOPE_URL).href;

function getAppShellUrls(html) {
  const urls = new Set([SCOPE_URL.href, INDEX_URL]);
  const tagPattern = /<(?:script\b[^>]*\bsrc\s*=\s*["']([^"'#]+)["']|link\b[^>]*\brel\s*=\s*["'](?:stylesheet|icon|shortcut icon|apple-touch-icon|preload|manifest)["'][^>]*\bhref\s*=\s*["']([^"'#]+)["']|link\b[^>]*\bhref\s*=\s*["']([^"'#]+)["'][^>]*\brel\s*=\s*["'](?:stylesheet|icon|shortcut icon|apple-touch-icon|preload|manifest)["'])/gi;
  for (const match of html.matchAll(tagPattern)) {
    const raw = match[1] || match[2] || match[3];
    if (!raw) continue;
    try {
      const url = new URL(raw, INDEX_URL);
      if (url.origin === SCOPE_URL.origin && url.pathname.startsWith(SCOPE_URL.pathname)) {
        urls.add(url.href);
      }
    } catch {
      // Ignore malformed and non-URL asset references.
    }
  }
  return [...urls];
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch(INDEX_URL, { cache: "reload" });
    if (!response.ok) throw new Error(`App shell request failed: ${response.status}`);
    const html = await response.text();
    const urls = getAppShellUrls(html);
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(urls);
    const cleanShell = new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
    await cache.put(SCOPE_URL.href, cleanShell.clone());
    await cache.put(INDEX_URL, cleanShell);
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  // Only intercept same-origin application files. SEO routes, metadata APIs,
  // and audio streams go directly to the network and are never cached here.
  const url = new URL(request.url);
  if (url.origin !== location.origin || request.destination === "audio") return;
  if (
    url.pathname === "/robots.txt" ||
    url.pathname === "/sitemap.xml" ||
    url.pathname === "/llms.txt" ||
    /^\/(?:api|browse|surah|reciter|radio)(?:\/|$)/.test(url.pathname)
  ) return;

  // First-party application files prefer the network and fall back to the last
  // working shell when the device is offline.
  event.respondWith(
    fetch(request).then((response) => {
      if (response.status === 200) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch((error) => {
          console.warn("[أثير] Could not cache the latest app asset.", error);
        });
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === "navigate") {
        const shell = (await cache.match(INDEX_URL)) || (await cache.match(SCOPE_URL.href));
        if (shell) return shell;
      }
      return new Response("Offline", { status: 504, statusText: "Offline" });
    })
  );
});
