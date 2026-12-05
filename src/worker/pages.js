import { parseSurahList } from "../api/metadata.js";
import {
  audioUrl, breadcrumbHtml, escapeHtml, jsonLd, pageSchema, radioPath, radioSlug,
  reciterPath, reciterSlug, renderPage, surahPath, surahSlug
} from "../seo.js";
import { BROWSER_CACHE_CONTROL, EDGE_CACHE_CONTROL } from "./cache.js";
import { loadRadios, loadReciters, loadSurahs } from "./upstream.js";

export function siteOrigin(request, env) {
  const configured = String(env.SITE_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:") return parsed.origin;
      console.warn("SITE_URL must use https://; ignoring invalid configuration.");
    } catch (error) {
      console.warn("SITE_URL is invalid; using the request host.", error);
    }
  }
  const requestUrl = new URL(request.url);
  if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(requestUrl.hostname)) {
    return `${requestUrl.protocol}//${requestUrl.host}`;
  }
  return "";
}

function xmlEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function textResponse(body, contentType = "application/xml; charset=utf-8", status = 200) {
  const cacheHeaders = status >= 400
    ? { "cache-control": "no-store" }
    : { "cache-control": BROWSER_CACHE_CONTROL, "cdn-cache-control": EDGE_CACHE_CONTROL };
  return new Response(body, {
    status,
    headers: { "content-type": contentType, ...cacheHeaders, "x-content-type-options": "nosniff" }
  });
}

function resolveById(pathPart, entries) {
  const match = String(pathPart || "").match(/^(\d+)(?:-|$)/);
  return match ? entries.find((item) => Number(item.id) === Number(match[1])) : null;
}

export function htmlError(request, env, status, heading, message) {
  const origin = siteOrigin(request, env);
  const url = new URL(request.url);
  return renderPage({
    title: `${heading} | أثير القرآن`,
    description: message,
    canonical: origin ? `${origin}${url.pathname}` : "",
    content: `${breadcrumbHtml([{ name: "فهرس المحتوى", url: "/browse/" }, { name: heading }])}`
      + `<h1>${escapeHtml(heading)}</h1><p>${escapeHtml(message)}</p>`
      + `<p><a href="/browse/">تصفح فهرس المحتوى</a></p>`,
    schema: null,
    status,
    robots: "noindex,follow"
  });
}

export function homepageHead(html, origin, homeLinks) {
  const title = "أثير القرآن | استمع إلى السور والتلاوات والإذاعات القرآنية";
  const description = "تصفح سور القرآن الكريم ومعلوماتها، اكتشف القراء والروايات المتاحة، واستمع إلى الإذاعات والتلاوات مباشرة من أثير القرآن.";
  const canonical = `${origin}/`;
  const imageUrl = `${origin}/favicon-512.png`;
  let head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1] || "";
  head = head.replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+(?:name|property)=["'](?:application-name|description|keywords|og:[^"']+|twitter:[^"']+|robots)["'][^>]*>/gi, "")
    .replace(/<link\s+rel=["'](?:canonical|alternate|manifest)["'][^>]*>/gi, "");

  const tags = `<title>${escapeHtml(title)}</title><meta name="application-name" content="أثير القرآن"><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="index,follow"><link rel="canonical" href="${escapeHtml(canonical)}"><link rel="alternate" hreflang="ar" href="${escapeHtml(canonical)}"><link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical)}"><link rel="manifest" href="/manifest.webmanifest"><meta property="og:type" content="website"><meta property="og:locale" content="ar_AR"><meta property="og:site_name" content="أثير القرآن"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:image" content="${escapeHtml(imageUrl)}"><meta property="og:image:alt" content="شعار أثير القرآن"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><meta name="twitter:image" content="${escapeHtml(imageUrl)}">`;

  const website = jsonLd({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${canonical}#website`,
    name: "أثير القرآن",
    alternateName: "Athir Al-Quran",
    url: canonical,
    inLanguage: "ar",
    potentialAction: {
      "@type": "SearchAction",
      target: `${canonical}?q={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  });
  const organization = jsonLd({
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${canonical}#organization`,
    name: "أثير القرآن",
    alternateName: "Athir Al-Quran",
    url: canonical,
    logo: imageUrl
  });
  const webpage = jsonLd({
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${canonical}#webpage`,
    name: title,
    description,
    url: canonical,
    isPartOf: { "@id": `${canonical}#website` },
    publisher: { "@id": `${canonical}#organization` },
    inLanguage: "ar"
  });
  const faq = jsonLd({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "ما هو أثير القرآن؟",
        acceptedAnswer: {
          "@type": "Answer",
          text: "أثير القرآن منصة عربية للاستماع إلى إذاعات القرآن الكريم المباشرة وتلاوات السور بأكثر من رواية وقارئ، مع إمكانية حفظ السور على جهازك للاستماع دون اتصال."
        }
      },
      {
        "@type": "Question",
        name: "كيف أستمع إلى التلاوات دون اتصال بالإنترنت؟",
        acceptedAnswer: {
          "@type": "Answer",
          text: "من قسم مكتبة التلاوات اختر الرواية والقارئ ثم اضغط زر التنزيل بجانب السورة لحفظها محليًا في متصفحك، وبعدها يمكنك تشغيلها من قسم تنزيلاتي في أي وقت دون اتصال."
        }
      }
    ]
  });

  head += `${tags}<script type="application/ld+json">${website}</script><script type="application/ld+json">${organization}</script><script type="application/ld+json">${webpage}</script><script type="application/ld+json">${faq}</script>`;
  let output = html.replace(/<head>[\s\S]*?<\/head>/i, () => `<head>${head}</head>`);
  output = output.replace(
    /<!-- SEO_DIRECTORY -->[\s\S]*?<!-- SEO_DIRECTORY_END -->/,
    () => `<footer id="seo-home-directory" class="shell seo-home-directory" aria-label="روابط المحتوى العام">${homeLinks}</footer>`
  );
  return textResponse(output, "text/html; charset=utf-8");
}

export async function surahPage(request, env, pathPart) {
  const origin = siteOrigin(request, env);
  if (!origin) return htmlError(request, env, 503, "الإعداد غير مكتمل", "يجب ضبط SITE_URL على نطاق الإنتاج قبل توليد canonical.");
  const [surahs, reciters] = await Promise.all([loadSurahs(), loadReciters()]);
  const surahIndex = surahs.findIndex((item) => item.id === Number(String(pathPart || "").match(/^(\d+)(?:-|$)/)?.[1]));
  const surah = surahIndex >= 0 ? surahs[surahIndex] : null;
  if (!surah) return htmlError(request, env, 404, "السورة غير موجودة", "لم نعثر على سورة بهذا العنوان.");
  const canonical = `${origin}${surahPath(surah)}`;
  if (pathPart !== surahSlug(surah) || !new URL(request.url).pathname.endsWith("/" + surahSlug(surah))) {
    return Response.redirect(canonical, 301);
  }

  const available = reciters.flatMap((reciter) =>
    (reciter.moshaf || [])
      .filter((moshaf) => (moshaf.surahIdSet ? moshaf.surahIdSet.has(surah.id) : parseSurahList(moshaf.surah_list).includes(surah.id)))
      .map((moshaf) => ({ reciter, moshaf }))
  );
  const examples = available.slice(0, 24);
  const sample = examples[0];
  const sampleAudio = sample ? audioUrl(sample.moshaf.server, surah.id) : "";
  const revelation = surah.revelationType === "Meccan" ? "مكية" : surah.revelationType === "Medinan" ? "مدنية" : "";
  const description = `سورة ${surah.name}، السورة رقم ${surah.id} في القرآن الكريم، وعدد آياتها ${surah.numberOfAyahs}${revelation ? `، وهي ${revelation}` : ""}. يتوفر لها ${available.length} تلاوة عبر أثير القرآن.`;

  const links = examples.map(({ reciter, moshaf }) =>
    `<a class="seo-card" href="${escapeHtml(reciterPath(reciter))}"><strong>${escapeHtml(reciter.name)}</strong><small>${escapeHtml(moshaf.name)}</small></a>`
  ).join("");
  const prevSurah = surahIndex > 0 ? surahs[surahIndex - 1] : null;
  const nextSurah = surahIndex < surahs.length - 1 ? surahs[surahIndex + 1] : null;
  const pager = (prevSurah || nextSurah)
    ? `<nav class="seo-inline-links" aria-label="السورة السابقة والتالية">${prevSurah ? `<a href="${escapeHtml(surahPath(prevSurah))}">السابقة: سورة ${escapeHtml(prevSurah.name)}</a>` : ""}${nextSurah ? `<a href="${escapeHtml(surahPath(nextSurah))}">التالية: سورة ${escapeHtml(nextSurah.name)}</a>` : ""}</nav>`
    : "";

  const audio = sample && sampleAudio
    ? `<h2>استمع إلى سورة ${escapeHtml(surah.name)}</h2><p>تلاوة ${escapeHtml(sample.reciter.name)} · ${escapeHtml(sample.moshaf.name)}</p><audio class="seo-audio" controls preload="none" src="${escapeHtml(sampleAudio)}" aria-label="استمع إلى سورة ${escapeHtml(surah.name)} بصوت ${escapeHtml(sample.reciter.name)}">متصفحك لا يدعم تشغيل الصوت.</audio>`
    : "";

  const facts = `<dl class="seo-facts-list"><div><dt>رقم السورة</dt><dd>رقم السورة: ${surah.id}</dd></div><div><dt>عدد الآيات</dt><dd>عدد الآيات: ${surah.numberOfAyahs}</dd></div>${revelation ? `<div><dt>نوع النزول</dt><dd>سورة ${revelation}</dd></div>` : ""}<div><dt>التلاوات المتاحة</dt><dd>${available.length} مصحف</dd></div></dl>`;
  const faqHtml = `<section class="seo-faq" aria-label="أسئلة شائعة عن سورة ${escapeHtml(surah.name)}"><h2>معلومات سريعة عن سورة ${escapeHtml(surah.name)}</h2><dl class="seo-facts-list"><div><dt>كم عدد آيات سورة ${escapeHtml(surah.name)}؟</dt><dd>عدد آيات سورة ${escapeHtml(surah.name)} هو ${surah.numberOfAyahs} آية، وترتيبها في المصحف ${surah.id}.</dd></div>${revelation ? `<div><dt>هل سورة ${escapeHtml(surah.name)} مكية أم مدنية؟</dt><dd>سورة ${escapeHtml(surah.name)} سورة ${revelation}.</dd></div>` : ""}</dl></section>`;
  const deepLink = `<p><a href="/?tab=library&surah=${surah.id}">افتح في مشغل أثير القرآن التفاعلي</a> · <a href="/browse/#surahs">جميع سور القرآن الكريم</a></p>`;

  const content = `${breadcrumbHtml([{ name: "فهرس المحتوى", url: "/browse/" }, { name: `سورة ${surah.name}`, url: canonical }])}`
    + `<h1>سورة ${escapeHtml(surah.name)}</h1><p>${escapeHtml(description)}</p>${facts}${audio}`
    + `<h2>قراء متاحون لسورة ${escapeHtml(surah.name)} (${available.length})</h2><div class="seo-grid">${links}</div>`
    + `${faqHtml}${pager}${deepLink}`;

  const mainEntity = {
    "@type": "MusicComposition",
    name: `سورة ${surah.name}`,
    position: surah.id,
    inLanguage: "ar",
    url: canonical
  };
  if (sample && sampleAudio) {
    mainEntity.recordedAs = {
      "@type": "AudioObject",
      name: `سورة ${surah.name} — ${sample.reciter.name}`,
      contentUrl: sampleAudio,
      encodingFormat: "audio/mpeg",
      inLanguage: "ar",
      byArtist: { "@type": "Person", name: sample.reciter.name }
    };
  }
  const pageJsonLd = pageSchema(`سورة ${surah.name}`, description, canonical, [
    { name: "فهرس المحتوى", url: `${origin}/browse/` },
    { name: `سورة ${surah.name}`, url: canonical }
  ], { mainEntity });
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: `كم عدد آيات سورة ${surah.name}؟`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `عدد آيات سورة ${surah.name} هو ${surah.numberOfAyahs} آية، وترتيبها في المصحف ${surah.id}.`
        }
      },
      ...(revelation ? [{
        "@type": "Question",
        name: `هل سورة ${surah.name} مكية أم مدنية؟`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `سورة ${surah.name} سورة ${revelation}.`
        }
      }] : [])
    ]
  };

  return renderPage({
    title: `سورة ${surah.name} (${surah.id}) | أثير القرآن`,
    description,
    canonical,
    content,
    schema: [pageJsonLd, faqJsonLd],
    audio: sampleAudio
  });
}

export async function reciterPage(request, env, pathPart) {
  const origin = siteOrigin(request, env);
  if (!origin) return htmlError(request, env, 503, "الإعداد غير مكتمل", "يجب ضبط SITE_URL على نطاق الإنتاج قبل توليد canonical.");
  const [reciters, surahs] = await Promise.all([loadReciters(), loadSurahs()]);
  const reciter = resolveById(pathPart, reciters);
  if (!reciter) return htmlError(request, env, 404, "القارئ غير موجود", "لم نعثر على قارئ بهذا العنوان.");
  const canonical = `${origin}${reciterPath(reciter)}`;
  if (pathPart !== reciterSlug(reciter) || new URL(request.url).pathname !== new URL(canonical).pathname) {
    return Response.redirect(canonical, 301);
  }

  let totalUniqueSurahs = new Set();
  const editions = (reciter.moshaf || []).map((moshaf) => {
    const ids = moshaf.surahIdSet || new Set(parseSurahList(moshaf.surah_list));
    const available = surahs.filter((surah) => ids.has(surah.id));
    available.forEach((surah) => totalUniqueSurahs.add(surah.id));
    const sample = available[0];
    const sampleUrl = sample ? audioUrl(moshaf.server, sample.id) : "";
    return `<section><h2>${escapeHtml(moshaf.name)}</h2><p>${available.length} سورة متاحة من هذه الرواية.</p>${sample && sampleUrl ? `<audio class="seo-audio" controls preload="none" src="${escapeHtml(sampleUrl)}" aria-label="استمع إلى سورة ${escapeHtml(sample.name)} بصوت ${escapeHtml(reciter.name)}">متصفحك لا يدعم تشغيل الصوت.</audio>` : ""}<ul class="seo-list">${available.map((surah) => `<li><a href="${escapeHtml(surahPath(surah))}">سورة ${escapeHtml(surah.name)}</a> <small>(${surah.numberOfAyahs} آية)</small></li>`).join("")}</ul></section>`;
  }).join("");

  const editionCount = (reciter.moshaf || []).length;
  const description = `تعرّف إلى القارئ ${reciter.name}، واستمع إلى رواياته المتاحة (${editionCount}) وتصفح ${totalUniqueSurahs.size} سورة مرتبطة بها.`;
  const facts = `<dl class="seo-facts-list"><div><dt>اسم القارئ</dt><dd>${escapeHtml(reciter.name)}</dd></div><div><dt>عدد المصاحف</dt><dd>${editionCount} مصحف</dd></div><div><dt>السور المتاحة</dt><dd>${totalUniqueSurahs.size} سورة</dd></div></dl>`;
  const content = `${breadcrumbHtml([{ name: "فهرس المحتوى", url: "/browse/" }, { name: reciter.name, url: canonical }])}`
    + `<h1>القارئ ${escapeHtml(reciter.name)}</h1><p>${escapeHtml(description)}</p>${facts}${editions}`
    + `<p><a href="/?tab=library&reciter=${escapeHtml(reciter.id)}">افتح تلاوات القارئ في التطبيق</a> · <a href="/browse/#reciters">جميع قراء القرآن الكريم</a></p>`;

  const schema = pageSchema(`تلاوات ${reciter.name}`, description, canonical, [
    { name: "فهرس المحتوى", url: `${origin}/browse/` },
    { name: reciter.name, url: canonical }
  ], {
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: reciter.name,
      url: canonical
    }
  });

  return renderPage({ title: `تلاوات ${reciter.name} (${reciter.id}) | أثير القرآن`, description, canonical, content, schema });
}

export async function radioPage(request, env, pathPart) {
  const origin = siteOrigin(request, env);
  if (!origin) return htmlError(request, env, 503, "الإعداد غير مكتمل", "يجب ضبط SITE_URL على نطاق الإنتاج قبل توليد canonical.");
  const radios = await loadRadios();
  const radio = resolveById(pathPart, radios);
  if (!radio) return htmlError(request, env, 404, "الإذاعة غير موجودة", "لم نعثر على إذاعة بهذا العنوان.");
  const canonical = `${origin}${radioPath(radio)}`;
  if (pathPart !== radioSlug(radio) || new URL(request.url).pathname !== new URL(canonical).pathname) {
    return Response.redirect(canonical, 301);
  }

  const duplicateName = radios.filter((item) => item.name === radio.name).length > 1;
  const disambiguator = duplicateName ? ` (رقم ${radio.id})` : "";
  const fullName = `${radio.name}${disambiguator}`;
  const description = `استمع إلى ${fullName} مباشرةً من مصدر البث. يعمل الصوت مباشرةً من مزود الإذاعة، دون تمريره عبر خادم أثير القرآن.`;
  const related = radios.filter((item) => Number(item.id) !== Number(radio.id)).slice(0, 12);
  const facts = `<dl class="seo-facts-list"><div><dt>المحطة</dt><dd>${escapeHtml(fullName)}</dd></div><div><dt>النوع</dt><dd>بث إذاعي قرآني مباشر</dd></div>${radio.country ? `<div><dt>البلد</dt><dd>${escapeHtml(radio.country)}</dd></div>` : ""}</dl>`;

  const content = `${breadcrumbHtml([{ name: "فهرس المحتوى", url: "/browse/" }, { name: fullName, url: canonical }])}`
    + `<h1>${escapeHtml(fullName)}</h1><p>${escapeHtml(description)}</p>${facts}`
    + `<audio class="seo-audio" controls preload="none" src="${escapeHtml(radio.url)}" aria-label="استمع مباشرة إلى ${escapeHtml(fullName)}">متصفحك لا يدعم تشغيل الصوت.</audio>`
    + `<p><a href="/?tab=radios&radio=${escapeHtml(radio.id)}">تشغيل في مشغل أثير القرآن</a></p>`
    + `<h2>إذاعات أخرى</h2><div class="seo-grid">${related.map((item) => `<a class="seo-card" href="${escapeHtml(radioPath(item))}">${escapeHtml(item.name)}<small>بث مباشر</small></a>`).join("")}</div>`;

  const schema = pageSchema(fullName, description, canonical, [
    { name: "فهرس المحتوى", url: `${origin}/browse/` },
    { name: fullName, url: canonical }
  ], {
    mainEntity: {
      "@type": "RadioStation",
      name: fullName,
      url: canonical,
      inLanguage: "ar",
      audio: {
        "@type": "AudioObject",
        contentUrl: radio.url,
        encodingFormat: "audio/mpeg"
      }
    }
  });

  return renderPage({ title: `${fullName} — بث مباشر | أثير القرآن`, description, canonical, content, schema, audio: radio.url });
}

export async function browsePage(request, env) {
  const origin = siteOrigin(request, env);
  if (!origin) return htmlError(request, env, 503, "الإعداد غير مكتمل", "يجب ضبط SITE_URL على نطاق الإنتاج قبل توليد canonical.");
  const [surahs, reciters, radios] = await Promise.all([loadSurahs(), loadReciters(), loadRadios()]);
  const canonical = `${origin}/browse/`;
  const list = (items, getPath, renderName) =>
    `<ul class="seo-list">${items.map((item) => `<li><a href="${escapeHtml(getPath(item))}">${renderName(item)}</a></li>`).join("")}</ul>`;
  const description = `فهرس قابل للتصفح يضم ${surahs.length} سورة، و${reciters.length} قارئًا، و${radios.length} إذاعة قرآنية مع روابط مباشرة إلى صفحات التفاصيل.`;
  const content = `${breadcrumbHtml([{ name: "فهرس المحتوى", url: canonical }])}`
    + `<h1>فهرس السور والقراء والإذاعات</h1><p>${escapeHtml(description)}</p>`
    + `<section id="surahs"><h2>سور القرآن الكريم (${surahs.length})</h2>${list(surahs, surahPath, (item) => `سورة ${escapeHtml(item.name)} <small>· ${item.numberOfAyahs} آية</small>`)}</section>`
    + `<section id="reciters"><h2>القراء والتلاوات (${reciters.length})</h2>${list(reciters, reciterPath, (item) => `القارئ ${escapeHtml(item.name)}`)}</section>`
    + `<section id="radios"><h2>الإذاعات القرآنية (${radios.length})</h2>${list(radios, radioPath, (item) => escapeHtml(item.name))}</section>`;

  const schema = pageSchema("فهرس السور والقراء والإذاعات", description, canonical, [
    { name: "فهرس المحتوى", url: canonical }
  ], {
    "@type": "CollectionPage",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: surahs.length + reciters.length + radios.length
    }
  });

  return renderPage({ title: "فهرس السور والقراء والإذاعات | أثير القرآن", description, canonical, content, schema });
}

export async function sitemap(request, env) {
  const origin = siteOrigin(request, env);
  if (!origin) return new Response("SITE_URL must be configured to the production HTTPS domain.", { status: 503, headers: { "cache-control": "no-store" } });
  const [surahs, reciters, radios] = await Promise.all([loadSurahs(), loadReciters(), loadRadios()]);
  const urls = new Set([`${origin}/`, `${origin}/browse/`]);
  for (const item of surahs) urls.add(`${origin}${surahPath(item)}`);
  for (const item of reciters) urls.add(`${origin}${reciterPath(item)}`);
  for (const item of radios) urls.add(`${origin}${radioPath(item)}`);
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...urls].map((loc) => `<url><loc>${xmlEscape(loc)}</loc></url>`).join("")}</urlset>`;
  return textResponse(body, "application/xml; charset=utf-8");
}

export function robots(request, env) {
  const origin = siteOrigin(request, env);
  const sitemapLine = origin ? `Sitemap: ${origin}/sitemap.xml\n` : "";
  const crawlers = ["*", "Googlebot", "Bingbot", "OAI-SearchBot", "GPTBot", "PerplexityBot", "ClaudeBot", "Google-Extended"];
  const rules = crawlers.map((agent) => `User-agent: ${agent}\nAllow: /`).join("\n\n");
  return textResponse(`${rules}\n\n${sitemapLine}`, "text/plain; charset=utf-8");
}

export async function llmsTxt(request, env) {
  const origin = siteOrigin(request, env) || "https://quran.athirquran.workers.dev";
  const body = [
    "# أثير القرآن (Athir Al-Quran)",
    "",
    "> Arabic RTL web platform for live Quran radio broadcasts, surah recitations by multiple riwayat and reciters, and browser-based offline audio downloads.",
    "",
    "## Core Entry Points",
    `- [Home & Interactive Player](${origin}/): Main RTL web app with live radios, recitation library, offline downloads, and listening history.`,
    `- [Full Browse Index](${origin}/browse/): Complete HTML directory of all 114 surahs, reciters, and Quran radio stations.`,
    `- [XML Sitemap](${origin}/sitemap.xml): Canonical list of all public surah, reciter, and radio URLs.`,
    "",
    "## URL Patterns",
    `- Surah detail page: \`${origin}/surah/{001..114}-{slug}\` (number of ayahs, Meccan/Medinan classification, available reciters, direct MP3 audio).`,
    `- Reciter detail page: \`${origin}/reciter/{id}-{slug}\` (available moshaf editions/riwayat and linked surahs).`,
    `- Live radio page: \`${origin}/radio/{id}-{slug}\` (direct audio stream URL and related stations).`,
    "",
    "## Data Sources",
    "- Reciters, moshaf audio servers, and radio streams: mp3quran.net v3 API",
    "- Surah ayah counts and revelation type: api.alquran.cloud/v1/surah",
    "- Audio streams play directly from upstream HTTPS sources and are never proxied by the Worker."
  ].join("\n");
  return textResponse(body, "text/markdown; charset=utf-8");
}
