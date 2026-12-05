import { safeExternalUrl } from "./api/metadata.js";

export function escapeHtml(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

const ARABIC_LATIN = {
  ا: "a", أ: "a", إ: "i", آ: "aa", ٱ: "a", ء: "", ؤ: "u", ئ: "i", ة: "h", ى: "a", ي: "y", و: "w",
  ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "dh", ر: "r", ز: "z", س: "s", ش: "sh",
  ص: "s", ض: "d", ط: "t", ظ: "z", ع: "", غ: "gh", ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n", ه: "h", پ: "p", چ: "ch", گ: "g"
};

export function slugify(value = "") {
  // Transliterate Arabic letters (including hamza-bearing forms) before NFKD strips marks.
  const transliterated = [...String(value ?? "")]
    .map((char) => ARABIC_LATIN[char] ?? char)
    .join("")
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
  return transliterated
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/^-+|-+$/g, "") || "content";
}

export const surahSlug = (surah) => `${String(surah.id).padStart(3, "0")}-${slugify(surah.name)}`;
export const reciterSlug = (reciter) => `${reciter.id}-${slugify(reciter.name)}`;
export const radioSlug = (radio) => `${radio.id}-${slugify(radio.name)}`;
export const surahPath = (surah) => `/surah/${surahSlug(surah)}`;
export const reciterPath = (reciter) => `/reciter/${reciterSlug(reciter)}`;
export const radioPath = (radio) => `/radio/${radioSlug(radio)}`;

export function jsonLd(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function breadcrumbHtml(crumbs = []) {
  const items = [
    { name: "الرئيسية", url: "/" },
    ...crumbs
  ];
  const links = items.map((item, index) => {
    const isLast = index === items.length - 1;
    if (isLast) return `<span aria-current="page">${escapeHtml(item.name)}</span>`;
    return `<a href="${escapeHtml(item.url)}">${escapeHtml(item.name)}</a>`;
  });
  return `<nav class="seo-breadcrumb" aria-label="مسار التنقل">${links.join('<span aria-hidden="true">/</span>')}</nav>`;
}

export function renderPage({
  title,
  description,
  canonical,
  content,
  schema,
  status = 200,
  robots = "index,follow",
  ogType = "website",
  audio = ""
}) {
  const schemas = Array.isArray(schema) ? schema.filter(Boolean) : (schema ? [schema] : []);
  const structured = schemas.map((entry) => `<script type="application/ld+json">${jsonLd(entry)}</script>`).join("");
  const origin = canonical ? new URL(canonical).origin : "";
  const imageUrl = origin ? `${origin}/favicon-512.png` : "/favicon-512.png";
  const canonicalTags = canonical
    ? `<link rel="canonical" href="${escapeHtml(canonical)}"><link rel="alternate" hreflang="ar" href="${escapeHtml(canonical)}"><link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical)}"><meta property="og:url" content="${escapeHtml(canonical)}">`
    : "";
  const audioTag = audio ? `<meta property="og:audio" content="${escapeHtml(audio)}">` : "";
  const cacheControl = status >= 400 ? "no-store" : "public, max-age=300, s-maxage=1800";

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escapeHtml(title)}</title><meta name="application-name" content="أثير القرآن"><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${escapeHtml(robots)}">
${canonicalTags}<meta property="og:type" content="${escapeHtml(ogType)}"><meta property="og:locale" content="ar_AR"><meta property="og:site_name" content="أثير القرآن">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:image" content="${escapeHtml(imageUrl)}"><meta property="og:image:alt" content="شعار أثير القرآن">${audioTag}
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><meta name="twitter:image" content="${escapeHtml(imageUrl)}">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png"><link rel="icon" type="image/png" sizes="512x512" href="/favicon-512.png"><link rel="shortcut icon" type="image/x-icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link rel="preload" href="/fonts/tajawal-arabic-400.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/tajawal-arabic-700.woff2" as="font" type="font/woff2" crossorigin><script src="/theme.js"></script><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/seo.css">
${structured}
</head><body class="seo-document">
<a class="skip-link" href="#main-content">انتقل إلى المحتوى الرئيسي</a>
<header class="topbar"><div class="shell nav-inner"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="5" y="5" width="14" height="14"/><rect x="5" y="5" width="14" height="14" transform="rotate(15 12 12)"/><rect x="5" y="5" width="14" height="14" transform="rotate(30 12 12)"/><rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)"/><rect x="5" y="5" width="14" height="14" transform="rotate(60 12 12)"/><rect x="5" y="5" width="14" height="14" transform="rotate(75 12 12)"/><circle cx="12" cy="12" r="4" stroke-width="1"/><circle cx="12" cy="12" r="2.5" stroke-width="1"/></svg></span><span class="brand-copy"><span class="brand-title">أثير القرآن</span><span class="brand-tagline">استمع، واحفظ، واستكمل من حيث توقفت</span></span></a><nav class="site-actions" aria-label="روابط الموقع"><a class="tab" href="/browse/">فهرس السور والقراء والإذاعات</a><button class="theme-toggle" type="button" data-theme-toggle aria-label="تبديل بين الوضع الليلي والنهاري">تبديل المظهر</button></nav></div></header>
<main id="main-content" class="shell main seo-page">${content}</main>
<footer class="shell seo-footer"><a href="/">أثير القرآن</a> · <a href="/browse/#surahs">السور</a> · <a href="/browse/#reciters">القراء</a> · <a href="/browse/#radios">الإذاعات</a> · <a href="/llms.txt">llms.txt</a></footer>
<script type="speculationrules">{"prefetch":[{"where":{"href_matches":["/","/browse/","/surah/*","/reciter/*","/radio/*"]},"eagerness":"conservative"}]}</script>
</body></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff"
    }
  });
}

export function pageSchema(name, description, canonical, crumbs = [], extra = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name,
    description,
    url: canonical,
    inLanguage: "ar",
    ...extra,
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: new URL("/", canonical).href },
        ...crumbs.map((crumb, index) => ({
          "@type": "ListItem",
          position: index + 2,
          name: crumb.name,
          item: crumb.url
        }))
      ]
    }
  };
}

export function audioUrl(server, surahId) {
  const safe = safeExternalUrl(server);
  if (!safe) return "";
  const base = safe.replace(/\/+$/, "");
  return `${base}/${String(surahId).padStart(3, "0")}.mp3`;
}
