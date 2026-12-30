/**
 * Fetches the verified Quran text (Uthmani script, Hafs) and metadata from
 * api.alquran.cloud (Tanzil.net dataset, globally recognised and verified) and
 * writes src/data/quran.json.
 *
 * The Arabic Quran text is never generated, paraphrased or modified here.
 * Only the leading Basmala prefix that the Tanzil dataset attaches to the first
 * ayah of each surah (except Al-Fatiha and At-Tawbah) is kept separately in
 * `basmala` for display as a surah header, exactly as printed in the Mushaf.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../src/data/quran.json');
const API = 'https://api.alquran.cloud/v1';

async function get(path) {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  const json = await res.json();
  if (json.code !== 200) throw new Error(`API error for ${path}: ${JSON.stringify(json)}`);
  return json.data;
}

const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

function stripBom(s) {
  return s.replace(/^\uFEFF/, '');
}

function stripLeadingBasmala(text) {
  const clean = stripBom(text).trim();
  // Remove all Arabic diacritics/tatweel for a tolerant comparison of the prefix.
  const skeleton = (s) => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
  const target = skeleton(BASMALA);
  if (!skeleton(clean).startsWith(target)) return { basmala: false, text: clean };
  // Walk the original string until we've consumed the basmala letters.
  let consumed = 0;
  let i = 0;
  const isMark = (ch) => /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/.test(ch);
  while (i < clean.length && consumed < target.length) {
    const ch = clean[i];
    if (!isMark(ch)) consumed++;
    i++;
  }
  // Consume the end-of-word vowel marks belonging to the last Basmala letter.
  while (i < clean.length && isMark(clean[i])) i++;
  const rest = clean.slice(i).replace(/^[\s\u06E5\u06E6]+/, '').trim();
  return { basmala: true, text: rest || clean };
}

async function main() {
  console.log('Downloading Quran metadata and text…');
  const [meta, uthmani, clean] = await Promise.all([
    get('/meta'),
    get('/quran/quran-uthmani'),
    get('/quran/quran-simple-clean'),
  ]);

  if (uthmani.surahs.length !== 114) throw new Error('Expected 114 surahs');
  if (clean.surahs.length !== 114) throw new Error('Expected 114 surahs (clean)');

  const metaByNumber = new Map(meta.surahs.references.map((s) => [s.number, s]));
  const surahs = [];
  const ayahs = [];
  let total = 0;

  for (let i = 0; i < 114; i++) {
    const su = uthmani.surahs[i];
    const suClean = clean.surahs[i];
    const m = metaByNumber.get(su.number);
    if (su.ayahs.length !== m.numberOfAyahs) {
      throw new Error(`Ayah count mismatch for surah ${su.number}`);
    }
    const pages = su.ayahs.map((a) => a.page);
    for (let k = 0; k < su.ayahs.length; k++) {
      const a = su.ayahs[k];
      const c = suClean.ayahs[k];
      let text = stripBom(a.text).trim();
      let basmala = false;
      if (k === 0 && su.number !== 1 && su.number !== 9) {
        const r = stripLeadingBasmala(text);
        text = r.text;
        basmala = r.basmala;
      }
      ayahs.push({
        s: su.number,
        a: a.numberInSurah,
        n: a.number,
        j: a.juz,
        p: a.page,
        q: a.hizbQuarter,
        t: text,
        c: stripBom(c.text).trim(),
        ...(basmala ? { b: 1 } : {}),
        ...(a.sajda ? { d: 1 } : {}),
      });
    }
    total += su.ayahs.length;
    const fullName = (m.name || su.name).trim();
    const simpleName = fullName
      .replace(/^سُورَةُ\s*/, '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/ٱ/g, 'ا')
      .trim();
    surahs.push({
      number: su.number,
      name: simpleName,
      fullName,
      englishName: m.englishName,
      englishNameTranslation: m.englishNameTranslation,
      revelationType: m.revelationType,
      ayahCount: su.ayahs.length,
      startPage: Math.min(...pages),
      endPage: Math.max(...pages),
      startJuz: su.ayahs[0].juz,
    });
  }

  if (ayahs.length !== 6236) throw new Error(`Expected 6236 ayahs, got ${ayahs.length}`);

  // Juz start pages (1..30) and Hizb start pages (1..60), derived from the ayah metadata.
  const juzStartPage = [];
  for (let j = 1; j <= 30; j++) {
    const first = ayahs.find((a) => a.j === j);
    if (!first) throw new Error(`Juz ${j} missing`);
    juzStartPage.push(first.p);
  }
  const hizbStartPage = [];
  for (let h = 1; h <= 60; h++) {
    const first = ayahs.find((a) => Math.ceil(a.q / 4) === h);
    if (!first) throw new Error(`Hizb ${h} missing`);
    hizbStartPage.push(first.p);
  }

  // Sanity checks against well-known facts of the Madani Mushaf.
  const checks = {
    'juz 30 starts on page 582': juzStartPage[29] === 582,
    'juz 2 starts on page 22': juzStartPage[1] === 22,
    'hizb 1 starts on page 1': hizbStartPage[0] === 1,
    'page 604 is the last page': Math.max(...ayahs.map((a) => a.p)) === 604,
    'Al-Baqara has 286 ayahs': surahs[1].ayahCount === 286,
    'Al-Fatiha starts with the Basmala': ayahs[0].t === BASMALA,
    'At-Tawbah does not start with the Basmala': !ayahs.find((a) => a.s === 9 && a.a === 1).b,
  };
  for (const [label, ok] of Object.entries(checks)) {
    if (!ok) throw new Error(`Sanity check failed: ${label}`);
    console.log(`  ✓ ${label}`);
  }

  const out = {
    source: 'api.alquran.cloud — quran-uthmani (Tanzil Uthmani, Hafs) / quran-simple-clean',
    fetchedAt: new Date().toISOString(),
    basmala: BASMALA,
    surahs,
    juzStartPage,
    hizbStartPage,
    ayahs,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out), 'utf8');
  console.log(`Wrote ${OUT}: ${surahs.length} surahs, ${ayahs.length} ayahs, ${juzStartPage.length} juz, 604 pages.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
