import { normalizeArabic } from "./quran.js";

export const FALLBACK_RADIOS = [
  { id: 2, name: "تفسير القرآن الكريم", url: "https://quraan.us:7010/;" },
  { id: 3, name: "عبد الباسط عبد الصمد", url: "https://server7.mp3quran.net/basit/001.mp3" },
  { id: 4, name: "محمود خليل الحصري", url: "https://server13.mp3quran.net/husr/001.mp3" },
  { id: 5, name: "تكبيرات وذكر", url: "https://stream.radiojar.com/00yp8vy7m4zuv" }
];

export const CURATED_RADIOS = [
  { id: 900001, name: "إذاعة القرآن الكريم من الجزائر", country: "الجزائر", url: "https://webradio1.tda.dz:8001/Coran_64K.mp3", sourceUrl: "https://radioalgerie.dz/player/fr/content/radio-coran" },
  { id: 900002, name: "إذاعة الزيتونة للقرآن الكريم", country: "تونس", url: "https://radio.radiotunisienne.tn/radiozaitouna", sourceUrl: "https://www.radiozaitouna.tn/" },
  { id: 900003, name: "إذاعة القرآن الكريم من نابلس", country: "فلسطين", url: "https://quran-radio.org:8899/;?type=http&nocache=29", sourceUrl: "https://quran-radio.com/" },
  { id: 900004, name: "إذاعة القرآن الكريم من القاهرة", country: "مصر", url: "https://stream.radiojar.com/8s5u5tpdtwzuv", sourceUrl: "https://misrquran.gov.eg/" },
  { id: 900005, name: "إذاعة القرآن الكريم من الشارقة", country: "الإمارات", url: "https://l3.itworkscdn.net/smcquranlive/quranradiolive/icecast.audio", sourceUrl: "https://t.me/shjquran" },
  { id: 900006, name: "قناة القرآن الكريم من مكة المكرمة", group: "haramain", externalUrl: "https://www.youtube.com/@saudiqurantv/live", externalLabel: "شاهد البث", mediaType: "video" },
  { id: 900007, name: "قناة السنة النبوية من المدينة المنورة", group: "haramain", externalUrl: "https://www.youtube.com/user/SaudiSunnahTv/live", externalLabel: "شاهد البث", mediaType: "video" }
];

export function mergeRadioSources(radios) {
  const oldCairoStream = "stream.radiojar.com/8whg7ytv3v8uv";
  const curatedIds = new Set(CURATED_RADIOS.map((radio) => radio.id));
  const knownCuratedNames = new Set(CURATED_RADIOS.map((radio) => normalizeArabic(radio.name)));
  const existing = (Array.isArray(radios) ? radios : [])
    .filter((radio) => !curatedIds.has(Number(radio.id)))
    .filter((radio) => !String(radio.url || "").includes(oldCairoStream))
    .filter((radio) => !knownCuratedNames.has(normalizeArabic(radio.name)))
    .map((radio) => {
      const isSaudiQuranRadio = /القرآن الكريم.*السعودية|السعودية.*القرآن الكريم|saudi.*quran/i.test(radio.name || "");
      return isSaudiQuranRadio ? { ...radio, country: "السعودية" } : radio;
    });
  return [...existing, ...CURATED_RADIOS];
}

export function categorizeRadios(radios) {
  const result = { all: [], reciters: [], tafsir: [], lessons: [], general: [], countries: [], haramain: [] };
  const tafsir = ["تفسير", "علوم", "فتاوى", "شرح", "دروس", "محاضرات", "التجويد", "تعليم"];
  const lessons = ["قصص", "سيرة", "الصحابة", "الأنبياء", "التاريخ", "موعظة", "خطب"];
  const general = ["تكبيرات", "أذكار", "دعاء", "المنوعات", "عام", "مختارات"];
  (Array.isArray(radios) ? radios : []).forEach((radio) => {
    const name = radio.name || "";
    result.all.push(radio);
    if (radio.group === "haramain") result.haramain.push(radio);
    else if (radio.country) result.countries.push(radio);
    else if (tafsir.some((word) => name.includes(word))) result.tafsir.push(radio);
    else if (lessons.some((word) => name.includes(word))) result.lessons.push(radio);
    else if (general.some((word) => name.includes(word))) result.general.push(radio);
    else result.reciters.push(radio);
  });
  return result;
}

export function groupReciters(reciters) {
  const standards = [
    { key: "hafs", name: "رواية حفص عن عاصم", words: ["حفص عن عاصم", "حفص", "المرتل", "المعلم"] },
    { key: "warsh", name: "رواية ورش عن نافع", words: ["ورش عن نافع", "ورش"] },
    { key: "douri", name: "رواية الدوري عن أبي عمرو", words: ["الدوري عن أبي عمرو", "الدوري", "الدورى"] },
    { key: "qaloon", name: "رواية قالون عن نافع", words: ["قالون عن نافع", "قالون"] },
    { key: "shobah", name: "رواية شعبة عن عاصم", words: ["شعبة عن عاصم", "شعبة"] },
    { key: "khalaf", name: "رواية خلف عن حمزة", words: ["خلف عن حمزة", "خلف"] },
    { key: "bazzi", name: "رواية البزي عن ابن كثير", words: ["البزي عن ابن كثير", "البزي"] },
    { key: "qunbul", name: "رواية قنبل عن ابن كثير", words: ["قنبل عن ابن كثير", "قنبل"] },
    { key: "susi", name: "رواية السوسي عن أبي عمرو", words: ["السوسي عن أبي عمرو", "السوسي"] }
  ];
  const groups = {};
  (Array.isArray(reciters) ? reciters : []).forEach((reciter) => {
    (reciter.moshaf || []).forEach((moshaf) => {
      const label = normalizeArabic(moshaf.name);
      let selected = standards.find((item) => item.words.some((word) => label.includes(normalizeArabic(word))));
      if (!selected) selected = { key: "other", name: "روايات وقراءات أخرى" };
      groups[selected.key] ||= { riwayahName: selected.name, reciters: [] };
      groups[selected.key].reciters.push({
        reciterId: reciter.id,
        reciterName: reciter.name,
        letter: reciter.letter,
        moshaf
      });
    });
  });
  Object.values(groups).forEach((group) => group.reciters.sort((a, b) => a.reciterName.localeCompare(b.reciterName, "ar")));
  return groups;
}
