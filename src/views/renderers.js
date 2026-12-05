import { parseSurahList } from "../api/metadata.js";
import { SUWAR, formatTime, normalizeArabic, padSurah } from "../data/quran.js";
import { escapeHtml } from "../seo.js";
import { buildDownloadTree, downloadedSizeMb, getLatestProgress, makeTrackKey } from "../state/store.js";
import { ICONS } from "../ui/icons.js";

const INITIAL_GRID_BATCH = 36;

export function sectionHeader(title, subtitle, searchId, placeholder, value = "") {
  return `
    <div class="section-title">
      <div class="title-copy">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
      </div>
      ${searchId ? `
        <label class="searchbar">
          <span>${ICONS.search}</span>
          <input id="${escapeHtml(searchId)}" type="search" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(value)}" autocomplete="off" />
        </label>
      ` : ""}
    </div>
  `;
}

export function empty(title, text, action = "") {
  return `<div class="empty"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${action}</div>`;
}

export function loading(text) {
  return `
    <div class="skeleton-list" role="status" aria-label="${escapeHtml(text)}">
      <span class="skeleton-row"></span><span class="skeleton-row"></span><span class="skeleton-row"></span>
      <p class="loading-text">${escapeHtml(text)}</p>
    </div>
  `;
}

export function miniItem(title, subtitle, attrs) {
  const isPlaybackItem = /data-play-(?:radio|download)=|data-resume-latest/.test(attrs);
  const trailingIcon = isPlaybackItem
    ? `<span class="mini-item-icon" aria-hidden="true">${ICONS.play}</span>`
    : ICONS.chevronLeft;
  return `
    <button class="mini-item" ${attrs}>
      <div class="mini-item-copy">
        <strong>${escapeHtml(title)}</strong>
        <span>${escapeHtml(subtitle)}</span>
      </div>
      ${trailingIcon}
    </button>
  `;
}

export function downloadSummary(state) {
  if (state.downloadStatus === "loading") return "جارٍ قراءة الملفات المحفوظة";
  if (state.downloadStatus === "error") return "تعذر الوصول إلى الملفات المحفوظة";
  return `${state.downloaded.length} ملف · ${downloadedSizeMb(state.downloaded).toFixed(1)} ميجابايت`;
}

export function resumeActionMarkup(latest, playing) {
  return `
    <span class="resume-icon" aria-hidden="true">${playing ? ICONS.pause : ICONS.play}</span>
    <span class="resume-label">${playing ? `إيقاف ${escapeHtml(latest.surahName)}` : `استكمل ${escapeHtml(latest.surahName)}`}</span>
  `;
}

function isCurrentSurahPlaying(state, audioEl, reciterId, moshafId, surahId) {
  const track = state.currentAudio;
  if (!track || track.isRadio || audioEl.paused) return false;
  if (Number(track.reciterId) !== Number(reciterId) || Number(track.surahId) !== Number(surahId)) return false;
  if (moshafId && track.moshafId) return Number(track.moshafId) === Number(moshafId);
  return true;
}

function buildChunkedGrid(items, renderItem, emptyTitle, emptyText) {
  if (!items.length) {
    return { html: empty(emptyTitle, emptyText), remainingItems: [], renderItem, totalCount: 0 };
  }
  const initial = items.slice(0, INITIAL_GRID_BATCH);
  return {
    html: `<div class="grid">${initial.map(renderItem).join("")}</div>`,
    remainingItems: items.slice(INITIAL_GRID_BATCH),
    renderItem,
    totalCount: items.length
  };
}

export function buildHomeMarkup(state, audioEl) {
  const latest = getLatestProgress(state.progress);
  const latestPlaying = latest && isCurrentSurahPlaying(state, audioEl, latest.reciterId, latest.moshafId, latest.surahId);
  const favRadios = state.radios.filter((radio) => state.favoritesRadios.includes(radio.id)).slice(0, 4);
  const recentDownloads = [...state.downloaded].sort((a, b) => (b.downloadedAt || "").localeCompare(a.downloadedAt || "")).slice(0, 4);

  return `
    <div class="home-stack">
    <div class="home-grid">
      <section class="home-hero">
        <div class="home-copy">
          <span class="badge">آية من القرآن الكريم</span>
          <div class="verse-frame">
            <h2 class="mushaf-verse" lang="ar" dir="rtl" aria-label="أَوْ زِدْ عَلَيْهِ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا">ﱏ ﱐ ﱑ ﱒ ﱓ ﱔ ﱕ</h2>
            <p class="verse-reference">سورة المزمل · الآية ٤</p>
          </div>
          <p class="home-lead">كل ما تحتاجه للاستماع في مكان واحد: آخر موضع توقفت عنده، إذاعاتك المفضلة، وتلاواتك المحفوظة</p>
          <div class="home-actions">
            ${latest
              ? `<button class="cta-button ${latestPlaying ? "is-playing" : ""}" data-resume-latest aria-label="${latestPlaying ? "إيقاف مؤقت" : "استكمال الاستماع"}">
                  ${resumeActionMarkup(latest, latestPlaying)}
                 </button>`
              : `<button class="cta-button" data-go-tab="radios">
                  ${ICONS.broadcast}
                  <span>ابدأ بالاستماع</span>
                 </button>`
            }
            <button class="cta-button secondary" data-go-tab="library">تصفح مكتبة التلاوات</button>
          </div>
        </div>
      </section>

      <aside class="panel">
        <h3>جلساتك على هذا الجهاز</h3>
        <p>ملخص نشاطك المحفوظ محليًا</p>
        <div class="mini-list">
          ${latest
            ? miniItem(latest.surahName, `${latest.reciterName} · ${formatTime(latest.timestamp)} من ${formatTime(latest.duration)}`, "data-resume-latest")
            : miniItem("لا يوجد استماع محفوظ", "سيظهر هنا آخر موضع توقفت عنده", "data-go-tab=\"radios\"")}
          ${miniItem("التنزيلات", downloadSummary(state), "data-go-tab=\"downloads\" data-home-download-summary")}
          ${miniItem("المفضلة", `${state.favoritesRadios.length} إذاعة · ${state.favoritesReciters.length} قارئ`, "data-go-tab=\"radios\"")}
        </div>
      </aside>
    </div>

    <div class="quick-grid">
      <button class="quick-card" data-go-tab="radios">
        <div class="quick-card-main">
          <span class="quick-card-icon" aria-hidden="true">${ICONS.broadcast}</span>
          <div class="quick-card-copy">
            <strong>الإذاعات والبث المباشر</strong>
            <span>استمع إلى الإذاعات القرآنية النشطة</span>
          </div>
        </div>
        ${ICONS.chevronLeft}
      </button>
      <button class="quick-card" data-go-tab="library">
        <div class="quick-card-main">
          <span class="quick-card-icon" aria-hidden="true">${ICONS.library}</span>
          <div class="quick-card-copy">
            <strong>مكتبة التلاوات</strong>
            <span>اختر الرواية والقارئ والسورة</span>
          </div>
        </div>
        ${ICONS.chevronLeft}
      </button>
    </div>

    <div class="home-grid">
      <section class="panel" data-home-radio-favorites>
        <div class="panel-head">
          <h3>إذاعات مفضلة</h3>
          ${favRadios.length ? `<button class="panel-link" type="button" data-go-tab="radios">عرض الكل</button>` : ""}
        </div>
        <div class="mini-list">
          ${favRadios.length
            ? favRadios.map((radio) => miniItem(radio.name, "بث مباشر", `data-play-radio="${escapeHtml(radio.id)}"`)).join("")
            : miniItem("لا توجد إذاعات مفضلة", "اختر النجمة في بطاقات الراديو لإضافتها هنا", "data-go-tab=\"radios\"")}
        </div>
      </section>
      <section class="panel" data-home-recent-downloads>
        <div class="panel-head">
          <h3>آخر التنزيلات</h3>
          ${recentDownloads.length ? `<button class="panel-link" type="button" data-go-tab="downloads">عرض الكل</button>` : ""}
        </div>
        <div class="mini-list">
          ${state.downloadStatus === "loading"
            ? miniItem("تحميل التنزيلات", "جارٍ قراءة الملفات المحفوظة على هذا الجهاز", "data-go-tab=\"downloads\"")
            : state.downloadStatus === "error"
              ? miniItem("تعذر تحميل التنزيلات", "اضغط لإعادة المحاولة", "data-go-tab=\"downloads\"")
              : recentDownloads.length
                ? recentDownloads.map((track) => miniItem(track.surahName, track.reciterName, `data-play-download="${escapeHtml(track.id)}"`)).join("")
                : miniItem("لا توجد تنزيلات", "احفظ السور من المكتبة للاستماع دون اتصال", "data-go-tab=\"library\"")}
        </div>
      </section>
    </div>
    </div>
  `;
}

export function refreshHomeRadioFavorites(viewEl, state) {
  const list = viewEl.querySelector("[data-home-radio-favorites] .mini-list");
  if (!list) return;
  const favRadios = state.radios.filter((radio) => state.favoritesRadios.includes(radio.id)).slice(0, 4);
  list.innerHTML = favRadios.length
    ? favRadios.map((radio) => miniItem(radio.name, "بث مباشر", `data-play-radio="${escapeHtml(radio.id)}"`)).join("")
    : miniItem("لا توجد إذاعات مفضلة", "اضغط النجمة في بطاقات الراديو", "data-go-tab=\"radios\"");
}

export function refreshHomeDownloads(viewEl, state) {
  const summary = viewEl.querySelector("[data-home-download-summary]");
  if (summary) {
    summary.outerHTML = miniItem("التنزيلات", downloadSummary(state), "data-go-tab=\"downloads\" data-home-download-summary").trim();
  }
  const list = viewEl.querySelector("[data-home-recent-downloads] .mini-list");
  if (!list) return;
  const recentDownloads = [...state.downloaded].sort((a, b) => (b.downloadedAt || "").localeCompare(a.downloadedAt || "")).slice(0, 4);
  if (state.downloadStatus === "loading") {
    list.innerHTML = miniItem("تحميل التنزيلات", "جارٍ قراءة الملفات المحفوظة على هذا الجهاز", "data-go-tab=\"downloads\"");
  } else if (state.downloadStatus === "error") {
    list.innerHTML = miniItem("تعذر تحميل التنزيلات", "اضغط لإعادة المحاولة", "data-go-tab=\"downloads\"");
  } else {
    list.innerHTML = recentDownloads.length
      ? recentDownloads.map((track) => miniItem(track.surahName, track.reciterName, `data-play-download="${escapeHtml(track.id)}"`)).join("")
      : miniItem("لا توجد تنزيلات", "احفظ السور من المكتبة للاستماع دون اتصال", "data-go-tab=\"library\"");
  }
}

export function radioCard(radio, state, audioEl) {
  const playing = state.currentAudio?.isRadio && state.currentAudio.url === radio.url && !audioEl.paused;
  const favorite = state.favoritesRadios.includes(radio.id);
  const externalUrl = radio.externalUrl || "";
  const playAction = externalUrl
    ? `<a class="radio-source-link" href="${escapeHtml(externalUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(radio.externalLabel || "افتح المصدر الرسمي")}" title="${escapeHtml(radio.externalLabel || "افتح المصدر الرسمي")}"><span>${escapeHtml(radio.externalLabel || "المصدر الرسمي")}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a>`
    : radio.mediaType === "video"
      ? `<span class="radio-source-link radio-source-muted" role="note">غير متاح</span>`
      : `<button class="play-button ${playing ? "active" : ""}" data-play-radio="${escapeHtml(radio.id)}" title="${playing ? "إيقاف مؤقت" : "تشغيل"}" aria-label="${playing ? "إيقاف" : "تشغيل"} ${escapeHtml(radio.name)}">${playing ? ICONS.pause : ICONS.play}</button>`;
  const favoriteButton = `<button class="download-button ${favorite ? "saved" : ""}" data-fav-radio="${escapeHtml(radio.id)}" data-radio-name="${escapeHtml(radio.name)}" title="${favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}" aria-label="${favorite ? "إزالة" : "إضافة"} ${escapeHtml(radio.name)} ${favorite ? "من" : "إلى"} المفضلة" aria-pressed="${favorite}">${favorite ? ICONS.starFilled : ICONS.starEmpty}</button>`;
  const badgeText = playing ? "قيد التشغيل" : (radio.mediaType === "video" ? "بث مرئي رسمي" : "بث مباشر");
  return `
    <article class="card ${playing ? "playing" : ""}">
      <div class="radio-card-copy">
        <h3>${escapeHtml(radio.name)}</h3>
        <div class="radio-card-meta">
          <span class="live-badge"><i class="live-dot" aria-hidden="true"></i>${badgeText}</span>
          ${radio.country ? `<span class="radio-country-label">${escapeHtml(radio.country)}</span>` : ""}
        </div>
      </div>
      <div class="row-actions">${playAction}${favoriteButton}</div>
    </article>
  `;
}

export function filterRadios(state) {
  let list = state.onlyFavoriteRadios
    ? state.radios.filter((radio) => state.favoritesRadios.includes(radio.id))
    : (state.categorizedRadios[state.radioCategory] || state.radios);
  if (!state.onlyFavoriteRadios && state.radioCategory === "countries" && state.radioCountry !== "all") {
    list = list.filter((radio) => radio.country === state.radioCountry);
  }
  const query = normalizeArabic(state.searches.radios);
  if (query) list = list.filter((radio) => normalizeArabic(radio.name).includes(query));
  return list;
}

export function buildRadiosResultsPayload(state, audioEl) {
  return buildChunkedGrid(
    filterRadios(state),
    (radio) => radioCard(radio, state, audioEl),
    "لا توجد نتائج",
    "جرّب تعديل كلمة البحث أو اختر تصنيفًا آخر"
  );
}

export function buildRadiosPayload(state, audioEl) {
  const labels = [
    ["all", "كل الإذاعات"],
    ["reciters", "إذاعات القراء"],
    ["tafsir", "التفسير والعلوم"],
    ["lessons", "القصص والدروس"],
    ["general", "عام"],
    ["countries", "حسب البلد"],
    ["haramain", "الحرمين الشريفين"]
  ];
  const countryList = state.categorizedRadios.countries || [];
  const countries = [...new Set(countryList.map((radio) => radio.country).filter(Boolean))];
  const results = buildRadiosResultsPayload(state, audioEl);
  const html = `
    ${sectionHeader("الإذاعات والبث المباشر", `${state.radios.length} محطة وقناة`, "radioSearch", "ابحث عن إذاعة أو قارئ", state.searches.radios)}
    ${navigator.onLine ? "" : `<div class="offline-callout" role="status">البث المباشر يحتاج إلى اتصال بالإنترنت؛ تنزيلاتك الصوتية متاحة دون اتصال</div>`}
    <div class="pills radio-category-pills">
      ${labels.map(([key, label]) => `<button class="pill ${state.radioCategory === key && !state.onlyFavoriteRadios ? "active" : ""}" data-radio-cat="${key}" aria-pressed="${state.radioCategory === key && !state.onlyFavoriteRadios}">${label} <span class="meta">${(state.categorizedRadios[key] || []).length}</span></button>`).join("")}
      <button class="pill ${state.onlyFavoriteRadios ? "active" : ""}" data-fav-radios aria-pressed="${state.onlyFavoriteRadios}">المفضلة <span class="meta">${state.favoritesRadios.length}</span></button>
    </div>
    ${state.radioCategory === "countries" && !state.onlyFavoriteRadios ? `<div class="pills radio-country-pills" aria-label="تصفية الإذاعات حسب البلد"><button class="pill ${state.radioCountry === "all" ? "active" : ""}" data-radio-country="all" aria-pressed="${state.radioCountry === "all"}">كل البلدان</button>${countries.map((country) => `<button class="pill ${state.radioCountry === country ? "active" : ""}" data-radio-country="${escapeHtml(country)}" aria-pressed="${state.radioCountry === country}">${escapeHtml(country)}</button>`).join("")}</div>` : ""}
    <div data-results-container>${results.html}</div>
  `;
  return { ...results, html };
}

export function reciterCard(reciter, state) {
  const favorite = state.favoritesReciters.includes(reciter.reciterId);
  return `
    <article class="card">
      <button class="card-navigation-copy card-open-action" type="button" data-open-reciter="${escapeHtml(reciter.reciterId)}" data-moshaf="${escapeHtml(reciter.moshaf.id)}">
        <span class="card-navigation-title">الشيخ ${escapeHtml(reciter.reciterName)}</span>
        <span class="card-navigation-detail">${reciter.moshaf.surah_total === 114 ? "المصحف كامل" : `${reciter.moshaf.surah_total} سورة`}</span>
      </button>
      <button class="download-button ${favorite ? "saved" : ""}" data-fav-reciter="${escapeHtml(reciter.reciterId)}" data-reciter-name="${escapeHtml(reciter.reciterName)}" title="${favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}" aria-label="${favorite ? "إزالة" : "إضافة"} الشيخ ${escapeHtml(reciter.reciterName)} ${favorite ? "من" : "إلى"} المفضلة" aria-pressed="${favorite}">${favorite ? ICONS.starFilled : ICONS.starEmpty}</button>
    </article>
  `;
}

export function surahCard(surah, reciter, riwayahName, state, audioEl) {
  const id = `${riwayahName}_${reciter.reciterId}_${surah.id}`;
  const downloaded = state.downloaded.some((item) => item.id === id);
  const downloading = state.downloadingIds.has(id);
  const trackKey = makeTrackKey(reciter.reciterId, reciter.moshaf.id, surah.id);
  const playing = state.activeTrackKey === trackKey && !audioEl.paused;
  return `
    <article class="card ${playing ? "playing" : ""}">
      <div class="surah-row-main">
        <span class="surah-index" aria-hidden="true">${padSurah(surah.id)}</span>
        <div class="card-copy">
          <h3>سورة ${escapeHtml(surah.name)}</h3>
          <p>${surah.makkiah ? "مكية" : "مدنية"}</p>
        </div>
      </div>
      <div class="row-actions">
        ${downloaded
          ? `<span class="saved-badge ${state.downloadSuccessId === id ? "saved-confirm" : ""}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>محفوظ</span><button class="download-button delete" data-delete-download="${escapeHtml(id)}" title="حذف" aria-label="حذف سورة ${escapeHtml(surah.name)} من التنزيلات">${ICONS.delete}</button>`
          : `<button class="download-button ${downloading ? "is-loading" : ""}" data-download-surah="${escapeHtml(surah.id)}" data-reciter="${escapeHtml(reciter.reciterId)}" data-moshaf="${escapeHtml(reciter.moshaf.id)}" title="${downloading ? "جارٍ التنزيل" : "تنزيل"}" aria-label="${downloading ? "جارٍ تنزيل" : "تنزيل"} سورة ${escapeHtml(surah.name)} بصوت الشيخ ${escapeHtml(reciter.reciterName)}" aria-busy="${downloading}" ${downloading ? "disabled" : ""}>${ICONS.download}</button>`}
        <button class="play-button ${playing ? "active" : ""}" data-play-surah="${escapeHtml(surah.id)}" data-reciter="${escapeHtml(reciter.reciterId)}" data-moshaf="${escapeHtml(reciter.moshaf.id)}" title="${playing ? "إيقاف مؤقت" : "تشغيل"}" aria-label="${playing ? "إيقاف" : "تشغيل"} سورة ${escapeHtml(surah.name)} بصوت الشيخ ${escapeHtml(reciter.reciterName)}">${playing ? ICONS.pause : ICONS.play}</button>
      </div>
    </article>
  `;
}

export function buildLibraryResultsPayload(state, audioEl) {
  if (state.libraryStep === "reciters") {
    const group = state.groupedRewayat[state.selectedRewayahKey];
    if (!group) return { html: "", remainingItems: [], renderItem: null, totalCount: 0 };
    const query = normalizeArabic(state.searches.reciters);
    const list = query
      ? group.reciters.filter((reciter) => normalizeArabic(reciter.reciterName).includes(query))
      : group.reciters;
    return buildChunkedGrid(list, (reciter) => reciterCard(reciter, state), "لا يوجد قراء", "لا توجد أسماء تطابق البحث الحالي");
  }
  if (state.libraryStep === "suwar") {
    const reciter = state.selectedReciter;
    const group = state.groupedRewayat[state.selectedRewayahKey];
    if (!reciter || !group) return { html: "", remainingItems: [], renderItem: null, totalCount: 0 };
    const available = new Set(parseSurahList(reciter.moshaf.surah_list));
    const query = normalizeArabic(state.searches.suwar);
    const suwar = SUWAR.filter((surah) => available.has(surah.id) && (!query || normalizeArabic(surah.name).includes(query)));
    return buildChunkedGrid(
      suwar,
      (surah) => surahCard(surah, reciter, group.riwayahName, state, audioEl),
      "لا توجد سور",
      "لا توجد سورة تطابق البحث الحالي"
    );
  }
  return { html: "", remainingItems: [], renderItem: null, totalCount: 0 };
}

export function buildLibraryPayload(state, audioEl) {
  if (state.libraryStep === "reciters" && !state.groupedRewayat[state.selectedRewayahKey]) {
    state.libraryStep = "rewayat";
  }
  if (state.libraryStep === "suwar" && (!state.selectedReciter || !state.groupedRewayat[state.selectedRewayahKey])) {
    state.libraryStep = state.groupedRewayat[state.selectedRewayahKey] ? "reciters" : "rewayat";
  }

  if (state.libraryStep === "rewayat") {
    return `
      ${sectionHeader("مكتبة التلاوات", "اختر رواية لاستعراض القراء المتوفرين", "", "")}
      <div class="grid">${Object.entries(state.groupedRewayat).map(([key, group]) => `
        <button class="card card-navigation" type="button" data-open-rewayah="${escapeHtml(key)}">
          <span class="card-navigation-copy">
            <span class="card-navigation-title">${escapeHtml(group.riwayahName)}</span>
            <span class="card-navigation-detail">${group.reciters.length} قارئ متوفر</span>
          </span>
          ${ICONS.chevronLeft}
        </button>
      `).join("")}</div>
    `;
  }

  const results = buildLibraryResultsPayload(state, audioEl);
  if (state.libraryStep === "reciters") {
    const group = state.groupedRewayat[state.selectedRewayahKey];
    const html = `
      <div class="crumb-wrap">
        <button class="back-button" data-back-library>${ICONS.chevronRight}<span>العودة للروايات</span></button>
        ${sectionHeader(group.riwayahName, "اختر قارئًا لعرض السور", "reciterSearch", "ابحث عن قارئ", state.searches.reciters)}
      </div>
      <div data-results-container>${results.html}</div>
    `;
    return { ...results, html };
  }

  const reciter = state.selectedReciter;
  const group = state.groupedRewayat[state.selectedRewayahKey];
  const html = `
    <div class="crumb-wrap">
      <button class="back-button" data-back-library>${ICONS.chevronRight}<span>العودة للقراء</span></button>
      ${sectionHeader(`سور القرآن - ${reciter.reciterName}`, `${reciter.moshaf.name} · ${group.riwayahName}`, "surahSearch", "ابحث عن سورة", state.searches.suwar)}
    </div>
    <div data-results-container>${results.html}</div>
  `;
  return { ...results, html };
}

export function downloadCard(track, state, audioEl) {
  const playing = state.activeDownloadId === track.id && !audioEl.paused;
  return `
    <article class="card ${playing ? "playing" : ""}">
      <div class="surah-row-main">
        <span class="surah-index" aria-hidden="true">${padSurah(track.surahId)}</span>
        <div class="card-copy">
          <h3>${escapeHtml(track.surahName)}</h3>
          <p>${escapeHtml(track.fileSize || "")}</p>
        </div>
      </div>
      <div class="row-actions">
        <button class="download-button delete" data-delete-download="${escapeHtml(track.id)}" title="حذف" aria-label="حذف سورة ${escapeHtml(track.surahName)} بصوت الشيخ ${escapeHtml(track.reciterName)} من التنزيلات">${ICONS.delete}</button>
        <button class="play-button ${playing ? "active" : ""}" data-play-download="${escapeHtml(track.id)}" title="${playing ? "إيقاف مؤقت" : "تشغيل"}" aria-label="${playing ? "إيقاف" : "تشغيل"} ${escapeHtml(track.surahName)} بصوت الشيخ ${escapeHtml(track.reciterName)}">${playing ? ICONS.pause : ICONS.play}</button>
      </div>
    </article>
  `;
}

export function buildDownloadsResultsPayload(state, audioEl) {
  const tree = buildDownloadTree(state.downloaded);
  const reciter = tree[state.selectedDownloadRewayah]?.[state.selectedDownloadReciterId];
  const query = normalizeArabic(state.searches.downloads);
  const tracks = (reciter?.tracks || []).filter((track) => normalizeArabic(track.surahName).includes(query));
  return buildChunkedGrid(tracks, (track) => downloadCard(track, state, audioEl), "لا توجد سور", "لا توجد سورة محفوظة تطابق البحث");
}

export function buildDownloadsPayload(state, audioEl) {
  const sizeMb = downloadedSizeMb(state.downloaded);
  if (!state.downloaded.length) {
    state.downloadsStep = "rewayat";
    return empty("جاهز للتنزيل والاستماع دون اتصال", "لم يتم تنزيل أي ملف بعد. انتقل إلى مكتبة التلاوات لحفظ السور التي تريدها", `<button class="cta-button" data-go-tab="library">افتح مكتبة التلاوات</button>`);
  }

  const tree = buildDownloadTree(state.downloaded);
  if (state.downloadsStep === "reciters" && !tree[state.selectedDownloadRewayah]) {
    state.downloadsStep = "rewayat";
  }
  if (state.downloadsStep === "suwar" && !tree[state.selectedDownloadRewayah]?.[state.selectedDownloadReciterId]) {
    state.downloadsStep = tree[state.selectedDownloadRewayah] ? "reciters" : "rewayat";
  }

  if (state.downloadsStep === "rewayat") {
    return `
      ${sectionHeader("الملفات المحفوظة على جهازك", "مصنفة حسب الروايات والقراء وتعمل دون اتصال", "", "")}
      <div class="storage-bar">
        <strong>${state.downloaded.length} ملف محفوظ · ${sizeMb.toFixed(1)} ميجابايت</strong>
        <div class="storage-track"><span style="width:${Math.min(100, (sizeMb / 1024) * 100)}%"></span></div>
      </div>
      <div class="grid">${Object.entries(tree).map(([riwayah, reciters]) => {
        const total = Object.values(reciters).reduce((sum, item) => sum + item.tracks.length, 0);
        return `<button class="card card-navigation" type="button" data-open-download-rewayah="${escapeHtml(riwayah)}"><span class="card-navigation-copy"><span class="card-navigation-title">${escapeHtml(riwayah)}</span><span class="card-navigation-detail">${Object.keys(reciters).length} قارئ · ${total} ملف</span></span>${ICONS.chevronLeft}</button>`;
      }).join("")}</div>
    `;
  }

  if (state.downloadsStep === "reciters") {
    const reciters = tree[state.selectedDownloadRewayah] || {};
    return `
      <div class="crumb-wrap"><button class="back-button" data-back-downloads>${ICONS.chevronRight}<span>العودة للروايات</span></button>${sectionHeader(state.selectedDownloadRewayah, "اختر القارئ لفتح ملفاته المحفوظة", "", "")}</div>
      <div class="grid">${Object.entries(reciters).map(([id, reciter]) => `<button class="card card-navigation" type="button" data-open-download-reciter="${escapeHtml(id)}"><span class="card-navigation-copy"><span class="card-navigation-title">الشيخ ${escapeHtml(reciter.reciterName)}</span><span class="card-navigation-detail">${reciter.tracks.length} سور محفوظة</span></span>${ICONS.chevronLeft}</button>`).join("")}</div>
    `;
  }

  const reciter = tree[state.selectedDownloadRewayah][state.selectedDownloadReciterId];
  const results = buildDownloadsResultsPayload(state, audioEl);
  const html = `
    <div class="crumb-wrap">
      <button class="back-button" data-back-downloads>${ICONS.chevronRight}<span>العودة للقراء</span></button>
      ${sectionHeader(`ملفات الشيخ ${reciter?.reciterName || ""}`, state.selectedDownloadRewayah, "downloadSearch", "ابحث في تنزيلاتك", state.searches.downloads)}
    </div>
    <div data-results-container>${results.html}</div>
  `;
  return { ...results, html };
}

export function buildHistoryMarkup(state, audioEl) {
  const items = Object.entries(state.progress).sort((a, b) => (b[1].updatedAt || "").localeCompare(a[1].updatedAt || ""));
  return `
    ${sectionHeader("سجل الاستماع", "تقدم محفوظ محليًا على هذا المتصفح", "", "")}
    ${items.length ? `<div class="grid">${items.map(([key, item]) => {
      const pct = Math.min(100, Math.round((item.timestamp / Math.max(item.duration || 1, 1)) * 100));
      const playing = isCurrentSurahPlaying(state, audioEl, item.reciterId, item.moshafId, item.surahId);
      return `
        <article class="card ${playing ? "playing" : ""}">
          <div class="card-copy">
            <h3>${escapeHtml(item.surahName)} · الشيخ ${escapeHtml(item.reciterName)}</h3>
            <p>${escapeHtml(item.riwayahName || "")}</p>
          </div>
          <div class="history-progress">
            <strong class="gold">${formatTime(item.timestamp)} / ${formatTime(item.duration)}</strong>
            <div class="progress-mini"><span style="width:${pct}%"></span></div>
          </div>
          <button class="play-button history-play-button ${playing ? "active" : ""}" type="button" data-history-play="${escapeHtml(key)}" title="${playing ? "إيقاف مؤقت" : "تشغيل"}" aria-label="${playing ? "إيقاف" : "استكمال"} ${escapeHtml(item.surahName)} بصوت ${escapeHtml(item.reciterName)}">${playing ? ICONS.pause : ICONS.play}</button>
        </article>
      `;
    }).join("")}</div>` : empty("لا يوجد سجل استماع بعد", "ابدأ الاستماع لأي سورة وسنحفظ تقدمك هنا تلقائيًا")}
  `;
}

export function buildSettingsMarkup(state) {
  return `
    ${sectionHeader("الإعدادات", "اضبط طريقة الاستماع على هذا الجهاز", "", "")}
    <section class="settings-panel" aria-label="إعدادات التشغيل">
      <div class="settings-row">
        <div>
          <h3>التشغيل التلقائي للسورة التالية</h3>
          <p>عند انتهاء السورة الحالية، انتقل تلقائيًا إلى السورة التالية من المصحف نفسه</p>
        </div>
        <button class="switch ${state.autoNext ? "active" : ""}" type="button" role="switch" aria-checked="${state.autoNext}" data-auto-next>
          <span class="switch-thumb" aria-hidden="true"></span>
          <span class="sr-only">${state.autoNext ? "إيقاف التشغيل التلقائي للسورة التالية" : "تفعيل التشغيل التلقائي للسورة التالية"}</span>
        </button>
      </div>
    </section>
  `;
}
