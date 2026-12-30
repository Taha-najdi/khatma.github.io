/**
 * Generates the canonical Quran-division reference data used by the Supabase
 * backend from the verified bundled dataset (src/data/quran.json):
 *   - 30 Juz (Madani Mushaf page boundaries)
 *   - 60 Hizb
 *   - 114 Surahs (page range + starting Juz)
 *
 * Outputs:
 *   - supabase/seed.sql  (idempotent upserts, for `supabase db reset` / psql)
 *   - injects the same INSERT block into supabase/migrations/0002_rpc.sql
 *     between the SEED markers so applying the migrations alone is enough.
 *
 * Run: npm run seed:supabase
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

export function buildDivisionRows() {
  const data = JSON.parse(readFileSync(resolve(root, 'src/data/quran.json'), 'utf8'));
  const rows = [];
  for (let j = 1; j <= 30; j++) {
    rows.push({
      kind: 'juz',
      idx: j,
      juz: j,
      surah: null,
      start: data.juzStartPage[j - 1],
      end: j < 30 ? data.juzStartPage[j] - 1 : 604,
    });
  }
  for (let h = 1; h <= 60; h++) {
    rows.push({
      kind: 'hizb',
      idx: h,
      juz: null,
      surah: null,
      start: data.hizbStartPage[h - 1],
      end: h < 60 ? data.hizbStartPage[h] - 1 : 604,
    });
  }
  for (const s of data.surahs) {
    rows.push({
      kind: 'surah',
      idx: s.number,
      juz: s.startJuz,
      surah: s.number,
      start: s.startPage,
      end: s.endPage,
    });
  }
  return rows;
}

export function buildDivisionSql(rows) {
  const values = rows
    .map(
      (r) =>
        `  ('${r.kind}', ${r.idx}, ${r.juz === null ? 'null' : r.juz}, ${r.surah === null ? 'null' : r.surah}, ${r.start}, ${r.end})`
    )
    .join(',\n');
  return [
    '-- Canonical Mushaf divisions — generated from src/data/quran.json by scripts/build-supabase-seed.mjs.',
    '-- Do not edit by hand; run `npm run seed:supabase` to regenerate.',
    'insert into public.quran_divisions (kind, idx, juz_number, surah_number, start_page, end_page) values',
    values,
    'on conflict (kind, idx) do update set',
    '  juz_number = excluded.juz_number,',
    '  surah_number = excluded.surah_number,',
    '  start_page = excluded.start_page,',
    '  end_page = excluded.end_page;',
  ].join('\n');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rows = buildDivisionRows();
  const sql = buildDivisionSql(rows);
  const seedHeader = [
    '-- ═══════════════════════════════════════════════════════════════════════════',
    '-- KHATMA (ختمة) — Supabase reference seed',
    '-- Canonical Quran divisions (30 Juz, 60 Hizb, 114 Surahs).',
    '-- Migrations already embed this data; this file is for manual re-seeding.',
    '-- Run: npm run seed:supabase  →  psql "$DATABASE_URL" -f supabase/seed.sql',
    '-- ═══════════════════════════════════════════════════════════════════════════',
    '',
    sql,
    '',
  ].join('\n');
  writeFileSync(resolve(root, 'supabase/seed.sql'), seedHeader, 'utf8');

  const migrationPath = resolve(root, 'supabase/migrations/0002_rpc.sql');
  let migration = readFileSync(migrationPath, 'utf8');
  const begin = '-- __QURAN_DIVISIONS_SEED_BEGIN__';
  const end = '-- __QURAN_DIVISIONS_SEED_END__';
  const block = `${begin}\n${sql}\n${end}`;
  const markerRe = /-- __QURAN_DIVISIONS_SEED__/;
  if (markerRe.test(migration)) {
    migration = migration.replace(markerRe, block);
  } else {
    const blockRe = new RegExp(`${begin}[\\s\\S]*?${end}`);
    if (!blockRe.test(migration)) throw new Error('Seed markers not found in 0002_rpc.sql');
    migration = migration.replace(blockRe, block);
  }
  writeFileSync(migrationPath, migration, 'utf8');
  console.log(`Seeded ${rows.length} quran_divisions rows (30 juz + 60 hizb + 114 surahs).`);
}
