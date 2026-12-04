import { cachedPublic, BROWSER_CACHE_CONTROL, CACHE_SECONDS, EDGE_CACHE_CONTROL, HOMEPAGE_CACHE_VERSION, HTML_CACHE_VERSION } from "./worker/cache.js";
import {
  browsePage, homepageHead, htmlError, llmsTxt, radioPage, reciterPage, robots, siteOrigin, sitemap, surahPage
} from "./worker/pages.js";
import { API_BASE } from "./worker/upstream.js";

const API_ENDPOINTS = new Set(["radios", "reciters", "suwar"]);
const ALLOWED_API_PARAMS = new Set(["language"]);
const UPSTREAM_TIMEOUT_MS = 8000;

async function handleApi(request, context) {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/api\/v3\/([^/]+)\/?$/);
  const noStoreHeaders = { "x-robots-tag": "noindex", "cache-control": "no-store" };
  if (!match || !API_ENDPOINTS.has(match[1])) {
    return Response.json({ error: "Not found" }, { status: 404, headers: noStoreHeaders });
  }
  if (request.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: { ...noStoreHeaders, allow: "GET" } });
  }

  return cachedPublic(request, context, async () => {
    const upstreamUrl = new URL(`${API_BASE}/${match[1]}`);
    for (const [key, value] of url.searchParams) {
      if (ALLOWED_API_PARAMS.has(key)) upstreamUrl.searchParams.append(key, value);
    }
    try {
      const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) : undefined;
      const response = await fetch(upstreamUrl, {
        headers: { accept: "application/json" },
        signal,
        cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true }
      });
      if (!response.ok) return Response.json({ error: "Upstream API unavailable" }, { status: 502, headers: noStoreHeaders });
      const contentType = response.headers.get("content-type") || "";
      if (contentType && !/application\/json|text\/json/i.test(contentType)) {
        return Response.json({ error: "Upstream API returned invalid content type" }, { status: 502, headers: noStoreHeaders });
      }
      return new Response(response.body, {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": BROWSER_CACHE_CONTROL,
          "cdn-cache-control": EDGE_CACHE_CONTROL,
          "x-content-type-options": "nosniff",
          "x-robots-tag": "noindex"
        }
      });
    } catch (error) {
      console.error("Metadata API proxy failed.", { endpoint: match[1], error });
      return Response.json({ error: "Upstream API unavailable" }, { status: 502, headers: noStoreHeaders });
    }
  }, { includeSearch: true, cacheSafe: [...url.searchParams.keys()].every((key) => ALLOWED_API_PARAMS.has(key)) });
}

async function homepage(request, env) {
  const origin = siteOrigin(request, env);
  if (!origin) return htmlError(request, env, 503, "الإعداد غير مكتمل", "يجب ضبط SITE_URL على نطاق الإنتاج قبل توليد canonical.");
  const assetRequest = new Request(new URL("/index.html", request.url), { method: "GET" });
  const response = await env.ASSETS.fetch(assetRequest);
  if (!response.ok) return response;
  const homeLinks = `<nav class="seo-home-links" aria-label="روابط المحتوى العام"><h2>استمع إلى القرآن الكريم كما تحب</h2><p>يجمع أثير القرآن إذاعات قرآنية مباشرة، وتلاوات السور بصوت القراء، مع إمكانية حفظ السور للاستماع دون اتصال.</p><p><strong>سور مختارة:</strong> <a href="/surah/001-alfathh">سورة الفاتحة</a> · <a href="/surah/002-albqrh">سورة البقرة</a> · <a href="/surah/036-ys">سورة يس</a></p><p><strong>قراء:</strong> <a href="/reciter/102-mahr-almyqly">ماهر المعيقلي</a> · <a href="/reciter/123-mshary-alfasy">مشاري العفاسي</a> · <a href="/reciter/135-bdalrhmn-alswyd">عبدالرحمن السديس</a></p><p><strong>إذاعات مباشرة:</strong> <a href="/radio/2-shykh-abw-bkr-alshatry">أبو بكر الشاطري</a> · <a href="/radio/3-ahmd-aljmy">أحمد العجمي</a> · <a href="/radio/17-sd-alghamdy">سعد الغامدي</a></p><a href="/browse/">تصفح الفهرس الكامل للسور والقراء والإذاعات</a></nav>`;
  return homepageHead(await response.text(), origin, homeLinks);
}

async function safePublicPage(request, env, route, render) {
  try {
    return await render();
  } catch (error) {
    console.error("Public content page failed.", { route, error });
    return htmlError(request, env, 502, "تعذر تحميل بيانات المحتوى", "مصدر البيانات الخارجي غير متاح مؤقتًا. حاول مرة أخرى لاحقًا.");
  }
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/index.html") return Response.redirect(new URL("/", request.url), 301);
    if (url.pathname.startsWith("/api/")) return handleApi(request, context);
    if (url.pathname === "/robots.txt") return robots(request, env);
    if (url.pathname === "/llms.txt") return llmsTxt(request, env);
    if (url.pathname === "/sitemap.xml") {
      return cachedPublic(request, context, async () => {
        try {
          return await sitemap(request, env);
        } catch (error) {
          console.error("Sitemap generation failed.", { error });
          return new Response("Upstream metadata unavailable", { status: 502, headers: { "cache-control": "no-store" } });
        }
      }, { version: HTML_CACHE_VERSION });
    }
    if (url.pathname === "/") {
      return cachedPublic(request, context, () => homepage(request, env), { version: HOMEPAGE_CACHE_VERSION });
    }
    if (url.pathname === "/browse") return Response.redirect(new URL("/browse/", request.url), 301);
    if (url.pathname === "/browse/") {
      return cachedPublic(request, context, () => safePublicPage(request, env, "browse", () => browsePage(request, env)), { version: HTML_CACHE_VERSION });
    }
    if (/^\/(surah|reciter|radio)\/?$/.test(url.pathname)) {
      const section = url.pathname.replace(/\//g, "");
      const targetHash = section === "surah" ? "#surahs" : section === "reciter" ? "#reciters" : "#radios";
      return Response.redirect(new URL(`/browse/${targetHash}`, request.url), 301);
    }
    const match = url.pathname.match(/^\/(surah|reciter|radio)\/([^/]+)\/?$/);
    if (match) {
      return cachedPublic(request, context, () => safePublicPage(request, env, match[1], () => {
        if (match[1] === "surah") return surahPage(request, env, match[2]);
        if (match[1] === "reciter") return reciterPage(request, env, match[2]);
        return radioPage(request, env, match[2]);
      }), { version: HTML_CACHE_VERSION });
    }
    if (/\.[a-z0-9]{1,16}$/i.test(url.pathname)) return env.ASSETS.fetch(request);
    return htmlError(request, env, 404, "الصفحة غير موجودة", "هذا العنوان لا يشير إلى صفحة عامة في أثير القرآن.");
  }
};
