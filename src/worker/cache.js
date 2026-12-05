const BUILD_VERSION = typeof __BUILD_VERSION__ === "string" ? __BUILD_VERSION__ : "dev";

export const CACHE_SECONDS = 3600;
export const HTML_CACHE_VERSION = `seo-assets-${BUILD_VERSION}`;
export const HOMEPAGE_CACHE_VERSION = `seo-home-${BUILD_VERSION}`;
export const BROWSER_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=86400";
export const EDGE_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";

export function isCacheableRequest(request) {
  return (request.method === "GET" || request.method === "HEAD")
    && !request.headers.has("authorization")
    && !request.headers.has("cookie")
    && !/no-cache|no-store/i.test(request.headers.get("cache-control") || "");
}

export function cacheKey(request, includeSearch = false, version = "") {
  const url = new URL(request.url);
  url.hash = "";
  if (!includeSearch) url.search = "";
  if (version) url.searchParams.set("__cache", version);
  return new Request(url, { method: "GET" });
}

export function withCacheHeaders(response, cacheControl, cdnCacheControl = null) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", cacheControl);
  if (cdnCacheControl) headers.set("cdn-cache-control", cdnCacheControl);
  else headers.delete("cdn-cache-control");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function cachedPublic(request, context, render, { includeSearch = false, cacheSafe = true, version = "" } = {}) {
  const eligible = cacheSafe && isCacheableRequest(request);
  const cache = eligible ? globalThis.caches?.default : null;
  const key = cache ? cacheKey(request, includeSearch, version) : null;
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return withCacheHeaders(hit, BROWSER_CACHE_CONTROL, EDGE_CACHE_CONTROL);
    } catch (error) {
      console.warn("Could not read the public page cache; rendering from source.", error);
    }
  }

  const response = await render();
  if (response.status !== 200) return response;
  if (!eligible) return withCacheHeaders(response, "private, no-store");

  const cached = withCacheHeaders(response, BROWSER_CACHE_CONTROL, EDGE_CACHE_CONTROL);
  if (cache) {
    try {
      // Cache API entry TTL follows Cache-Control; keep it at the edge TTL, not the browser TTL.
      const storageResponse = withCacheHeaders(cached.clone(), EDGE_CACHE_CONTROL, EDGE_CACHE_CONTROL);
      const write = cache.put(key, storageResponse);
      if (context?.waitUntil) {
        context.waitUntil(write.catch((error) => {
          console.warn("Could not write the public page cache.", error);
        }));
      } else {
        await write;
      }
    } catch (error) {
      console.warn("Could not store the public response at the edge.", error);
    }
  }
  return cached;
}
