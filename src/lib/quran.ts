import type { DivisionMode, KhatmaPart, KhatmaStatusLike, Lang, PartDescriptor } from './types';
import { SURAHS, SURAH_BY_NUMBER, JUZ_START_PAGE, HIZB_START_PAGE, TOTAL_PAGES, type SurahMeta } from '../data/surahs';
import { fmtNum, todayStr, daysBetween, parseDate, toDateStr, addDaysStr } from './format';

export interface Ayah {
  /** surah number 1..114 */
  s: number;
  /** ayah number within the surah */
  a: number;
  /** global ayah number 1..6236 */
  n: number;
  /** juz 1..30 */
  j: number;
  /** page 1..604 */
  p: number;
  /** hizb quarter 1..240 */
  q: number;
  /** Uthmani text (without the Basmala prefix on the first ayah of a surah) */
  t: string;
  /** simple clean text used for search only */
  c: string;
  /** 1 when a Basmala header precedes this first ayah (all surahs except 1 and 9) */
  b?: number;
  /** 1 when the ayah is a sajda */
  d?: number;
}

export interface QuranData {
  source: string;
  fetchedAt: string;
  basmala: string;
  surahs: SurahMeta[];
  juzStartPage: number[];
  hizbStartPage: number[];
  ayahs: Ayah[];
}

interface QuranIndex {
  data: QuranData;
  ayahsBySurah: Ayah[][];
  ayahsByPage: Ayah[][];
  ayahsByJuz: Ayah[][];
  ayahByKey: Map<string, Ayah>;
  normalizedAyahs: string[];
  normalizedSurahs: string[][];
}

let index: QuranIndex | null = null;
let loading: Promise<QuranIndex> | null = null;

export function normalizeArabic(input: string): string {
  return (input || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱٲٳ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Lazily loads and indexes the verified Quran text. The chunk is only fetched when a reader/search needs it. */
export async function loadQuran(): Promise<QuranIndex> {
  if (index) return index;
  if (!loading) {
    loading = import('../data/quran.json').then((mod) => {
      const data = ((mod as unknown as { default?: QuranData }).default ?? mod) as QuranData;
      const ayahsBySurah: Ayah[][] = Array.from({ length: 115 }, () => []);
      const ayahsByPage: Ayah[][] = Array.from({ length: TOTAL_PAGES + 1 }, () => []);
      const ayahsByJuz: Ayah[][] = Array.from({ length: 31 }, () => []);
      const ayahByKey = new Map<string, Ayah>();
      const normalizedAyahs: string[] = new Array(data.ayahs.length);
      data.ayahs.forEach((a, i) => {
        ayahsBySurah[a.s].push(a);
        if (a.p >= 1 && a.p <= TOTAL_PAGES) ayahsByPage[a.p].push(a);
        if (a.j >= 1 && a.j <= 30) ayahsByJuz[a.j].push(a);
        ayahByKey.set(`${a.s}:${a.a}`, a);
        normalizedAyahs[i] = normalizeArabic(a.c || a.t);
      });
      const normalizedSurahs = SURAHS.map((s) => [
        normalizeArabic(s.name),
        normalizeArabic(s.fullName),
        normalizeArabic(s.englishName),
        normalizeArabic(s.meaning),
        normalizeArabic(s.frenchName),
        String(s.number),
      ]);
      index = { data, ayahsBySurah, ayahsByPage, ayahsByJuz, ayahByKey, normalizedAyahs, normalizedSurahs };
      return index;
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

export function isQuranLoaded(): boolean {
  return index !== null;
}

export function getQuranIndex(): QuranIndex | null {
  return index;
}

export function getPageAyahs(page: number): Ayah[] {
  return index?.ayahsByPage[page] ?? [];
}

export function getSurahAyahs(surah: number): Ayah[] {
  return index?.ayahsBySurah[surah] ?? [];
}

export function getJuzAyahs(juz: number): Ayah[] {
  return index?.ayahsByJuz[juz] ?? [];
}

export function getAyah(surah: number, ayah: number): Ayah | undefined {
  return index?.ayahByKey.get(`${surah}:${ayah}`);
}

export function getBasmala(): string {
  return index?.data.basmala ?? '';
}

export function juzOfPage(page: number): number {
  let j = 1;
  for (let i = 0; i < JUZ_START_PAGE.length; i++) {
    if (page >= JUZ_START_PAGE[i]) j = i + 1;
    else break;
  }
  return j;
}

export function juzPageRange(juz: number): { start: number; end: number } {
  const start = JUZ_START_PAGE[juz - 1] ?? 1;
  const end = juz < 30 ? (JUZ_START_PAGE[juz] ?? TOTAL_PAGES + 1) - 1 : TOTAL_PAGES;
  return { start, end };
}

export function hizbOfPage(page: number): number {
  let h = 1;
  for (let i = 0; i < HIZB_START_PAGE.length; i++) {
    if (page >= HIZB_START_PAGE[i]) h = i + 1;
    else break;
  }
  return h;
}

/* ───────────────────────── search ───────────────────────── */

export interface VerseHit {
  ayah: Ayah;
  score: number;
}

export interface SearchResults {
  surahs: SurahMeta[];
  verses: VerseHit[];
  totalVerses: number;
  query: string;
}

export function searchQuran(query: string): SearchResults {
  const norm = normalizeArabic(query);
  const empty: SearchResults = { surahs: [], verses: [], totalVerses: 0, query };
  if (!index || norm.length < 2) return empty;
  const tokens = norm.split(' ').filter(Boolean);

  const surahs = SURAHS.filter((s, i) => {
    const fields = [...index!.normalizedSurahs[i], `sourate ${i + 1}`, `surah ${i + 1}`];
    return tokens.every((tk) => fields.some((f) => f.includes(tk)));
  });

  const hits: VerseHit[] = [];
  for (let i = 0; i < index.data.ayahs.length; i++) {
    const hay = index.normalizedAyahs[i];
    let ok = true;
    for (const tk of tokens) {
      if (!hay.includes(tk)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    let score = 1;
    const phraseIdx = hay.indexOf(norm);
    if (phraseIdx === 0) score = 4;
    else if (phraseIdx > 0) score = hay[phraseIdx - 1] === ' ' ? 3 : 2;
    else if (tokens.every((tk) => hay.includes(` ${tk}`) || hay.startsWith(tk))) score = 2;
    hits.push({ ayah: index.data.ayahs[i], score });
  }
  hits.sort((a, b) => b.score - a.score || a.ayah.n - b.ayah.n);
  return { surahs, verses: hits.slice(0, 80), totalVerses: hits.length, query };
}

/** Aligns normalized query tokens with the original clean text for highlighting. */
export function highlightSegments(cleanText: string, query: string): Array<{ text: string; hit: boolean }> {
  const tokens = normalizeArabic(query).split(' ').filter((tk) => tk.length >= 2);
  if (!tokens.length) return [{ text: cleanText, hit: false }];
  // Build normalized text while keeping a map from normalized index → original index.
  const map: number[] = [];
  let norm = '';
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const n = normalizeArabic(ch);
    if (n === '' && /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640ء]/.test(ch)) continue;
    if (n === ' ') {
      if (norm.endsWith(' ') || norm === '') continue;
    }
    for (let k = 0; k < n.length; k++) map.push(i);
    norm += n;
  }
  const ranges: Array<[number, number]> = [];
  for (const tk of tokens) {
    let from = 0;
    while (from <= norm.length - tk.length) {
      const idx = norm.indexOf(tk, from);
      if (idx < 0) break;
      const startOrig = map[idx];
      const endNorm = idx + tk.length - 1;
      const endOrig = (map[endNorm] ?? cleanText.length - 1) + 1;
      ranges.push([startOrig, endOrig]);
      from = idx + tk.length;
    }
  }
  if (!ranges.length) return [{ text: cleanText, hit: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  const out: Array<{ text: string; hit: boolean }> = [];
  let pos = 0;
  for (const [s, e] of merged) {
    if (s > pos) out.push({ text: cleanText.slice(pos, s), hit: false });
    out.push({ text: cleanText.slice(s, e), hit: true });
    pos = e;
  }
  if (pos < cleanText.length) out.push({ text: cleanText.slice(pos), hit: false });
  return out;
}

/* ───────────────────────── khatma plan helpers ───────────────────────── */

/**
 * Mirrors server/quran-data.mjs buildParts() so the creation form can preview the
 * exact plan the server will generate.
 */
export function buildPartsClient(kind: DivisionMode, durationDays: number): PartDescriptor[] {
  const parts: PartDescriptor[] = [];
  if (kind === 'daily') {
    const n = durationDays;
    for (let i = 1; i <= n; i++) {
      parts.push({
        partIndex: i,
        kind,
        juzNumber: null,
        hizbNumber: null,
        surahNumber: null,
        dayNumber: i,
        startPage: Math.floor(((i - 1) * TOTAL_PAGES) / n) + 1,
        endPage: Math.floor((i * TOTAL_PAGES) / n),
      });
    }
  } else if (kind === 'juz') {
    for (let j = 1; j <= 30; j++) {
      parts.push({
        partIndex: j,
        kind,
        juzNumber: j,
        hizbNumber: null,
        surahNumber: null,
        dayNumber: null,
        startPage: JUZ_START_PAGE[j - 1],
        endPage: j < 30 ? JUZ_START_PAGE[j] - 1 : TOTAL_PAGES,
      });
    }
  } else if (kind === 'hizb') {
    for (let h = 1; h <= 60; h++) {
      parts.push({
        partIndex: h,
        kind,
        juzNumber: null,
        hizbNumber: h,
        surahNumber: null,
        dayNumber: null,
        startPage: HIZB_START_PAGE[h - 1],
        endPage: h < 60 ? HIZB_START_PAGE[h] - 1 : TOTAL_PAGES,
      });
    }
  } else {
    const surahs = Object.values(SURAH_BY_NUMBER).sort((a, b) => a.number - b.number);
    for (const s of surahs) {
      parts.push({
        partIndex: s.number,
        kind: 'surah',
        juzNumber: s.startJuz,
        hizbNumber: null,
        surahNumber: s.number,
        dayNumber: null,
        startPage: s.startPage,
        endPage: s.endPage,
      });
    }
  }
  return parts;
}

export function partPages(part: { startPage: number; endPage: number }): number {
  return Math.max(0, part.endPage - part.startPage + 1);
}

export function partDescriptorOf(p: KhatmaPart | PartDescriptor): PartDescriptor {
  return {
    partIndex: p.partIndex,
    kind: p.kind,
    juzNumber: p.juzNumber ?? null,
    hizbNumber: p.hizbNumber ?? null,
    surahNumber: p.surahNumber ?? null,
    dayNumber: p.dayNumber ?? null,
    startPage: p.startPage,
    endPage: p.endPage,
  };
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Localised label for a khatma part, e.g. "الجزء ٣" / "Juz 3" / "Surah Al-Baqara". */
export function partLabel(part: PartDescriptor | KhatmaPart, lang: Lang, t: Translate): string {
  switch (part.kind) {
    case 'juz':
      return t('khatma.label.juz', { n: fmtNum(part.juzNumber ?? part.partIndex, lang) });
    case 'hizb':
      return t('khatma.label.hizb', { n: fmtNum(part.hizbNumber ?? part.partIndex, lang) });
    case 'daily':
      return t('khatma.label.day', { n: fmtNum(part.dayNumber ?? part.partIndex, lang) });
    case 'surah': {
      const meta = SURAH_BY_NUMBER[part.surahNumber ?? part.partIndex];
      const name = meta
        ? lang === 'ar'
          ? meta.name
          : lang === 'fr'
            ? meta.frenchName
            : meta.englishName
        : String(part.surahNumber ?? part.partIndex);
      return t('khatma.label.surah', { name });
    }
    default:
      return `#${part.partIndex}`;
  }
}

export type KhatmaStatus = KhatmaStatusLike;

export interface DayInfo {
  /** 1-based day number relative to startDate (can be < 1 or > total) */
  day: number;
  total: number;
  status: KhatmaStatus;
  /** days remaining including today (0 when ended) */
  daysLeft: number;
}

export function khatmaDayInfo(
  khatma: { startDate: string; durationDays: number; completedAt?: string | null },
  today: string = todayStr()
): DayInfo {
  const day = daysBetween(khatma.startDate, today) + 1;
  const total = khatma.durationDays;
  let status: KhatmaStatus = 'active';
  if (khatma.completedAt) status = 'completed';
  else if (day < 1) status = 'upcoming';
  else if (day > total) status = 'ended';
  return { day, total, status, daysLeft: Math.max(0, total - Math.max(day, 1) + 1) };
}

export function expectedEndDate(startDate: string, durationDays: number): string {
  return addDaysStr(startDate, Math.max(0, durationDays - 1));
}

/** Which day (1..durationDays) a part is scheduled for. */
export function scheduledDay(part: { kind: DivisionMode; partIndex: number; dayNumber?: number | null }, durationDays: number, totalParts: number): number {
  if (part.kind === 'daily') return part.dayNumber ?? part.partIndex;
  if (totalParts <= 0) return 1;
  return Math.min(durationDays, Math.max(1, Math.ceil((part.partIndex * durationDays) / totalParts)));
}

/** Parts scheduled for a given khatma day. */
export function partsForDay<T extends { kind: DivisionMode; partIndex: number; dayNumber?: number | null }>(
  parts: T[],
  durationDays: number,
  day: number
): T[] {
  if (day < 1 || day > durationDays) return [];
  return parts.filter((p) => scheduledDay(p, durationDays, parts.length) === day);
}

/** Average daily pages for a khatma plan. */
export function avgPagesPerDay(durationDays: number): number {
  return Math.round((TOTAL_PAGES / durationDays) * 10) / 10;
}

/** Human friendly date label for an upcoming/active state. */
export function formatDayRange(start: string, end: string): string {
  const s = parseDate(start);
  const e = parseDate(end);
  return `${toDateStr(s)} → ${toDateStr(e)}`;
}

export const AUDIO_BASE = 'https://cdn.islamic.network/quran/audio/128/ar.alafasy';
export function ayahAudioUrl(globalAyahNumber: number): string {
  return `${AUDIO_BASE}/${globalAyahNumber}.mp3`;
}

export function surahOf(number: number): SurahMeta | undefined {
  return SURAH_BY_NUMBER[number];
}
