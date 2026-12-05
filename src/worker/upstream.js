import { normalizeRadioMetadata, normalizeReciterMetadata, parseSurahList } from "../api/metadata.js";
import { CACHE_SECONDS } from "./cache.js";

export const API_BASE = "https://www.mp3quran.net/api/v3";
const SURAH_INFO_URL = "https://api.alquran.cloud/v1/surah";
const UPSTREAM_TIMEOUT_MS = 8000;
const ISOLATE_CACHE_TTL_MS = 5 * 60 * 1000;

// Key by fetch implementation so tests swapping globalThis.fetch never share stale isolate cache.
const isolateCaches = new WeakMap();

function getIsolateStore() {
  const fetchImpl = globalThis.fetch;
  if (typeof fetchImpl !== "function") return null;
  let store = isolateCaches.get(fetchImpl);
  if (!store) {
    store = new Map();
    isolateCaches.set(fetchImpl, store);
  }
  return store;
}

function cachedLoad(key, loader) {
  const store = getIsolateStore();
  if (!store) return loader();
  const entry = store.get(key);
  if (entry && entry.expiresAt > Date.now()) return entry.promise;
  const promise = loader().catch((error) => {
    store.delete(key);
    throw error;
  });
  store.set(key, { promise, expiresAt: Date.now() + ISOLATE_CACHE_TTL_MS });
  return promise;
}

export async function fetchJson(url) {
  const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) : undefined;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal,
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true }
  });
  if (!response.ok) throw new Error(`Metadata API returned ${response.status}`);
  return response.json();
}

export function loadSurahs() {
  return cachedLoad("surahs", async () => {
    const [source, info] = await Promise.all([
      fetchJson(`${API_BASE}/suwar?language=ar`),
      fetchJson(SURAH_INFO_URL)
    ]);
    const details = new Map((info.data || []).map((item) => [Number(item.number), item]));
    return (source.suwar || []).map((item) => {
      const verified = details.get(Number(item.id));
      return {
        ...item,
        id: Number(item.id),
        numberOfAyahs: Number(verified?.numberOfAyahs) || 0,
        revelationType: verified?.revelationType || "",
        name: String(item.name || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "").trim()
      };
    }).filter((item) => Number.isSafeInteger(item.id) && item.id >= 1 && item.id <= 114 && item.name && item.numberOfAyahs > 0);
  });
}

function attachSurahSet(moshaf) {
  return { ...moshaf, surahIdSet: new Set(parseSurahList(moshaf.surah_list)) };
}

export function loadReciters() {
  return cachedLoad("reciters", async () => {
    const data = await fetchJson(`${API_BASE}/reciters?language=ar`);
    const normalized = normalizeReciterMetadata(data.reciters || []);
    const unique = new Map();
    for (const item of normalized) {
      const existing = unique.get(item.id);
      if (!existing) {
        unique.set(item.id, { ...item, moshaf: item.moshaf.map(attachSurahSet) });
      } else {
        const editions = new Set(existing.moshaf.map((moshaf) => moshaf.id));
        existing.moshaf.push(...item.moshaf.filter((moshaf) => !editions.has(moshaf.id)).map(attachSurahSet));
      }
    }
    return [...unique.values()];
  });
}

export function loadRadios() {
  return cachedLoad("radios", async () => {
    const data = await fetchJson(`${API_BASE}/radios?language=ar`);
    const normalized = normalizeRadioMetadata(data.radios || []);
    const unique = new Map();
    for (const item of normalized) {
      if (!unique.has(item.id)) unique.set(item.id, item);
    }
    return [...unique.values()];
  });
}
