import { normalizeRadioMetadata, normalizeReciterMetadata } from "./src/api/metadata.js";
import { normalizeRadios } from "./src/audio/radio-url.js";
import { FALLBACK_RADIOS, categorizeRadios, groupReciters, mergeRadioSources } from "./src/data/radios.js";
import { createPlayerController } from "./src/player/controller.js";
import { deleteOfflineAudio } from "./src/storage/offline-audio.js";
import {
  VALID_TABS,
  createInitialState,
  onStorageFailure,
  readJson,
  scheduleIdleTask,
  writeJson,
  writeStorage
} from "./src/state/store.js";
import { ICONS } from "./src/ui/icons.js";
import {
  acknowledgeControl,
  renderView,
  swapButtonIcon,
  syncRangeFill,
  syncTabIndicator,
  updateViewResults
} from "./src/ui/view-engine.js";
import {
  buildDownloadsPayload,
  buildDownloadsResultsPayload,
  buildHistoryMarkup,
  buildHomeMarkup,
  buildLibraryPayload,
  buildLibraryResultsPayload,
  buildRadiosPayload,
  buildRadiosResultsPayload,
  buildSettingsMarkup,
  empty,
  loading,
  refreshHomeDownloads,
  refreshHomeRadioFavorites
} from "./src/views/renderers.js";

const API = "/api/v3";
const TAB_TITLES = {
  home: "أثير القرآن — منصة القرآن الكريم المتكاملة",
  radios: "الإذاعات والبث المباشر | أثير القرآن",
  library: "مكتبة التلاوات | أثير القرآن",
  downloads: "تنزيلاتي دون اتصال | أثير القرآن",
  history: "سجل الاستماع | أثير القرآن",
  settings: "الإعدادات | أثير القرآن"
};

const els = {
  view: document.getElementById("view"),
  viewAnnouncement: document.getElementById("viewAnnouncement"),
  networkStatus: document.getElementById("networkStatus"),
  networkMessage: document.getElementById("networkMessage"),
  tabs: document.querySelectorAll(".tab"),
  tabIndicator: document.getElementById("tabIndicator"),
  themeToggle: document.getElementById("themeToggle"),
  themeIcon: document.getElementById("themeIcon"),
  themeColorMeta: document.getElementById("themeColorMeta"),
  player: document.getElementById("player"),
  playerTools: document.getElementById("playerTools"),
  audio: document.getElementById("audio"),
  title: document.getElementById("trackTitle"),
  subtitle: document.getElementById("trackSubtitle"),
  trackIcon: document.getElementById("trackIcon"),
  eqBars: document.getElementById("eqBars"),
  playPause: document.getElementById("playPauseBtn"),
  seek: document.getElementById("seek"),
  currentTime: document.getElementById("currentTime"),
  duration: document.getElementById("duration"),
  progress: document.getElementById("playerProgress"),
  speed: document.getElementById("speed"),
  volume: document.getElementById("volume"),
  seekRow: document.getElementById("seekRow"),
  liveRow: document.getElementById("liveRow"),
  playbackStatus: document.getElementById("playbackStatus"),
  prev: document.getElementById("prevBtn"),
  next: document.getElementById("nextBtn"),
  repeat: document.getElementById("repeatBtn"),
  sleep: document.getElementById("sleepTimer"),
  expand: document.getElementById("expandPlayer"),
  hidePlayer: document.getElementById("hidePlayerBtn"),
  exitPlayer: document.getElementById("exitPlayerBtn"),
  unhidePlayer: document.getElementById("unhidePlayerBtn"),
  fabTrackLabel: document.getElementById("fabTrackLabel")
};

onStorageFailure(() => {
  document.getElementById("storageWarning")?.classList.remove("hidden");
});

const state = createInitialState();
if (state.pendingDeepLink?.tab) state.activeTab = state.pendingDeepLink.tab;
if (state.pendingDeepLink?.query) state.searches.radios = state.pendingDeepLink.query;

let radiosRequest = null;
let recitersRequest = null;
let cachedRadiosSig = "";
let cachedRecitersSig = "";

function listSignature(records) {
  if (!records.length) return "0";
  return `${records.length}:${records[0].id}:${records[records.length - 1].id}`;
}

function setTheme(theme, { persist = true } = {}) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.body.classList.toggle("light", theme === "light");
  if (els.themeIcon) els.themeIcon.innerHTML = theme === "light" ? ICONS.sun : ICONS.moon;
  if (els.themeColorMeta) els.themeColorMeta.setAttribute("content", theme === "light" ? "#f6f8f7" : "#101817");
  if (persist) {
    state.themeManuallySet = true;
    writeStorage("atheer_theme", theme);
  }
}

function updateNetworkStatus() {
  const online = navigator.onLine;
  els.networkStatus.classList.toggle("hidden", online);
  els.networkMessage.textContent = "أنت غير متصل. يمكنك تشغيل السور المحفوظة من قسم تنزيلاتي.";
  if (["radios", "library"].includes(state.activeTab)) render();
}

function notifyOffline(message) {
  if (navigator.onLine) return false;
  els.networkMessage.textContent = message;
  els.networkStatus.classList.remove("hidden");
  return true;
}

function setView(payload, options = {}) {
  renderView(els.view, {
    announcementEl: els.viewAnnouncement,
    activeTab: state.activeTab,
    payload,
    ...options
  });
}

function applyRadiosList(radios) {
  state.radios = radios;
  state.radiosById = new Map(radios.map((radio) => [Number(radio.id), radio]));
  state.categorizedRadios = categorizeRadios(radios);
  cachedRadiosSig = listSignature(radios);
}

function scrollRadioPillIntoView(container, button) {
  if (!container || !button) return;
  const containerRect = container.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  if (buttonRect.left < containerRect.left) container.scrollLeft -= containerRect.left - buttonRect.left;
  else if (buttonRect.right > containerRect.right) container.scrollLeft += buttonRect.right - containerRect.right;
}

function syncRadioPillsScroll(viewEl) {
  if (state.onlyFavoriteRadios) return;
  const categoryContainer = viewEl.querySelector(".radio-category-pills");
  const categoryButton = [...(categoryContainer?.querySelectorAll("[data-radio-cat]") || [])]
    .find((button) => button.dataset.radioCat === state.radioCategory);
  scrollRadioPillIntoView(categoryContainer, categoryButton);
  if (state.radioCategory === "countries") {
    const countryContainer = viewEl.querySelector(".radio-country-pills");
    const countryButton = [...(countryContainer?.querySelectorAll("[data-radio-country]") || [])]
      .find((button) => button.dataset.radioCountry === state.radioCountry);
    scrollRadioPillIntoView(countryContainer, countryButton);
  }
}

async function fetchMetadata(endpoint, collection) {
  const response = await fetch(`${API}/${endpoint}?language=ar`);
  if (!response.ok) throw new Error(`${endpoint} API returned ${response.status}`);
  const payload = await response.json();
  if (!Array.isArray(payload?.[collection])) throw new Error(`${endpoint} API returned an invalid ${collection} list`);
  const normalizeRecords = endpoint === "radios" ? normalizeRadioMetadata : normalizeReciterMetadata;
  const records = normalizeRecords(payload[collection]);
  if (records.length !== payload[collection].length) {
    console.warn(`[أثير] Ignored invalid ${endpoint} API records.`);
  }
  if (collection === "reciters" && !records.length) throw new Error("Reciters API returned no usable records");
  return records;
}

function fetchRadios() {
  if (radiosRequest) return radiosRequest;
  radiosRequest = (async () => {
    const cachedRecords = normalizeRadioMetadata(readJson("atheer_cached_radios", []));
    const cached = mergeRadioSources(normalizeRadios(cachedRecords));
    if (cached.length) {
      applyRadiosList(cached);
      fetchMetadata("radios", "radios").then((radios) => {
        const merged = mergeRadioSources(normalizeRadios(radios));
        const nextSig = listSignature(merged);
        if (nextSig === cachedRadiosSig) return;
        applyRadiosList(merged);
        scheduleIdleTask(() => writeJson("atheer_cached_radios", merged));
        if (state.activeTab === "radios") render();
        else if (state.activeTab === "home") refreshHomeRadioFavorites(els.view, state);
      }).catch((error) => console.warn("[أثير] Could not refresh cached radios.", error));
      return;
    }

    try {
      applyRadiosList(mergeRadioSources(normalizeRadios(await fetchMetadata("radios", "radios"))));
    } catch (error) {
      console.warn("[أثير] Radio metadata is unavailable; using built-in stations.", error);
      applyRadiosList(mergeRadioSources(FALLBACK_RADIOS));
    }
    scheduleIdleTask(() => writeJson("atheer_cached_radios", state.radios));
  })().finally(() => {
    radiosRequest = null;
  });
  return radiosRequest;
}

function fetchReciters() {
  if (recitersRequest) return recitersRequest;
  recitersRequest = (async () => {
    const cached = normalizeReciterMetadata(readJson("atheer_cached_reciters", []));
    if (cached.length) {
      state.reciters = cached;
      state.groupedRewayat = groupReciters(cached);
      cachedRecitersSig = listSignature(cached);
      fetchMetadata("reciters", "reciters").then((reciters) => {
        const sorted = reciters.sort((a, b) => a.name.localeCompare(b.name, "ar"));
        const nextSig = listSignature(sorted);
        if (nextSig === cachedRecitersSig) return;
        state.reciters = sorted;
        state.groupedRewayat = groupReciters(sorted);
        cachedRecitersSig = nextSig;
        scheduleIdleTask(() => writeJson("atheer_cached_reciters", sorted));
        if (state.activeTab === "library") render();
      }).catch((error) => console.warn("[أثير] Could not refresh cached reciters.", error));
      return;
    }

    const sorted = (await fetchMetadata("reciters", "reciters")).sort((a, b) => a.name.localeCompare(b.name, "ar"));
    state.reciters = sorted;
    state.groupedRewayat = groupReciters(sorted);
    cachedRecitersSig = listSignature(sorted);
    scheduleIdleTask(() => writeJson("atheer_cached_reciters", sorted));
  })().finally(() => {
    recitersRequest = null;
  });
  return recitersRequest;
}

const player = createPlayerController({
  els,
  state,
  onRenderTab: () => render(),
  onNotifyOffline: notifyOffline
});

function renderRadios({ animate = true } = {}) {
  if (!state.radios.length) {
    setView(loading("جاري تحميل الإذاعات..."), { animate: false });
    fetchRadios().then(() => {
      if (state.activeTab === "radios") renderRadios({ animate: false });
    });
    return;
  }
  setView(buildRadiosPayload(state, els.audio), { animate, afterCommit: syncRadioPillsScroll });
}

function loadLibrary() {
  setView(loading("جاري جلب القراء والروايات..."), { animate: false });
  Promise.all([fetchReciters(), player.refreshDownloads()]).then(() => {
    if (state.activeTab === "library") renderLibrary({ animate: false });
  }).catch((error) => {
    console.error("[أثير] Could not load the recitation library.", error);
    setView(empty(
      "تعذر تحميل المكتبة",
      "تحقق من الاتصال بالإنترنت ثم أعد المحاولة.",
      '<button class="cta-button" type="button" data-retry-library>إعادة المحاولة</button>'
    ));
  });
}

function renderLibrary({ animate = true } = {}) {
  if (!Object.keys(state.groupedRewayat).length) {
    if (!navigator.onLine) {
      setView(empty("المكتبة غير متاحة دون اتصال", "يمكنك الاستماع إلى السور التي نزّلتها مسبقًا", '<button class="cta-button" type="button" data-go-tab="downloads">عرض تنزيلاتي</button>'));
      return;
    }
    loadLibrary();
    return;
  }
  setView(buildLibraryPayload(state, els.audio), { animate });
}

async function renderDownloads() {
  try {
    await player.refreshDownloads();
  } catch (err) {
    console.warn("[أثير] refreshDownloads failed:", err);
    setView(empty(
      "تعذر تحميل التنزيلات",
      "لم نتمكن من قراءة الملفات المحفوظة على هذا الجهاز. أعد المحاولة أو تحقق من مساحة التخزين في المتصفح",
      '<button class="cta-button" type="button" data-retry-downloads>إعادة المحاولة</button>'
    ));
    return;
  }
  setView(buildDownloadsPayload(state, els.audio));
}

function render() {
  if (!VALID_TABS.has(state.activeTab)) state.activeTab = "home";
  writeStorage("atheer_last_tab", state.activeTab);
  document.title = TAB_TITLES[state.activeTab] || TAB_TITLES.home;
  els.tabs.forEach((tab) => {
    const isActive = tab.dataset.tab === state.activeTab;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
    tab.tabIndex = isActive ? 0 : -1;
  });
  els.view.setAttribute("aria-labelledby", `tab-${state.activeTab}`);
  syncTabIndicator(els.tabs, els.tabIndicator, state.activeTab);
  try {
    if (state.activeTab === "home") setView(buildHomeMarkup(state, els.audio));
    else if (state.activeTab === "radios") renderRadios();
    else if (state.activeTab === "library") renderLibrary();
    else if (state.activeTab === "downloads") renderDownloads();
    else if (state.activeTab === "history") setView(buildHistoryMarkup(state, els.audio));
    else if (state.activeTab === "settings") setView(buildSettingsMarkup(state));
  } catch (err) {
    console.error("[أثير] render error:", err);
    setView(empty("حدث خطأ في العرض", "يرجى إعادة تحميل الصفحة أو تجربة قسم آخر."));
  }
}

function applyPendingDeepLink() {
  const link = state.pendingDeepLink;
  if (!link) return;
  if (link.reciterId && Object.keys(state.groupedRewayat).length) {
    for (const [key, group] of Object.entries(state.groupedRewayat)) {
      const found = group.reciters.find((item) => item.reciterId === link.reciterId);
      if (found) {
        state.selectedRewayahKey = key;
        state.selectedReciter = found;
        state.libraryStep = "suwar";
        state.activeTab = "library";
        state.pendingDeepLink = null;
        render();
        return;
      }
    }
  }
  if (link.radioId && state.radiosById.has(link.radioId)) {
    state.activeTab = "radios";
    state.pendingDeepLink = null;
    render();
  }
}

els.view.addEventListener("viewcommit", () => {
  player.syncPlayingCards();
});

if (document.fonts?.ready) {
  document.fonts.ready.then(() => syncTabIndicator(els.tabs, els.tabIndicator, state.activeTab, { instant: true }));
}
window.addEventListener("resize", () => syncTabIndicator(els.tabs, els.tabIndicator, state.activeTab, { instant: true }));
const tabsEl = document.querySelector(".tabs");
tabsEl?.addEventListener("scroll", () => syncTabIndicator(els.tabs, els.tabIndicator, state.activeTab, { instant: true }), { passive: true });
if (tabsEl && typeof ResizeObserver === "function") {
  new ResizeObserver(() => syncTabIndicator(els.tabs, els.tabIndicator, state.activeTab, { instant: true })).observe(tabsEl);
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-tab],[data-go-tab],[data-radio-cat],[data-radio-country],[data-fav-radios],[data-play-radio],[data-fav-radio],[data-open-rewayah],[data-open-reciter],[data-back-library],[data-fav-reciter],[data-play-surah],[data-download-surah],[data-delete-download],[data-open-download-rewayah],[data-open-download-reciter],[data-back-downloads],[data-play-download],[data-history-play],[data-resume-latest],[data-auto-next],[data-retry-downloads],[data-retry-library]");
  if (!target) return;

  if (target.hasAttribute("data-retry-library")) {
    loadLibrary();
  } else if (target.hasAttribute("data-retry-downloads")) {
    renderDownloads();
  } else if (target.dataset.tab || target.dataset.goTab) {
    state.activeTab = target.dataset.tab || target.dataset.goTab;
    if (state.activeTab === "downloads") state.downloadsStep = "rewayat";
    render();
  } else if (target.hasAttribute("data-resume-latest")) {
    player.resumeLatest();
  } else if (target.dataset.radioCat) {
    state.radioCategory = target.dataset.radioCat;
    state.radioCountry = "all";
    state.onlyFavoriteRadios = false;
    render();
  } else if (target.dataset.radioCountry) {
    state.radioCountry = target.dataset.radioCountry;
    render();
  } else if (target.hasAttribute("data-fav-radios")) {
    state.onlyFavoriteRadios = true;
    render();
  } else if (target.hasAttribute("data-auto-next")) {
    state.autoNext = !state.autoNext;
    writeStorage("atheer_auto_next", String(state.autoNext));
    target.classList.toggle("active", state.autoNext);
    target.setAttribute("aria-checked", String(state.autoNext));
    const label = target.querySelector(".sr-only");
    if (label) label.textContent = state.autoNext ? "إيقاف التشغيل التلقائي للسورة التالية" : "تفعيل التشغيل التلقائي للسورة التالية";
    acknowledgeControl(target);
  } else if (target.dataset.playRadio) {
    player.playRadio(target.dataset.playRadio);
  } else if (target.dataset.favRadio) {
    const id = Number(target.dataset.favRadio);
    const isFav = !state.favoritesRadios.includes(id);
    state.favoritesRadios = isFav ? [...state.favoritesRadios, id] : state.favoritesRadios.filter((x) => x !== id);
    writeJson("atheer_favorites_radios", state.favoritesRadios);
    const radioName = target.dataset.radioName || "";
    target.classList.toggle("saved", isFav);
    target.setAttribute("aria-pressed", String(isFav));
    target.title = isFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة";
    target.setAttribute("aria-label", `${isFav ? "إزالة" : "إضافة"} ${radioName} ${isFav ? "من" : "إلى"} المفضلة`);
    swapButtonIcon(target, isFav ? ICONS.starFilled : ICONS.starEmpty);
    const favPillMeta = els.view.querySelector("[data-fav-radios] .meta");
    if (favPillMeta) favPillMeta.textContent = String(state.favoritesRadios.length);
    if (state.onlyFavoriteRadios) render();
    else if (state.activeTab === "home") refreshHomeRadioFavorites(els.view, state);
  } else if (target.dataset.openRewayah) {
    state.selectedRewayahKey = target.dataset.openRewayah;
    state.libraryStep = "reciters";
    render();
  } else if (target.dataset.openReciter) {
    state.selectedReciter = player.currentLibraryReciter(target.dataset.openReciter, target.dataset.moshaf);
    state.libraryStep = state.selectedReciter ? "suwar" : "reciters";
    render();
  } else if (target.hasAttribute("data-back-library")) {
    state.libraryStep = state.libraryStep === "suwar" ? "reciters" : "rewayat";
    render();
  } else if (target.dataset.favReciter) {
    const id = Number(target.dataset.favReciter);
    const isFav = !state.favoritesReciters.includes(id);
    state.favoritesReciters = isFav ? [...state.favoritesReciters, id] : state.favoritesReciters.filter((x) => x !== id);
    writeJson("atheer_favorites_reciters", state.favoritesReciters);
    const reciterName = target.dataset.reciterName || "";
    target.classList.toggle("saved", isFav);
    target.setAttribute("aria-pressed", String(isFav));
    target.title = isFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة";
    target.setAttribute("aria-label", `${isFav ? "إزالة" : "إضافة"} الشيخ ${reciterName} ${isFav ? "من" : "إلى"} المفضلة`);
    swapButtonIcon(target, isFav ? ICONS.starFilled : ICONS.starEmpty);
  } else if (target.dataset.playSurah) {
    player.playSurah(target.dataset.playSurah, target.dataset.reciter, target.dataset.moshaf);
  } else if (target.dataset.downloadSurah) {
    player.downloadSurah(target.dataset.downloadSurah, target.dataset.reciter, target.dataset.moshaf);
  } else if (target.dataset.deleteDownload) {
    if (confirm("هل تريد حذف هذا الملف الصوتي من جهازك؟")) {
      try {
        await deleteOfflineAudio(target.dataset.deleteDownload);
        await player.refreshDownloads();
        render();
      } catch (error) {
        console.error("[أثير] Could not delete the downloaded audio.", error);
        player.showPlaybackError(error, "تعذر حذف الملف المحفوظ. تحقق من مساحة التخزين ثم أعد المحاولة.");
      }
    }
  } else if (target.dataset.openDownloadRewayah) {
    state.selectedDownloadRewayah = target.dataset.openDownloadRewayah;
    state.downloadsStep = "reciters";
    render();
  } else if (target.dataset.openDownloadReciter) {
    state.selectedDownloadReciterId = target.dataset.openDownloadReciter;
    state.downloadsStep = "suwar";
    render();
  } else if (target.hasAttribute("data-back-downloads")) {
    state.downloadsStep = state.downloadsStep === "suwar" ? "reciters" : "rewayat";
    render();
  } else if (target.dataset.playDownload) {
    player.playDownloaded(target.dataset.playDownload);
  } else if (target.dataset.historyPlay) {
    player.playTrackRecord(state.progress[target.dataset.historyPlay]);
  }
});

els.tabs.forEach((tab) => {
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...els.tabs];
    const currentIndex = tabs.indexOf(tab);
    const direction = document.documentElement.dir === "rtl" ? -1 : 1;
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? direction : -direction) + tabs.length) % tabs.length;
    state.activeTab = tabs[nextIndex].dataset.tab;
    tabs[nextIndex].scrollIntoView({ block: "nearest", inline: "nearest" });
    render();
    tabs[nextIndex].focus();
  });
});

document.addEventListener("input", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  if (input.id === "radioSearch") {
    state.searches.radios = input.value;
    if (!updateViewResults(els.view, { announcementEl: els.viewAnnouncement, activeTab: state.activeTab, payload: buildRadiosResultsPayload(state, els.audio) })) render();
  } else if (input.id === "reciterSearch") {
    state.searches.reciters = input.value;
    if (!updateViewResults(els.view, { announcementEl: els.viewAnnouncement, activeTab: state.activeTab, payload: buildLibraryResultsPayload(state, els.audio) })) render();
  } else if (input.id === "surahSearch") {
    state.searches.suwar = input.value;
    if (!updateViewResults(els.view, { announcementEl: els.viewAnnouncement, activeTab: state.activeTab, payload: buildLibraryResultsPayload(state, els.audio) })) render();
  } else if (input.id === "downloadSearch") {
    state.searches.downloads = input.value;
    if (!updateViewResults(els.view, { announcementEl: els.viewAnnouncement, activeTab: state.activeTab, payload: buildDownloadsResultsPayload(state, els.audio) })) render();
  }
});

els.themeToggle.addEventListener("click", () => setTheme(state.theme === "dark" ? "light" : "dark"));

if ("serviceWorker" in navigator && import.meta.env?.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("[أثير] Offline app-shell caching is unavailable.", error);
    });
  });
}

window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);

setTheme(state.theme, { persist: false });
els.volume.value = String(state.volume);
syncRangeFill(els.volume);
syncRangeFill(els.seek);
els.speed.value = state.speed;
if (!state.themeManuallySet) {
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", (event) => {
    if (!state.themeManuallySet) setTheme(event.matches ? "light" : "dark", { persist: false });
  });
}

try {
  render();
} catch (err) {
  console.error("[أثير] initial render error:", err);
  setView(empty("حدث خطأ في العرض", "يرجى إعادة تحميل الصفحة."));
}
updateNetworkStatus();

function warmMetadataInBackground() {
  const warmup = () => {
    Promise.allSettled([fetchRadios(), fetchReciters()]).then(() => {
      applyPendingDeepLink();
      if (state.activeTab === "home") refreshHomeRadioFavorites(els.view, state);
    });
  };
  if (["radios", "library"].includes(state.activeTab) || state.pendingDeepLink?.reciterId || state.pendingDeepLink?.radioId) {
    warmup();
    return;
  }
  scheduleIdleTask(warmup, 2000);
}

player.refreshDownloads().catch((err) => {
  console.warn("[أثير] refreshDownloads failed:", err);
}).finally(() => {
  if (state.activeTab === "home") refreshHomeDownloads(els.view, state);
  else if (state.activeTab === "downloads") render();
  warmMetadataInBackground();
});
