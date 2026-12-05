# أثير القرآن

تطبيق عربي RTL مبني بـVite وVanilla JavaScript للاستماع إلى الإذاعات والتلاوات، وتصفح السور والقراء، والتنزيل للاستماع دون اتصال. يقدّم Cloudflare Worker صفحات HTML عامة مهيأة للفهرسة ومحركات الإجابة (SEO/AEO) ويمرر metadata فقط، بينما يصل الصوت مباشرةً إلى مصدره.

## التشغيل المحلي

يتطلب Node.js `^20.19.0` أو `>=22.12.0` وnpm.

```bash
npm ci
npm start
```

يفتح Vite على `http://localhost:5173` لواجهة التطبيق المعتادة. لاختبار صفحات SEO وWorker وStatic Assets محليًا:

```bash
npm run dev:worker
```

يفتح Wrangler عادةً على `http://localhost:8787`. الأوامر الأخرى:

```bash
npm run build
npm test
npm run deploy
```

## صفحات الموقع وSEO وAEO

الواجهة الحالية ذات تبويبات client-side داخل `/` مع دعم روابط عميقة مثل `/?tab=library&reciter=102` و`/?tab=radios&radio=2` و`/?q=...`. أضيفت صفحات HTML مولدة على Worker، مع بياناتها الأساسية في HTML قبل JavaScript، وروابط عادية قابلة للزحف:

- `/` — الصفحة الرئيسية، وبيانات Schema.org (`WebSite` مع `SearchAction`، و`Organization`، و`WebPage`، و`FAQPage`)، وروابط إلى المحتوى العام.
- `/browse/` — فهرس كامل (`CollectionPage` + `ItemList`) وروابط حقيقية للسور والقراء والإذاعات. كما تعيد `/surah/` و`/reciter/` و`/radio/` التوجيه 301 إلى الأقسام المقابلة في `/browse/`.
- `/surah/{رقم-ومعرّف}` — مثل `/surah/001-alfathh`، مع قائمة `<dl>` لرقم السورة وعدد الآيات ونوع النزول وعدد التلاوات، ومشغل صوت مباشر، وروابط السورة السابقة والتالية، وبيانات `MusicComposition` و`AudioObject` و`FAQPage`.
- `/reciter/{id-slug}` — صفحة `ProfilePage` + `Person` للقارئ والروايات والسور المتاحة وروابط صفحاتها.
- `/radio/{id-slug}` — صفحة `RadioStation` + `AudioObject` لبث الإذاعة المباشر وروابط لإذاعات أخرى.
- `/sitemap.xml` — Sitemap ديناميكي يضم الصفحة الرئيسية والفهرس وصفحات السور والقراء والإذاعات فقط.
- `/robots.txt` — يسمح بالزحف لمحركات البحث ومحركات الإجابة (`Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`) ويعلن رابط Sitemap.
- `/llms.txt` — ملخص Markdown مهيأ لمحركات الذكاء الاصطناعي يوضح بنية الموقع وأنماط الروابط ومصادر البيانات.

الصفحات العامة لها `title` وdescription وcanonical و`hreflang="ar"` وOpen Graph (بما فيها `og:image` و`og:audio`) وTwitter metadata فريدة و`lang="ar"`. صفحات الأخطاء (404 / 502 / 503) ترجع `noindex,follow` مع `Cache-Control: no-store`، وكذلك JSON APIs ترسل `X-Robots-Tag: noindex`.

تأتي بيانات السور والقراء والإذاعات من `mp3quran.net`، وعدد الآيات ونوع النزول من [Quran Cloud API](https://api.alquran.cloud/v1/surah). يخزن Worker الاستجابات الناجحة مؤقتًا على شبكة Cloudflare مع مهلة زمنية للطلبات الخارجية. لا يمرر Worker الصوت ولا يحفظه.

## نطاق canonical

يضبط [cloudflare.config.ts](cloudflare.config.ts) قيمة `SITE_URL` الحالية على `https://quran.athirquran.workers.dev`، وهي عنوان الإنتاج المستخدم لتوليد canonical و`og:url` وروابط Sitemap و`llms.txt`. أبقِ القيمة مطابقة لعنوان الإنتاج الفعلي؛ لا تستبدلها بعنوان تجريبي أو نطاق غير مربوط بالـWorker.

## Cloudflare Workers

يُدار نشر العامل عبر `cf` CLI ([cloudflare.config.ts](cloudflare.config.ts) و[vite.config.js](vite.config.js)) لتمرير الصفحات العامة و`/api/*` و`/llms.txt` إلى Worker، وخدمة ملفات البناء عبر Workers Static Assets. صفحات HTML الإضافية تُولد على Worker عند الطلب، لا بخادم Node دائم ولا بـWorkers Sites.

## الصوت والتخزين

- روابط التلاوات والبث تعمل مباشرة من المتصفح؛ التنزيل الصريح للتشغيل دون اتصال يحفظ في `IndexedDB` (`AtheerQuranOfflineDB` / `offline_audios`).
- قراءة قائمة التنزيلات تستخدم `listOfflineAudioMeta()` لتجنب تحميل ملفات الصوت (`audioBlob`) كلها في الذاكرة دفعة واحدة.
- الإعدادات والمفضلة وتقدم السور تحفظ محليًا في `localStorage` (`atheer_theme`, `atheer_last_tab`, `atheer_volume`, `atheer_speed`, `atheer_auto_next`, `atheer_favorites_radios`, `atheer_favorites_reciters`, `atheer_local_progress`, `atheer_cached_radios`, `atheer_cached_reciters`).
- `public/sw.js` يخزن ملفات واجهة التطبيق (HTML وCSS وJS والأيقونات والخطوط) دون صفحات SEO أو طلبات metadata APIs أو ملفات الصوت.

## الصيانة والنشر

- عند تغيير ملفات واجهة التطبيق أو `index.html` أو `styles.css`، حدّث رقم النسخة `CACHE_NAME` في `public/sw.js` (حاليًا `atheer-quran-v15`).
- مفاتيح كاش Worker (`HTML_CACHE_VERSION` و`HOMEPAGE_CACHE_VERSION` في `src/worker/cache.js`) تتحدث تلقائيًا عند كل بناء عبر `__BUILD_VERSION__` في `vite.config.js`.
- قبل أي نشر، شغّل `npm test` ثم `npm run build` وتأكد من ضبط `SITE_URL` في [cloudflare.config.ts](cloudflare.config.ts) قبل `npm run deploy`.

## البنية

- `index.html`, `app.js`, `styles.css`: نقطة دخول التطبيق وتنسيقات الواجهة التفاعلية.
- `public/`: الرموز المشتركة (`tokens.css`, `theme.js`, `seo.css`), `sw.js`, `manifest.webmanifest`, `_headers`, الأيقونات، الخطوط، وملفات التحقق لمحركات البحث.
- `src/data/`: بيانات السور وأسمائها (`quran.js`) وقوائم الإذاعات وتصنيفها وتجميع الروايات (`radios.js`).
- `src/state/`: إدارة الحالة المحلية والتخزين والروابط العميقة (`store.js`).
- `src/player/`: متحكم مشغل الصوت والتنزيل وحفظ التقدم (`controller.js`).
- `src/views/`, `src/ui/`: قوالب العرض مع التحميل التدريجي (`renderers.js`), محرك تحديث العرض السريع (`view-engine.js`), والأيقونات (`icons.js`).
- `src/audio/`: استعادة البث المباشر (`radio-recovery.js`) وتطبيع روابط الإذاعات (`radio-url.js`).
- `src/api/metadata.js`: التحقق من metadata الخارجية وتطبيعها وإسقاط الحقول غير المستخدمة.
- `src/storage/offline-audio.js`: عمليات `IndexedDB` للتنزيلات مع التحقق من المعاملات وقراءة metadata بكفاءة.
- `src/seo.js`, `src/worker.js`, `src/worker/`: خادم Cloudflare Worker (`cache.js`, `upstream.js`, `pages.js`) وتوليد صفحات SEO/AEO وSitemap وrobots و`llms.txt` وproxy API.
- `tests/`: اختبارات الوحدات والتكامل للواجهة وWorker وSEO والتخزين وService Worker.
