import { normalizeRadioUrl } from "../audio/radio-url.js";

export function safeExternalUrl(candidateUrl) {
  if (typeof candidateUrl !== "string") return "";
  try {
    const url = new URL(candidateUrl);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch (error) {
    if (error instanceof TypeError) return "";
    throw error;
  }
}

export function parseSurahList(surahList) {
  if (typeof surahList !== "string") return [];
  const surahIds = surahList.split(",")
    .map((candidateId) => (/^\d+$/.test(candidateId.trim()) ? Number(candidateId.trim()) : 0))
    .filter((surahId) => Number.isSafeInteger(surahId) && surahId >= 1 && surahId <= 114);
  return [...new Set(surahIds)];
}

function positiveId(candidateId) {
  if (typeof candidateId !== "number" && (typeof candidateId !== "string" || !/^\d+$/.test(candidateId.trim()))) return 0;
  const id = Number(candidateId);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

function normalizeRadio(radio) {
  if (!radio || typeof radio !== "object" || typeof radio.name !== "string") return null;
  const name = radio.name.trim();
  const id = positiveId(radio.id);
  const url = safeExternalUrl(normalizeRadioUrl(radio.url));
  if (!name || !id || !url) return null;
  const record = {
    id,
    name,
    url,
    country: typeof radio.country === "string" ? radio.country.trim() : "",
    group: typeof radio.group === "string" ? radio.group.trim() : "",
    externalUrl: safeExternalUrl(radio.externalUrl),
    externalLabel: typeof radio.externalLabel === "string" ? radio.externalLabel.trim() : "",
    mediaType: typeof radio.mediaType === "string" ? radio.mediaType.trim() : ""
  };
  const sourceUrl = safeExternalUrl(radio.sourceUrl);
  if (sourceUrl) record.sourceUrl = sourceUrl;
  return record;
}

function normalizeEdition(edition) {
  if (!edition || typeof edition !== "object" || typeof edition.name !== "string"
    || typeof edition.surah_list !== "string") return null;
  const name = edition.name.trim();
  const id = positiveId(edition.id);
  const server = safeExternalUrl(edition.server);
  const uniqueIds = parseSurahList(edition.surah_list);
  if (!name || !id || !server || !uniqueIds.length) return null;
  return { id, name, server, surah_list: uniqueIds.join(","), surah_total: uniqueIds.length };
}

function normalizeReciter(reciter) {
  if (!reciter || typeof reciter !== "object" || typeof reciter.name !== "string"
    || !Array.isArray(reciter.moshaf)) return null;
  const name = reciter.name.trim();
  const id = positiveId(reciter.id);
  const moshaf = reciter.moshaf.map(normalizeEdition).filter(Boolean);
  return name && id && moshaf.length
    ? { id, name, letter: typeof reciter.letter === "string" ? reciter.letter.trim() : "", moshaf }
    : null;
}

export function normalizeRadioMetadata(records) {
  if (!Array.isArray(records)) throw new TypeError("Radio metadata must be an array");
  return records.map(normalizeRadio).filter(Boolean);
}

export function normalizeReciterMetadata(records) {
  if (!Array.isArray(records)) throw new TypeError("Reciter metadata must be an array");
  return records.map(normalizeReciter).filter(Boolean);
}
