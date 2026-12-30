import type { Lang } from '../lib/types';

/**
 * Verified Quran recitations (verse by verse, Hafs 'an 'Asim).
 *
 * Primary source: EveryAyah (https://everyayah.com) — free, public Quran audio
 * library where each ayah is a separate MP3 named `SSSAAA.mp3` (zero-padded
 * surah + ayah). Every directory below was probed (HTTP 206, audio/mpeg, CORS *)
 * for the first and last ayah of every surah (114 × 2 × 10 = 2,280 files).
 *
 * Fallback source: AlQuran Cloud CDN (https://cdn.islamic.network/quran/audio)
 * for the eight reciters whose verse-by-verse edition is published there.
 * Yasser Al-Dosari and Nasser Al-Qatami are only distributed verse by verse on
 * EveryAyah, so they intentionally have no fallback.
 *
 * No Quranic text is stored here — only reciter metadata and audio URLs.
 */

export interface Reciter {
  id: string;
  /** EveryAyah data directory (verse-by-verse MP3s). */
  dir: string;
  nameAr: string;
  nameEn: string;
  nameFr: string;
  /** Short Arabic monogram used inside the geometric medallion (no photos are bundled). */
  monogram: string;
  country: 'KW' | 'SA' | 'EG';
  style: 'murattal';
  /** Primary audio bitrate in kbps (EveryAyah directory). */
  bitrate: number;
  /** Optional fallback edition on cdn.islamic.network. */
  fallback?: { edition: string; bitrate: number };
}

export const RECITERS: Reciter[] = [
  {
    id: 'alafasy',
    dir: 'Alafasy_128kbps',
    nameAr: 'مشاري راشد العفاسي',
    nameEn: 'Mishary Rashid Alafasy',
    nameFr: 'Mishary Rachid Alafasy',
    monogram: 'م',
    country: 'KW',
    style: 'murattal',
    bitrate: 128,
    fallback: { edition: 'ar.alafasy', bitrate: 128 },
  },
  {
    id: 'sudais',
    dir: 'Abdurrahmaan_As-Sudais_192kbps',
    nameAr: 'عبد الرحمن السديس',
    nameEn: 'Abdul Rahman Al-Sudais',
    nameFr: 'Abdul Rahman Al-Soudais',
    monogram: 'ع',
    country: 'SA',
    style: 'murattal',
    bitrate: 192,
    fallback: { edition: 'ar.abdurrahmaansudais', bitrate: 192 },
  },
  {
    id: 'shuraim',
    dir: 'Saood_ash-Shuraym_128kbps',
    nameAr: 'سعود الشريم',
    nameEn: 'Saud Al-Shuraim',
    nameFr: 'Saoud Al-Chouraim',
    monogram: 'س',
    country: 'SA',
    style: 'murattal',
    bitrate: 128,
    fallback: { edition: 'ar.saoodshuraym', bitrate: 64 },
  },
  {
    id: 'maher',
    dir: 'MaherAlMuaiqly128kbps',
    nameAr: 'ماهر المعيقلي',
    nameEn: 'Maher Al-Muaiqly',
    nameFr: 'Maher Al-Mouaiqly',
    monogram: 'م',
    country: 'SA',
    style: 'murattal',
    bitrate: 128,
    fallback: { edition: 'ar.mahermuaiqly', bitrate: 128 },
  },
  {
    id: 'yasser',
    dir: 'Yasser_Ad-Dussary_128kbps',
    nameAr: 'ياسر الدوسري',
    nameEn: 'Yasser Al-Dosari',
    nameFr: 'Yasser Al-Dossari',
    monogram: 'ي',
    country: 'SA',
    style: 'murattal',
    bitrate: 128,
  },
  {
    id: 'abdulbasit',
    dir: 'Abdul_Basit_Murattal_192kbps',
    nameAr: 'عبد الباسط عبد الصمد',
    nameEn: 'Abdul Basit Abdus Samad',
    nameFr: 'Abdul Bassit Abdessamad',
    monogram: 'ع',
    country: 'EG',
    style: 'murattal',
    bitrate: 192,
    fallback: { edition: 'ar.abdulbasitmurattal', bitrate: 64 },
  },
  {
    id: 'husary',
    dir: 'Husary_128kbps',
    nameAr: 'محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary',
    nameFr: 'Mahmoud Khalil Al-Housari',
    monogram: 'م',
    country: 'EG',
    style: 'murattal',
    bitrate: 128,
    fallback: { edition: 'ar.husary', bitrate: 128 },
  },
  {
    id: 'minshawi',
    dir: 'Minshawy_Murattal_128kbps',
    nameAr: 'محمد صديق المنشاوي',
    nameEn: 'Muhammad Siddiq Al-Minshawi',
    nameFr: 'Mohamed Siddiq Al-Minshawi',
    monogram: 'م',
    country: 'EG',
    style: 'murattal',
    bitrate: 128,
    fallback: { edition: 'ar.minshawi', bitrate: 128 },
  },
  {
    id: 'rifai',
    dir: 'Hani_Rifai_192kbps',
    nameAr: 'هاني الرفاعي',
    nameEn: 'Hani Ar-Rifai',
    nameFr: 'Hani Ar-Rifai',
    monogram: 'ه',
    country: 'SA',
    style: 'murattal',
    bitrate: 192,
    fallback: { edition: 'ar.hanirifai', bitrate: 64 },
  },
  {
    id: 'qatami',
    dir: 'Nasser_Alqatami_128kbps',
    nameAr: 'ناصر القطامي',
    nameEn: 'Nasser Al-Qatami',
    nameFr: 'Nasser Al-Qatami',
    monogram: 'ن',
    country: 'SA',
    style: 'murattal',
    bitrate: 128,
  },
];

export const DEFAULT_RECITER_ID = 'alafasy';

export function reciterById(id: string | null | undefined): Reciter {
  return RECITERS.find((r) => r.id === id) || RECITERS[0];
}

export function reciterName(reciter: Reciter, lang: Lang): string {
  if (lang === 'ar') return reciter.nameAr;
  if (lang === 'fr') return reciter.nameFr;
  return reciter.nameEn;
}

export const AUDIO_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export type AudioSpeed = (typeof AUDIO_SPEEDS)[number];
export type RepeatMode = 'off' | 'verse' | 'surah';
export const REPEAT_MODES: RepeatMode[] = ['off', 'verse', 'surah'];

const pad3 = (n: number) => String(n).padStart(3, '0');

/** Primary verse-by-verse MP3 URL (EveryAyah). */
export function verseAudioUrl(reciter: Reciter, surah: number, ayah: number): string {
  return `https://everyayah.com/data/${reciter.dir}/${pad3(surah)}${pad3(ayah)}.mp3`;
}

/** Optional second source for the same ayah (AlQuran Cloud CDN). */
export function fallbackAudioUrl(reciter: Reciter, ayahNumber: number): string | null {
  if (!reciter.fallback) return null;
  return `https://cdn.islamic.network/quran/audio/${reciter.fallback.bitrate}/${reciter.fallback.edition}/${ayahNumber}.mp3`;
}

export const AUDIO_HOSTS = ['https://everyayah.com', 'https://cdn.islamic.network'] as const;
