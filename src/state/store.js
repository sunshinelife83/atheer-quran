export const VALID_TABS = new Set(["home", "radios", "library", "downloads", "history", "settings"]);

let storageFailureReported = false;
let storageFailureCallback = () => {};

export function onStorageFailure(callback) {
  storageFailureCallback = typeof callback === "function" ? callback : () => {};
}

function reportStorageFailure(error) {
  storageFailureCallback(error);
  if (storageFailureReported) return;
  storageFailureReported = true;
  console.warn("[أثير] Browser storage is unavailable; preferences and listening history may not persist.", error);
}

export function readStorage(key, fallback = null) {
  try {
    return globalThis.localStorage?.getItem(key) ?? fallback;
  } catch (error) {
    reportStorageFailure(error);
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch (error) {
    reportStorageFailure(error);
    return false;
  }
}

export function readJson(key, fallback) {
  const raw = readStorage(key);
  if (!raw) return fallback;
  try {
    const stored = JSON.parse(raw);
    const validShape = Array.isArray(fallback)
      ? Array.isArray(stored)
      : stored !== null && typeof stored === "object" && !Array.isArray(stored);
    if (validShape) return stored;
    console.warn(`[أثير] Ignoring malformed local data for "${key}".`);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.warn(`[أثير] Ignoring malformed local data for "${key}".`, error);
  }
  return fallback;
}

export function writeJson(key, value) {
  writeStorage(key, JSON.stringify(value));
}

export function scheduleIdleTask(task, timeout = 1200) {
  if (typeof globalThis.requestIdleCallback === "function") {
    globalThis.requestIdleCallback(() => task(), { timeout });
    return;
  }
  setTimeout(task, 50);
}

export function parseVolume(raw, fallback = 0.8) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, num));
}

export function makeTrackKey(reciterId, moshafId, surahId) {
  return `${reciterId}_${moshafId || 0}_${surahId}`;
}

export function findProgressEntry(progress, reciterId, moshafId, surahId) {
  if (!progress || typeof progress !== "object") return null;
  return progress[makeTrackKey(reciterId, moshafId, surahId)]
    || progress[`${reciterId}_${surahId}`]
    || null;
}

export function getLatestProgress(progress) {
  return Object.values(progress || {}).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))[0] || null;
}

export function downloadedSizeMb(downloaded) {
  return (downloaded || []).reduce((sum, item) => sum + (parseFloat(item.fileSize) || 0), 0);
}

export function buildDownloadTree(downloaded) {
  const tree = {};
  (downloaded || []).forEach((item) => {
    tree[item.riwayahName] ||= {};
    tree[item.riwayahName][item.reciterId] ||= { reciterName: item.reciterName, tracks: [] };
    tree[item.riwayahName][item.reciterId].tracks.push(item);
  });
  Object.values(tree).forEach((reciters) =>
    Object.values(reciters).forEach((reciter) => reciter.tracks.sort((a, b) => a.surahId - b.surahId))
  );
  return tree;
}

export function parseDeepLink(search = "") {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  const query = params.get("q") || "";
  return {
    tab: VALID_TABS.has(tab) ? tab : (query ? "radios" : ""),
    query,
    reciterId: Number(params.get("reciter")) || 0,
    surahId: Number(params.get("surah")) || 0,
    radioId: Number(params.get("radio")) || 0
  };
}

export function createInitialState() {
  const storedTheme = readStorage("atheer_theme");
  const hasSavedTheme = storedTheme === "light" || storedTheme === "dark";
  const prefersLight = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches;
  const initialTheme = hasSavedTheme ? storedTheme : (prefersLight ? "light" : "dark");
  const savedTab = readStorage("atheer_last_tab");

  return {
    theme: initialTheme,
    themeManuallySet: hasSavedTheme,
    activeTab: VALID_TABS.has(savedTab) ? savedTab : "home",
    radioCategory: "all",
    radioCountry: "all",
    onlyFavoriteRadios: false,
    radios: [],
    radiosById: new Map(),
    categorizedRadios: {},
    reciters: [],
    groupedRewayat: {},
    libraryStep: "rewayat",
    selectedRewayahKey: "",
    selectedReciter: null,
    downloaded: [],
    downloadStatus: "loading",
    downloadsStep: "rewayat",
    selectedDownloadRewayah: "",
    selectedDownloadReciterId: null,
    currentAudio: null,
    activeTrackKey: "",
    activeDownloadId: "",
    downloadSuccessId: "",
    activeBlobUrl: "",
    sleepTimerId: null,
    repeatOne: false,
    autoNext: readStorage("atheer_auto_next") === "true",
    playerExpanded: false,
    volume: parseVolume(readStorage("atheer_volume", "0.8"), 0.8),
    speed: ["0.75", "1", "1.25", "1.5", "2"].includes(readStorage("atheer_speed", "1")) ? readStorage("atheer_speed", "1") : "1",
    searches: { radios: "", reciters: "", suwar: "", downloads: "" },
    favoritesRadios: readJson("atheer_favorites_radios", []),
    favoritesReciters: readJson("atheer_favorites_reciters", []),
    progress: readJson("atheer_local_progress", {}),
    downloadingIds: new Set(),
    playerMinimized: false,
    pendingDeepLink: typeof window !== "undefined" ? parseDeepLink(window.location.search) : null
  };
}
