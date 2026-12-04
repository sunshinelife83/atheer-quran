import assert from "node:assert/strict";
import test from "node:test";
import { SURAH_NAMES, adjacentSurahId, formatTime } from "../src/data/quran.js";
import { categorizeRadios, groupReciters, mergeRadioSources } from "../src/data/radios.js";
import { findProgressEntry, parseDeepLink, parseVolume } from "../src/state/store.js";

test("quran dataset has 114 surahs and adjacentSurahId navigates sparse lists", () => {
  assert.equal(SURAH_NAMES.length, 114);
  assert.equal(adjacentSurahId([1, 18, 112], 1, 1), 18);
  assert.equal(adjacentSurahId([112, 18, 1], 18, -1), 1);
  assert.equal(adjacentSurahId([1, 18, 112], 112, 1), 0);
  assert.equal(adjacentSurahId(null, 2, 1), 3);
  assert.equal(formatTime(Infinity), "00:00");
  assert.equal(formatTime(3665), "1:01:05");
});

test("radio source merging and categorization isolate curated and country stations", () => {
  const merged = mergeRadioSources([
    { id: 10, name: "إذاعة القرآن الكريم السعودية", url: "https://stream.example/sa" },
    { id: 11, name: "إذاعة قديمة", url: "https://stream.radiojar.com/8whg7ytv3v8uv" }
  ]);
  assert.equal(merged.some((r) => r.id === 11), false);
  const saudi = merged.find((r) => r.id === 10);
  assert.equal(saudi.country, "السعودية");

  const cats = categorizeRadios(merged);
  assert.ok(cats.countries.some((r) => r.id === 10));
  assert.ok(cats.haramain.some((r) => r.id === 900006));
});

test("groupReciters categorizes riwayat cleanly", () => {
  const grouped = groupReciters([
    { id: 1, name: "بكر", letter: "ب", moshaf: [{ id: 10, name: "حفص عن عاصم - مرتل" }] },
    { id: 2, name: "أحمد", letter: "أ", moshaf: [{ id: 20, name: "ورش عن نافع" }] }
  ]);
  assert.equal(grouped.hafs.reciters.length, 1);
  assert.equal(grouped.warsh.reciters.length, 1);
});

test("store helpers parse volumes, deep links, and legacy progress keys safely", () => {
  assert.equal(parseVolume("not-a-number", 0.8), 0.8);
  assert.equal(parseVolume("1.5", 0.8), 1);
  assert.equal(parseVolume("0", 0.8), 0);

  const link = parseDeepLink("?tab=library&reciter=102&surah=1");
  assert.deepEqual(link, { tab: "library", query: "", reciterId: 102, surahId: 1, radioId: 0 });
  assert.equal(parseDeepLink("?q=العفاسي").tab, "radios");

  const progress = { "7_1": { surahId: 1, timestamp: 12 }, "7_70_2": { surahId: 2, timestamp: 44 } };
  assert.equal(findProgressEntry(progress, 7, 70, 2).timestamp, 44);
  assert.equal(findProgressEntry(progress, 7, 70, 1).timestamp, 12);
});
