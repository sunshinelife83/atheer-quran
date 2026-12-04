import { normalizeRadioMetadata, normalizeReciterMetadata } from "../api/metadata.js";
import { CACHE_SECONDS } from "./cache.js";

export const API_BASE = "https://www.mp3quran.net/api/v3";
const SURAH_INFO_URL = "https://api.alquran.cloud/v1/surah";
const UPSTREAM_TIMEOUT_MS = 8000;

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

export async function loadSurahs() {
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
}

export async function loadReciters() {
  const data = await fetchJson(`${API_BASE}/reciters?language=ar`);
  const normalized = normalizeReciterMetadata(data.reciters || []);
  const unique = new Map();
  for (const item of normalized) {
    const existing = unique.get(item.id);
    if (!existing) {
      unique.set(item.id, { ...item, moshaf: [...item.moshaf] });
    } else {
      const editions = new Set(existing.moshaf.map((moshaf) => moshaf.id));
      existing.moshaf.push(...item.moshaf.filter((moshaf) => !editions.has(moshaf.id)));
    }
  }
  return [...unique.values()];
}

export async function loadRadios() {
  const data = await fetchJson(`${API_BASE}/radios?language=ar`);
  const normalized = normalizeRadioMetadata(data.radios || []);
  const unique = new Map();
  for (const item of normalized) {
    if (!unique.has(item.id)) unique.set(item.id, item);
  }
  return [...unique.values()];
}
