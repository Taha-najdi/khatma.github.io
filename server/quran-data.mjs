/**
 * Server-side access to the bundled, verified Quran dataset.
 * Used to validate page/surah/ayah references and to generate accurate
 * Khatma parts (Juz, Hizb, Surah and daily page portions).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(resolve(__dirname, '../src/data/quran.json'), 'utf8'));

export const TOTAL_PAGES = 604;
export const TOTAL_JUZ = 30;
export const TOTAL_HIZB = 60;
export const TOTAL_SURAHS = 114;

const surahByNumber = new Map(data.surahs.map((s) => [s.number, s]));

export function getSurah(number) {
  return surahByNumber.get(number) || null;
}

export function isValidReference(surahNumber, ayahNumber, pageNumber) {
  const s = surahByNumber.get(surahNumber);
  if (!s) return false;
  if (!Number.isInteger(ayahNumber) || ayahNumber < 1 || ayahNumber > s.ayahCount) return false;
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > TOTAL_PAGES) return false;
  return true;
}

/**
 * Build the canonical list of parts for a khatma.
 * - daily : N day parts whose page ranges split the 604-page Mushaf evenly
 * - juz   : the 30 canonical Juz (Madani Mushaf page boundaries)
 * - hizb  : the 60 canonical Hizb
 * - surah : the 114 Surahs with their Mushaf page ranges
 */
export function buildParts(kind, durationDays) {
  const parts = [];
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
    for (let j = 1; j <= TOTAL_JUZ; j++) {
      parts.push({
        partIndex: j,
        kind,
        juzNumber: j,
        hizbNumber: null,
        surahNumber: null,
        dayNumber: null,
        startPage: data.juzStartPage[j - 1],
        endPage: j < TOTAL_JUZ ? data.juzStartPage[j] - 1 : TOTAL_PAGES,
      });
    }
  } else if (kind === 'hizb') {
    for (let h = 1; h <= TOTAL_HIZB; h++) {
      parts.push({
        partIndex: h,
        kind,
        juzNumber: null,
        hizbNumber: h,
        surahNumber: null,
        dayNumber: null,
        startPage: data.hizbStartPage[h - 1],
        endPage: h < TOTAL_HIZB ? data.hizbStartPage[h] - 1 : TOTAL_PAGES,
      });
    }
  } else if (kind === 'surah') {
    for (const s of data.surahs) {
      parts.push({
        partIndex: s.number,
        kind,
        juzNumber: s.startJuz,
        hizbNumber: null,
        surahNumber: s.number,
        dayNumber: null,
        startPage: s.startPage,
        endPage: s.endPage,
      });
    }
  } else {
    throw new Error(`Unknown division mode: ${kind}`);
  }
  // Sanity: contiguous coverage and valid page bounds.
  let expectedStart = 1;
  for (const p of parts) {
    // Surah parts may share pages with the previous surah; everything else must be contiguous.
    if (kind !== 'surah' && p.startPage !== expectedStart) {
      throw new Error(`Division ${kind} is not contiguous at part ${p.partIndex}`);
    }
    if (p.startPage < 1 || p.endPage > TOTAL_PAGES || p.startPage > p.endPage) {
      throw new Error(`Invalid page range for ${kind} part ${p.partIndex}`);
    }
    expectedStart = p.endPage + 1;
  }
  if (kind !== 'surah' && expectedStart !== TOTAL_PAGES + 1) {
    throw new Error(`Division ${kind} does not cover the whole Mushaf`);
  }
  return parts;
}

export function partsPerDay(divisionMode, totalParts, durationDays) {
  return divisionMode === 'daily' ? 1 : Math.ceil(totalParts / durationDays);
}

export const quranMeta = { surahCount: TOTAL_SURAHS, juzCount: TOTAL_JUZ, pageCount: TOTAL_PAGES };
