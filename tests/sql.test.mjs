/**
 * SQL tests for the Supabase migrations (schema + RPCs + RLS), executed against
 * an in-process PostgreSQL (PGlite). No Docker or hosted project required.
 *
 * Run: npm run test:sql
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const quran = JSON.parse(read('src/data/quran.json'));

const db = new PGlite();

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
  } finally {
    await db.exec('reset role;');
  }
}

const rows = async (sql, params) => {
  try {
    return (await db.query(sql, params)).rows;
  } catch (e) {
    throw new Error(`${e.message} :: ${sql}`);
  }
};

/** Sets the simulated JWT claims (auth.uid()) without changing role (superuser). */
async function actAs(uid) {
  await db.exec('reset role;');
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(uid ? { sub: uid } : {})]);
}

/** Switch to the `authenticated` role so Row Level Security is enforced. */
async function actAsUser(uid) {
  await actAs(uid);
  await db.exec('set role authenticated;');
}

async function fails(sql, params, code) {
  let error = null;
  try {
    await db.query(sql, params);
  } catch (e) {
    error = e;
  }
  assert.ok(error, `expected failure "${code}" but query succeeded`);
  assert.ok(
    String(error.message).includes(code),
    `expected error containing "${code}", got: ${error.message}`
  );
}

async function ok(sql, params) {
  try {
    return await db.query(sql, params);
  } catch (e) {
    throw new Error(`query failed unexpectedly: ${e.message}\n${sql}`);
  }
}

const pad = (n) => String(n).padStart(2, '0');
const localDate = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const alice = '11111111-1111-4111-8111-111111111111';
const bob = '22222222-2222-4222-8222-222222222222';
const carol = '33333333-3333-4333-8333-333333333333';
const dave = '44444444-4444-4444-8444-444444444444';

let groupId;
let groupCode;
let publicId;
let personalId;

console.log('\nKHATMA SQL tests (schema, RPCs, RLS)');

await test('migrations 0001 + 0002 + 0003 apply cleanly', async () => {
  await db.exec(read('supabase/migrations/0001_schema.sql'));
  await db.exec(read('supabase/migrations/0002_rpc.sql'));
  await db.exec(read('supabase/migrations/0003_guest_google.sql'));
  await db.exec(read('supabase/migrations/0004_page_bookmarks.sql'));
  const [{ c }] = await rows('select count(*)::int as c from public.quran_divisions');
  assert.equal(c, 204);
  const kinds = await rows('select kind, count(*)::int as c from public.quran_divisions group by kind order by kind');
  assert.deepEqual(
    kinds.map((k) => [k.kind, k.c]),
    [['hizb', 60], ['juz', 30], ['surah', 114]]
  );
});

await test('seed.sql is idempotent', async () => {
  await db.exec(read('supabase/seed.sql'));
  const [{ c }] = await rows('select count(*)::int as c from public.quran_divisions');
  assert.equal(c, 204);
});

await test('auth.users insert trigger creates profiles', async () => {
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1,'alice@example.com','{\"name\":\"Alice\",\"language\":\"fr\"}')",
    [alice]
  );
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1,'bob@example.com','{\"name\":\"Bob\"}')",
    [bob]
  );
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1,'carol@example.com','{\"name\":\"Carol\"}')",
    [carol]
  );
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1,'dave@example.com','{\"name\":\"Dave\"}')",
    [dave]
  );
  const p = await rows('select id, email, name, language, avatar_color, theme, palette, reminder_enabled, reminder_time, is_guest from public.profiles order by name');
  assert.equal(p.length, 4);
  const a = p.find((x) => x.id === alice);
  assert.equal(a.name, 'Alice');
  assert.equal(a.language, 'fr');
  assert.equal(a.email, 'alice@example.com');
  assert.equal(a.theme, 'light');
  assert.equal(a.palette, 'emerald');
  assert.equal(a.reminder_enabled, false);
  assert.equal(a.reminder_time, '20:00');
  assert.equal(a.is_guest, false);
  const b = p.find((x) => x.id === bob);
  assert.equal(b.name, 'Bob');
  assert.equal(b.language, 'ar');
});

await test('anonymous/guest sign-up metadata creates a flagged guest profile', async () => {
  const guestId = '00000000-0000-4000-8000-0000000000a1';
  const googleId = '00000000-0000-4000-8000-0000000000a2';
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, null, '{\"name\":\"Guest\",\"language\":\"en\",\"is_guest\":true}')",
    [guestId]
  );
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, 'omar@gmail.com', '{\"full_name\":\"Omar Farooq\",\"language\":\"fr\"}')",
    [googleId]
  );
  const [g] = await rows('select email, name, language, is_guest from public.profiles where id = $1', [guestId]);
  assert.deepEqual(g, { email: '', name: 'Guest', language: 'en', is_guest: true });
  const [o] = await rows('select email, name, language, is_guest from public.profiles where id = $1', [googleId]);
  assert.deepEqual(o, { email: 'omar@gmail.com', name: 'Omar Farooq', language: 'fr', is_guest: false });
  await db.query('delete from auth.users where id = any($1::uuid[])', [[guestId, googleId]]);
});

await test('unauthenticated RPC calls are rejected', async () => {
  await actAs(null);
  await fails("select public.create_khatma('X','','personal','private',7,current_date,'daily')", [], 'not_authenticated');
  await fails('select * from public.explore_khatmas()', [], 'not_authenticated');
  await fails('select public.get_user_stats()', [], 'not_authenticated');
  await fails('select public.ensure_daily_reminder()', [], 'not_authenticated');
  await fails("select public.get_invite_preview('ABCD2345')", [], 'not_authenticated');
});

await test('create_khatma validation mirrors the local backend', async () => {
  await actAs(alice);
  await fails("select public.create_khatma('   ','','personal','private',7,current_date,'daily')", [], 'invalid_title');
  await fails("select public.create_khatma(repeat('x',81),'','personal','private',7,current_date,'daily')", [], 'invalid_title');
  await fails("select public.create_khatma('T',repeat('x',501),'personal','private',7,current_date,'daily')", [], 'invalid_description');
  await fails("select public.create_khatma('T','','team','private',7,current_date,'daily')", [], 'invalid_type');
  await fails("select public.create_khatma('T','','group','secret',30,current_date,'juz')", [], 'invalid_visibility');
  await fails("select public.create_khatma('T','','personal','private',0,current_date,'daily')", [], 'invalid_duration');
  await fails("select public.create_khatma('T','','personal','private',366,current_date,'daily')", [], 'invalid_duration');
  await fails("select public.create_khatma('T','','personal','private',7,current_date - 400,'daily')", [], 'invalid_start_date');
  await fails("select public.create_khatma('T','','personal','private',7,null,'daily')", [], 'invalid_start_date');
  await fails("select public.create_khatma('T','','personal','private',7,current_date,'weekly')", [], 'invalid_division');
  await fails("select public.create_khatma('T','','group','private',7,current_date,'daily')", [], 'invalid_division');
  const [{ c }] = await rows('select count(*)::int as c from public.khatmas');
  assert.equal(c, 0);
});

await test('personal khatma: daily division covers 1..604 exactly', async () => {
  await actAs(alice);
  const { rows: r } = await ok(
    "select public.create_khatma('My 30-day khatma','','personal','public',30,$1,'daily') as id",
    [localDate(0)]
  );
  personalId = r[0].id;
  assert.ok(personalId);
  const k = (await rows('select * from public.khatmas where id = $1', [personalId]))[0];
  assert.equal(k.type, 'personal');
  assert.equal(k.visibility, 'private', 'personal khatmas are always private');
  assert.equal(k.duration_days, 30);
  assert.match(k.invite_code, /^[A-Z0-9]{8}$/);
  const parts = await rows('select * from public.khatma_parts where khatma_id = $1 order by part_index', [personalId]);
  assert.equal(parts.length, 30);
  assert.equal(parts[0].start_page, 1);
  assert.equal(parts[29].end_page, 604);
  for (let i = 0; i < 30; i++) {
    assert.equal(parts[i].part_index, i + 1);
    assert.equal(parts[i].kind, 'daily');
    assert.equal(parts[i].day_number, i + 1);
    assert.ok(parts[i].end_page >= parts[i].start_page);
    if (i > 0) assert.equal(parts[i].start_page, parts[i - 1].end_page + 1);
  }
  const members = await rows('select * from public.khatma_members where khatma_id = $1', [personalId]);
  assert.equal(members.length, 1);
  assert.equal(members[0].role, 'owner');
  const act = await rows('select * from public.khatma_activity where khatma_id = $1', [personalId]);
  assert.equal(act.length, 1);
  assert.equal(act[0].type, 'khatma_created');
  assert.equal(act[0].actor_name, 'Alice');
  assert.deepEqual(act[0].data, { type: 'personal', divisionMode: 'daily', durationDays: 30 });
});

await test('juz, hizb and surah divisions produce the canonical parts', async () => {
  await actAs(alice);
  const mk = async (mode) =>
    (await ok("select public.create_khatma($1,'','personal','private',30,current_date,$2) as id", [`Mode ${mode}`, mode])).rows[0].id;

  const juzId = await mk('juz');
  const juzParts = await rows('select * from public.khatma_parts where khatma_id = $1 order by part_index', [juzId]);
  assert.equal(juzParts.length, 30);
  assert.equal(juzParts[0].juz_number, 1);
  assert.equal(juzParts[0].start_page, 1);
  assert.equal(juzParts[0].end_page, quran.juzStartPage[1] - 1);
  assert.equal(juzParts[29].start_page, quran.juzStartPage[29]);
  assert.equal(juzParts[29].end_page, 604);
  for (let i = 0; i < 30; i++) {
    assert.equal(juzParts[i].part_index, i + 1);
    assert.equal(juzParts[i].kind, 'juz');
    assert.equal(juzParts[i].juz_number, i + 1);
    assert.equal(juzParts[i].start_page, quran.juzStartPage[i]);
    if (i > 0) assert.equal(juzParts[i].start_page, juzParts[i - 1].end_page + 1);
  }

  const hizbId = await mk('hizb');
  const hizbParts = await rows('select * from public.khatma_parts where khatma_id = $1 order by part_index', [hizbId]);
  assert.equal(hizbParts.length, 60);
  assert.equal(hizbParts[0].start_page, 1);
  assert.equal(hizbParts[59].start_page, quran.hizbStartPage[59]);
  assert.equal(hizbParts[59].end_page, 604);
  assert.equal(hizbParts[10].hizb_number, 11);

  const surahId = await mk('surah');
  const surahParts = await rows('select * from public.khatma_parts where khatma_id = $1 order by part_index', [surahId]);
  assert.equal(surahParts.length, 114);
  assert.equal(surahParts[0].surah_number, 1);
  assert.equal(surahParts[0].start_page, 1);
  assert.equal(surahParts[0].end_page, 1);
  assert.equal(surahParts[1].surah_number, 2);
  assert.equal(surahParts[1].start_page, quran.surahs[1].startPage);
  assert.equal(surahParts[1].end_page, quran.surahs[1].endPage);
  assert.equal(surahParts[1].juz_number, quran.surahs[1].startJuz);
  assert.equal(surahParts[113].surah_number, 114);
  assert.equal(surahParts[113].end_page, 604);
});

await test('create group khatma (private) and read it back', async () => {
  await actAs(alice);
  groupId = (
    await ok(
      "select public.create_khatma('Ramadan group','Read together','group','private',30,$1,'juz') as id",
      [localDate(0)]
    )
  ).rows[0].id;
  const k = (await rows('select * from public.khatmas where id = $1', [groupId]))[0];
  groupCode = k.invite_code;
  assert.equal(k.visibility, 'private');
  assert.equal(k.division_mode, 'juz');
  const parts = await rows('select count(*)::int as c from public.khatma_parts where khatma_id = $1', [groupId]);
  assert.equal(parts[0].c, 30);
});

await test('invite preview exposes camelCase fields and no secrets', async () => {
  await actAs(bob);
  const p = (await ok('select public.get_invite_preview($1) as p', [groupCode.toLowerCase()])).rows[0].p;
  assert.equal(p.khatmaId, groupId);
  assert.equal(p.title, 'Ramadan group');
  assert.equal(p.description, 'Read together');
  assert.equal(p.type, 'group');
  assert.equal(p.visibility, 'private');
  assert.equal(p.ownerName, 'Alice');
  assert.equal(p.memberCount, 1);
  assert.equal(p.durationDays, 30);
  assert.equal(p.startDate, localDate(0));
  assert.equal(p.partsTotal, 30);
  assert.equal(p.partsCompleted, 0);
  assert.equal(p.isMember, false);
  assert.equal('inviteCode' in p, false);
  const none = (await ok("select public.get_invite_preview('ZZZZ9999') as p")).rows[0].p;
  assert.equal(none, null);
});

await test('get_khatma_members hides private khatmas from non-members', async () => {
  await actAs(bob);
  await fails('select * from public.get_khatma_members($1)', [groupId], 'not_found');
  await actAsUser(bob);
  const [{ c }] = await rows('select count(*)::int as c from public.khatmas where id = $1', [groupId]);
  assert.equal(c, 0, 'RLS hides private khatma from non-members');
  await actAs(alice);
  const members = await rows('select * from public.get_khatma_members($1)', [groupId]);
  assert.equal(members.length, 1);
  assert.equal(members[0].user_id, alice);
  assert.equal(members[0].role, 'owner');
  assert.equal(members[0].email, 'alice@example.com');
});

await test('join by code: validation, idempotency, activity and notification', async () => {
  await actAs(bob);
  await fails("select public.join_khatma_by_code('!!')", [], 'invalid_code');
  await fails("select public.join_khatma_by_code('ZZZZ9999')", [], 'invalid_code');
  const r = await ok('select public.join_khatma_by_code($1) as id', [` ${groupCode.toLowerCase()} `]);
  assert.equal(r.rows[0].id, groupId);
  // Joining again is a no-op.
  const again = await ok('select public.join_khatma_by_code($1) as id', [groupCode]);
  assert.equal(again.rows[0].id, groupId);
  const members = await rows('select user_id, role from public.khatma_members where khatma_id = $1 order by role', [groupId]);
  assert.equal(members.length, 2);
  const acts = await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'member_joined'", [groupId]);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].data.memberName, 'Bob');
  assert.equal(acts[0].data.via, 'code');
  await actAs(alice);
  const notes = await rows("select * from public.notifications where user_id = $1 and type = 'member_joined'", [alice]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].data.khatmaId, groupId);
  assert.equal(notes[0].data.actorName, 'Bob');
  assert.equal(notes[0].link, `/khatmas/${groupId}`);
  // Bob now sees the members list including emails.
  await actAs(bob);
  const m = await rows('select * from public.get_khatma_members($1)', [groupId]);
  assert.equal(m.length, 2);
  assert.equal(m[0].role, 'owner');
  assert.equal(m[0].name, 'Alice');
  assert.equal(m[1].email, 'bob@example.com');
});

await test('owner-only operations reject regular members', async () => {
  await actAs(bob);
  const partId = (await rows('select id from public.khatma_parts where khatma_id = $1 order by part_index limit 1', [groupId]))[0].id;
  await fails("select public.update_khatma($1,'Hacked',null,null,null)", [groupId], 'forbidden');
  await fails('select public.delete_khatma($1)', [groupId], 'forbidden');
  await fails('select public.assign_part($1, $2)', [partId, bob], 'forbidden');
  await fails("select public.post_announcement($1,'hi')", [groupId], 'forbidden');
  await fails('select public.remove_member($1, $2)', [groupId, alice], 'forbidden');
  await fails('select public.transfer_ownership($1, $2)', [groupId, bob], 'forbidden');
  // Carol is not a member at all: private khatma stays hidden.
  await actAs(carol);
  await fails('select public.claim_part($1)', [partId], 'not_found');
});

await test('update_khatma validates and records activity', async () => {
  await actAs(alice);
  await fails('select public.update_khatma($1,null,null,null,null)', [groupId], 'invalid_input');
  await fails("select public.update_khatma($1,'',null,null,null)", [groupId], 'invalid_title');
  await fails("select public.update_khatma($1,null,repeat('x',501),null,null)", [groupId], 'invalid_description');
  await fails("select public.update_khatma($1,null,null,'secret',null)", [groupId], 'invalid_visibility');
  await ok("select public.update_khatma($1,'Ramadan group v2','Updated desc','public',$2)", [groupId, localDate(1)]);
  const k = (await rows("select *, to_char(start_date, 'YYYY-MM-DD') as start_day from public.khatmas where id = $1", [groupId]))[0];
  assert.equal(k.title, 'Ramadan group v2');
  assert.equal(k.description, 'Updated desc');
  assert.equal(k.visibility, 'public');
  assert.equal(k.start_day, localDate(1));
  const acts = await rows("select count(*)::int as c from public.khatma_activity where khatma_id = $1 and type = 'khatma_updated'", [groupId]);
  assert.equal(acts[0].c, 1);
  // Public group is now visible to non-members.
  await actAs(carol);
  const [{ c }] = await rows('select count(*)::int as c from public.khatmas where id = $1', [groupId]);
  assert.equal(c, 1);
  const m = await rows('select * from public.get_khatma_members($1)', [groupId]);
  assert.equal(m.length, 2);
  assert.equal(m[0].email, null, 'emails are hidden from non-members');
});

await test('explore_khatmas lists public groups with camelCase fields', async () => {
  await actAs(carol);
  const items = await rows('select * from public.explore_khatmas()');
  assert.equal(items.length, 1);
  const i = items[0];
  assert.equal(i.id, groupId);
  assert.equal(i.title, 'Ramadan group v2');
  assert.equal(i.ownerName, 'Alice');
  assert.equal(i.startDate, localDate(1));
  assert.equal(i.durationDays, 30);
  assert.equal(i.divisionMode, 'juz');
  assert.equal(i.memberCount, 2);
  assert.equal(i.partsTotal, 30);
  assert.equal(i.partsCompleted, 0);
  assert.equal(i.partsClaimable, 30);
  assert.equal(i.completedAt, null);
  assert.equal(i.isMember, false);
  assert.ok(i.createdAt);
  assert.equal('inviteCode' in i, false);
});

await test('join_public_khatma joins a public group and rejects private/personal', async () => {
  await actAs(carol);
  const r = await ok('select public.join_public_khatma($1) as id', [groupId]);
  assert.equal(r.rows[0].id, groupId);
  const again = await ok('select public.join_public_khatma($1) as id', [groupId]);
  assert.equal(again.rows[0].id, groupId);
  await fails('select public.join_public_khatma($1)', [personalId], 'not_found');
  // Joining via invite code a personal khatma is impossible (not group).
  await actAs(dave);
  const code = (await rows('select invite_code from public.khatmas where id = $1', [personalId]))[0].invite_code;
  await fails('select public.join_khatma_by_code($1)', [code], 'not_joinable');
  const joined = await ok('select public.join_public_khatma($1) as id', [groupId]);
  assert.equal(joined.rows[0].id, groupId);
  const members = await rows('select user_id from public.khatma_members where khatma_id = $1', [groupId]);
  assert.equal(members.length, 4);
});

let p1;
let p2;
let p3;

await test('claim / release / assign / complete part state machine', async () => {
  const parts = await rows('select * from public.khatma_parts where khatma_id = $1 order by part_index', [groupId]);
  p1 = parts[0].id;
  p2 = parts[1].id;
  p3 = parts[2].id;

  // Bob claims part 1.
  await actAs(bob);
  await ok('select public.claim_part($1)', [p1]);
  let row = (await rows('select * from public.khatma_parts where id = $1', [p1]))[0];
  assert.equal(row.assigned_to, bob);
  // Bob claiming again is a no-op.
  await ok('select public.claim_part($1)', [p1]);
  // Carol cannot take Bob's part.
  await actAs(carol);
  await fails('select public.claim_part($1)', [p1], 'part_taken');
  // Bob cannot complete Carol's part? Carol claims part 2, Bob tries to complete it.
  await ok('select public.claim_part($1)', [p2]);
  await actAs(bob);
  await fails('select public.complete_part($1)', [p2], 'forbidden');
  // Carol releases part 2.
  await actAs(carol);
  await ok('select public.release_part($1)', [p2]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.assigned_to, null);
  // Bob cannot release Carol's (already released) or complete then release.
  await actAs(alice);
  // Owner assigns part 2 to Bob -> notification to Bob.
  await ok('select public.assign_part($1, $2)', [p2, bob]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.assigned_to, bob);
  // Assigning to a non-member fails.
  await fails('select public.assign_part($1, $2)', [p3, '99999999-9999-4999-8999-999999999999'], 'not_member');
  await actAs(bob);
  const note = (await rows("select * from public.notifications where user_id = $1 and type = 'part_assigned'", [bob]))[0];
  assert.ok(note);
  assert.equal(note.data.part.kind, 'juz');
  assert.equal(note.data.part.juzNumber, 2);
  assert.equal(note.data.actorName, 'Alice');
  assert.equal(note.data.khatmaId, groupId);
  const assignedAct = (await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'part_assigned'", [groupId]))[0];
  assert.equal(assignedAct.data.assigneeName, 'Bob');
  assert.equal(assignedAct.data.assigneeId, bob);
  assert.equal(assignedAct.data.part.juzNumber, 2);
  // Bob completes part 2 -> reading_log + owner notification.
  await ok('select public.complete_part($1)', [p2]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.completed_by, bob);
  assert.ok(row.completed_at);
  const log = await rows('select * from public.reading_log where user_id = $1 and part_id = $2', [bob, p2]);
  assert.equal(log.length, 1);
  assert.equal(log[0].pages, quran.juzStartPage[2] - quran.juzStartPage[1]);
  assert.equal(log[0].khatma_title, 'Ramadan group v2');
  assert.equal(log[0].part_json.juzNumber, 2);
  assert.equal(log[0].kind, 'part_completed');
  // Completing again is a no-op (no duplicate log).
  await ok('select public.complete_part($1)', [p2]);
  assert.equal((await rows('select count(*)::int as c from public.reading_log where user_id = $1 and part_id = $2', [bob, p2]))[0].c, 1);
  await actAs(alice);
  const ownerNote = (await rows("select * from public.notifications where user_id = $1 and type = 'part_completed'", [alice]))[0];
  assert.ok(ownerNote);
  assert.equal(ownerNote.data.actorName, 'Bob');
  // Owner can complete a part assigned to someone else (part 1 is Bob's).
  await ok('select public.complete_part($1)', [p1]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p1]))[0];
  assert.equal(row.completed_by, alice);
  assert.equal(row.assigned_to, bob);
  // Releasing or assigning a completed part fails.
  await fails('select public.release_part($1)', [p1], 'part_completed');
  await fails('select public.assign_part($1, $2)', [p1, alice], 'part_completed');
  // Carol cannot undo Bob's part.
  await actAs(carol);
  await fails('select public.uncomplete_part($1)', [p2], 'forbidden');
  // Bob can undo his own completion; reading log row is removed.
  await actAs(bob);
  await ok('select public.uncomplete_part($1)', [p2]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.completed_at, null);
  assert.equal(row.completed_by, null);
  assert.equal((await rows('select count(*)::int as c from public.reading_log where user_id = $1 and part_id = $2', [bob, p2]))[0].c, 0);
  // Unassign via assign_part(..., null)
  await actAs(alice);
  await ok('select public.assign_part($1, null)', [p2]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.assigned_to, null);
  const unassigned = await rows("select count(*)::int as c from public.khatma_activity where khatma_id = $1 and type = 'part_unassigned'", [groupId]);
  assert.equal(unassigned[0].c, 1);

  // Carol leaves: assigned parts are freed, owner notified.
  await actAs(carol);
  await ok('select public.claim_part($1)', [p3]);
  await ok('select public.leave_khatma($1)', [groupId]);
  row = (await rows('select * from public.khatma_parts where id = $1', [p3]))[0];
  assert.equal(row.assigned_to, null);
  assert.equal((await rows('select count(*)::int as c from public.khatma_members where khatma_id = $1 and user_id = $2', [groupId, carol]))[0].c, 0);
  await actAs(alice);
  const left = await rows("select * from public.notifications where user_id = $1 and type = 'member_left'", [alice]);
  assert.equal(left.length, 1);
  assert.equal(left[0].data.actorName, 'Carol');
});

await test('owner cannot leave; personal khatmas cannot be left', async () => {
  await actAs(alice);
  await fails('select public.leave_khatma($1)', [groupId], 'owner_cannot_leave');
  await fails('select public.leave_khatma($1)', [personalId], 'cannot_leave');
  await actAs(carol);
  await fails('select public.leave_khatma($1)', [groupId], 'not_member');
});

await test('announcements: owner posts, members are notified, only owner can delete', async () => {
  await actAs(alice);
  await fails("select public.post_announcement($1, '   ')", [groupId], 'invalid_body');
  await fails('select public.post_announcement($1, repeat($2, 1001))', [groupId, 'x'], 'invalid_body');
  const res = await ok("select * from public.post_announcement($1, '  Tonight we finish Juz 3  ')", [groupId]);
  const ann = res.rows[0];
  assert.equal(ann.body, 'Tonight we finish Juz 3');
  assert.equal(ann.author_name, 'Alice');
  assert.equal(ann.khatma_id, groupId);
  assert.ok(ann.id);
  assert.ok(ann.created_at);
  const acts = await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'announcement_posted'", [groupId]);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].data.preview, 'Tonight we finish Juz 3');
  // Members (Bob, Dave) get notified; Alice does not.
  const memberNotes = await rows("select user_id, data, link from public.notifications where type = 'announcement' and data->>'khatmaId' = $1 order by user_id", [groupId]);
  assert.equal(memberNotes.length, 2);
  assert.deepEqual(new Set(memberNotes.map((n) => n.user_id)), new Set([bob, dave]));
  assert.equal(memberNotes[0].link, `/khatmas/${groupId}`);
  // Members read announcements through RLS.
  await actAsUser(bob);
  const visible = await rows('select id, body from public.announcements where khatma_id = $1', [groupId]);
  assert.equal(visible.length, 1);
  // Non-owner cannot delete or post.
  await fails('select public.delete_announcement($1)', [ann.id], 'forbidden');
  await fails("select public.post_announcement($1, 'nope')", [groupId], 'forbidden');
  // Owner deletes.
  await actAs(alice);
  await ok('select public.delete_announcement($1)', [ann.id]);
  assert.equal((await rows('select count(*)::int as c from public.announcements where id = $1', [ann.id]))[0].c, 0);
  await fails('select public.delete_announcement($1)', [ann.id], 'not_found');
});

await test('removing a member frees their parts and notifies them', async () => {
  await actAs(alice);
  await ok('select public.assign_part($1, $2)', [p2, dave]);
  await fails('select public.remove_member($1, $2)', [groupId, alice], 'cannot_remove_owner');
  await ok('select public.remove_member($1, $2)', [groupId, dave]);
  const row = (await rows('select * from public.khatma_parts where id = $1', [p2]))[0];
  assert.equal(row.assigned_to, null);
  assert.equal((await rows('select count(*)::int as c from public.khatma_members where khatma_id = $1 and user_id = $2', [groupId, dave]))[0].c, 0);
  const note = (await rows("select * from public.notifications where user_id = $1 and type = 'removed_from_khatma'", [dave]))[0];
  assert.ok(note);
  assert.equal(note.link, null);
  assert.equal(note.data.khatmaId, groupId);
  const acts = await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'member_removed'", [groupId]);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].data.memberName, 'Dave');
});

await test('completing the last part marks the khatma complete and notifies members', async () => {
  await actAs(alice);
  const parts = await rows('select id from public.khatma_parts where khatma_id = $1 and completed_at is null order by part_index', [groupId]);
  assert.equal(parts.length, 29);
  for (const p of parts) {
    await ok('select public.complete_part($1)', [p.id]);
  }
  const k = (await rows('select * from public.khatmas where id = $1', [groupId]))[0];
  assert.ok(k.completed_at);
  const acts = await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'khatma_completed'", [groupId]);
  assert.equal(acts.length, 1);
  assert.equal(acts[0].actor_id, null);
  const notes = await rows("select * from public.notifications where type = 'khatma_completed' and data->>'khatmaId' = $1", [groupId]);
  assert.equal(notes.length, 1, 'only the remaining member (Bob) is notified; Alice did the completion');
  assert.equal(notes[0].user_id, bob);
  // A completed khatma cannot be joined by new members.
  await actAs(carol);
  await fails('select public.join_public_khatma($1)', [groupId], 'khatma_closed');
  // Undoing a part re-opens the khatma.
  await actAs(alice);
  const done = (await rows('select id from public.khatma_parts where khatma_id = $1 order by part_index limit 1', [groupId]))[0].id;
  await ok('select public.uncomplete_part($1)', [done]);
  const k2 = (await rows('select * from public.khatmas where id = $1', [groupId]))[0];
  assert.equal(k2.completed_at, null);
  await ok('select public.complete_part($1)', [done]);
});

await test('ownership transfer changes roles and notifies the new owner', async () => {
  await actAs(alice);
  await fails('select public.transfer_ownership($1, null)', [groupId], 'invalid_input');
  await fails('select public.transfer_ownership($1, $2)', [groupId, alice], 'invalid_input');
  await fails('select public.transfer_ownership($1, $2)', [groupId, carol], 'not_member');
  await fails('select public.transfer_ownership($1, $2)', [personalId, bob], 'not_group');
  await ok('select public.transfer_ownership($1, $2)', [groupId, bob]);
  const k = (await rows('select * from public.khatmas where id = $1', [groupId]))[0];
  assert.equal(k.owner_id, bob);
  const members = await rows('select user_id, role from public.khatma_members where khatma_id = $1 order by role desc', [groupId]);
  assert.deepEqual(members.map((m) => [m.user_id, m.role]), [[bob, 'owner'], [alice, 'member']]);
  const note = (await rows("select * from public.notifications where user_id = $1 and type = 'ownership_transferred'", [bob]))[0];
  assert.ok(note);
  assert.equal(note.data.actorName, 'Alice');
  const acts = await rows("select * from public.khatma_activity where khatma_id = $1 and type = 'ownership_transferred'", [groupId]);
  assert.equal(acts[0].data.newOwnerName, 'Bob');
  // Alice is now a regular member: cannot update.
  await fails("select public.update_khatma($1,'Nope',null,null,null)", [groupId], 'forbidden');
  // Bob (new owner) can update, but the owner cannot leave.
  await actAs(bob);
  await fails('select public.leave_khatma($1)', [groupId], 'owner_cannot_leave');
  await ok("select public.update_khatma($1,'Ramadan group final',null,null,null)", [groupId]);
  // Transfer back for later tests.
  await ok('select public.transfer_ownership($1, $2)', [groupId, alice]);
});

await test('get_user_stats computes counts, weekly chart and achievements', async () => {
  await actAs(alice);
  // A personal khatma completed by Alice (7-day daily) for completion stats.
  const fastId = (
    await ok("select public.create_khatma('Fast personal','','personal','private',7,current_date,'daily') as id")
  ).rows[0].id;
  const fastParts = await rows('select id from public.khatma_parts where khatma_id = $1 order by part_index', [fastId]);
  assert.equal(fastParts.length, 7);
  await ok('select public.complete_part($1)', [fastParts[0].id]);
  // Second completed khatma via the group owned by Bob? Alice completed many parts in the group.
  // Add reading-log rows on previous days to exercise streaks.
  await db.query(
    `insert into public.reading_log (user_id, khatma_id, khatma_title, part_id, part_json, pages, kind, occurred_on, created_at)
     values ($1, $2, 'Ramadan group final', null, null, 10, 'part_completed', current_date - 1, now() - interval '1 day'),
            ($1, $2, 'Ramadan group final', null, null, 10, 'part_completed', current_date - 2, now() - interval '2 days')`,
    [alice, groupId]
  );
  const s = (await ok('select public.get_user_stats() as s')).rows[0].s;
  // Memberships: personal(30d), personal(juz,hizb,surah), personal(fast), group.
  assert.equal(s.totalKhatmas, 6);
  assert.equal(s.personalKhatmas, 5);
  assert.equal(s.groupKhatmas, 1);
  assert.equal(s.groupsJoined, 1);
  assert.equal(s.completedKhatmas, 1);
  assert.equal(s.activeKhatmas, 5);
  // Parts completed by Alice: 1 (fast) + 30 (group) + 7? group had 30 parts, 1 by Bob then 29 by Alice = 29, plus fast = 30.
  const completedByAlice = (await rows('select count(*)::int as c from public.khatma_parts where completed_by = $1', [alice]))[0].c;
  assert.equal(s.partsCompleted, completedByAlice);
  assert.ok(s.partsCompleted >= 30);
  assert.equal(s.partsAssigned, 0);
  // Remaining parts: only in active khatmas Alice belongs to.
  const [{ c: remaining }] = await rows(
    `select coalesce(sum((select count(*) from public.khatma_parts p where p.khatma_id = k.id and p.completed_at is null)),0)::int as c
     from public.khatmas k
     where k.completed_at is null and exists (select 1 from public.khatma_members m where m.khatma_id = k.id and m.user_id = $1)`,
    [alice]
  );
  assert.equal(s.partsRemaining, remaining);
  // Pages read: reading_log rows for Alice.
  const [{ p: pages }] = await rows('select coalesce(sum(pages),0)::int as p from public.reading_log where user_id = $1', [alice]);
  assert.equal(s.pagesRead, pages);
  assert.equal(s.dayStreak, 3, 'today + previous 2 days');
  assert.equal(s.bestStreak, 3);
  assert.ok(s.completedToday >= 1);
  assert.equal(s.weekly.length, 7);
  assert.equal(s.weekly[6].date, localDate(0));
  assert.equal(s.weekly[0].date, localDate(-6));
  assert.equal(s.weekly[5].pages, 10);
  assert.equal(s.weekly[6].pages, s.pagesToday);
  assert.ok(s.weekly[4].pages >= 10);
  // Achievements.
  assert.equal(s.achievements.length, 15);
  const map = Object.fromEntries(s.achievements.map((a) => [a.code, a.unlockedAt]));
  assert.ok(map.first_khatma);
  assert.ok(map.group_founder);
  assert.ok(map.first_part);
  assert.ok(map.parts_10);
  assert.ok(map.parts_25);
  assert.equal(map.parts_50, null);
  assert.ok(map.pages_100);
  assert.ok(map.first_complete);
  assert.ok(map.streak_3);
  assert.equal(map.streak_7, null);
  assert.equal(map.khatmas_3, null);
  // Idempotent: unlockedAt does not change on second call.
  const s2 = (await ok('select public.get_user_stats() as s')).rows[0].s;
  assert.equal(s2.achievements.find((a) => a.code === 'first_part').unlockedAt, map.first_part);
  assert.equal(s2.unreadNotifications, (await rows('select count(*)::int as c from public.notifications where user_id = $1 and read_at is null', [alice]))[0].c);
  // Bob's stats are independent. Bob is the assignee of part 1, so he may undo
  // Alice's completion and complete it himself.
  await actAs(bob);
  await ok('select public.uncomplete_part($1)', [p1]);
  await ok('select public.complete_part($1)', [p1]);
  const b = (await ok('select public.get_user_stats() as s')).rows[0].s;
  assert.equal(b.totalKhatmas, 1);
  assert.equal(b.groupKhatmas, 1);
  assert.equal(b.partsCompleted, 1);
  assert.equal(b.partsAssigned, 0);
  assert.ok(b.pagesToday > 0);
  assert.ok(b.achievements.find((a) => a.code === 'first_part').unlockedAt);
  assert.ok(b.achievements.find((a) => a.code === 'first_complete').unlockedAt);
});

await test('ensure_daily_reminder respects preference, time and one-per-day', async () => {
  await actAs(bob);
  // Disabled by default.
  assert.equal((await ok('select public.ensure_daily_reminder() as r')).rows[0].r, null);
  await db.query("update public.profiles set reminder_enabled = true, reminder_time = '23:59' where id = $1", [bob]);
  const before = (await ok('select public.ensure_daily_reminder() as r')).rows[0].r;
  // Depending on the current UTC time this may already be due; handle both cases.
  const hhmm = new Date().toISOString().slice(11, 16);
  if (hhmm < '23:59') assert.equal(before, null);
  await db.query("update public.profiles set reminder_time = '00:00' where id = $1", [bob]);
  const first = (await ok('select public.ensure_daily_reminder() as r')).rows[0].r;
  if (first === null) {
    // A reminder may already exist from the previous call when the clock was past 23:59.
    const existing = await rows("select * from public.notifications where user_id = $1 and type = 'daily_reminder'", [bob]);
    assert.equal(existing.length, 1);
  } else {
    assert.equal(first.user_id, bob);
    assert.equal(first.type, 'daily_reminder');
    assert.equal(first.link, '/dashboard');
    assert.equal(first.data.name, 'Bob');
    assert.equal(first.read_at, null);
  }
  const second = (await ok('select public.ensure_daily_reminder() as r')).rows[0].r;
  assert.equal(second, null, 'only one reminder per day');
  const count = (await rows("select count(*)::int as c from public.notifications where user_id = $1 and type = 'daily_reminder'", [bob]))[0].c;
  assert.equal(count, 1);
});

await test('RLS: profiles are private to their owner', async () => {
  await actAsUser(bob);
  const mine = await rows('select id, name from public.profiles');
  assert.deepEqual(mine.map((r) => r.id), [bob]);
  const others = await rows('select id from public.profiles where id = $1', [alice]);
  assert.equal(others.length, 0);
  // Updating own profile works; changing someone else affects 0 rows.
  const upd = await db.query("update public.profiles set avatar_color = 'gold' where id = $1 returning avatar_color", [bob]);
  assert.equal(upd.rows[0].avatar_color, 'gold');
  const updOther = await db.query("update public.profiles set name = 'Hacked' where id = $1 returning id", [alice]);
  assert.equal(updOther.rows.length, 0);
  // Direct inserts into shared tables are denied by RLS (no policy).
  await fails(
    "insert into public.khatmas (owner_id, title, type, duration_days, start_date, division_mode, invite_code) values ($1, 'Sneaky', 'group', 30, current_date, 'juz', 'SNEAKY99')",
    [bob],
    'row-level security'
  );
  await fails(
    "insert into public.khatma_parts (khatma_id, part_index, kind, start_page, end_page) values ($1, 999, 'juz', 1, 1)",
    [groupId],
    'row-level security'
  );
});

await test('RLS: personal data (bookmarks, progress, log, notifications) is owner-only', async () => {
  await actAsUser(bob);
  // Bookmarks: bob inserts, alice cannot see it.
  const bm = await db.query(
    'insert into public.bookmarks (user_id, surah_number, ayah_number, page_number) values ($1, 1, 1, 1) returning id',
    [bob]
  );
  assert.ok(bm.rows[0].id);
  // Duplicate bookmark for the same ayah violates the partial unique index.
  await fails(
    'insert into public.bookmarks (user_id, surah_number, ayah_number, page_number) values ($1, 1, 1, 1)',
    [bob],
    'duplicate key'
  );
  // Surah favourite (ayah null) is allowed once per surah.
  await ok("insert into public.bookmarks (user_id, kind, surah_number, ayah_number, page_number) values ($1, 'surah', 2, null, 2)", [bob]);
  await fails("insert into public.bookmarks (user_id, kind, surah_number, ayah_number, page_number) values ($1, 'surah', 2, null, 2)", [bob], 'duplicate key');
  // Page bookmarks are unique per page and do not collide with ayah or Surah bookmarks.
  await ok("insert into public.bookmarks (user_id, kind, surah_number, ayah_number, page_number) values ($1, 'page', 1, null, 1)", [bob]);
  await fails("insert into public.bookmarks (user_id, kind, surah_number, ayah_number, page_number) values ($1, 'page', 1, null, 1)", [bob], 'duplicate key');
  await fails("insert into public.bookmarks (user_id, kind, surah_number, ayah_number, page_number) values ($1, 'other', 1, null, 5)", [bob], 'bookmarks_kind_check');
  // Reading progress upsert on own row.
  await ok(
    "insert into public.reading_progress (user_id, surah_number, ayah_number, page_number) values ($1, 2, 5, 3) on conflict (user_id) do update set ayah_number = excluded.ayah_number",
    [bob]
  );
  // Bob cannot insert rows for Alice.
  await fails("insert into public.bookmarks (user_id, surah_number, ayah_number, page_number) values ($1, 3, 1, 3)", [alice], 'row-level security');
  await fails("insert into public.notifications (user_id, type) values ($1, 'x')", [alice], 'row-level security');
  // Notifications: Bob marks only his own read.
  const marked = await db.query("update public.notifications set read_at = now() where user_id = $1 and read_at is null returning id", [bob]);
  assert.ok(marked.rows.length >= 1);

  // Alice sees only her own rows.
  await actAsUser(alice);
  assert.equal((await rows('select * from public.bookmarks')).length, 0);
  assert.equal((await rows('select * from public.reading_progress')).length, 0);
  const logs = await rows('select user_id from public.reading_log');
  assert.ok(logs.length > 0);
  assert.ok(logs.every((l) => l.user_id === alice));
  const notes = await rows('select user_id from public.notifications');
  assert.ok(notes.every((n) => n.user_id === alice));
  const bobs = await rows('select id from public.notifications where user_id = $1', [bob]);
  assert.equal(bobs.length, 0);
});

await test('RLS: khatma visibility for members vs non-members vs public', async () => {
  // Carol is not a member of the (public, completed) group, but can read it.
  await actAsUser(carol);
  assert.equal((await rows('select id from public.khatmas where id = $1', [groupId])).length, 1);
  assert.equal((await rows('select id from public.khatma_parts where khatma_id = $1', [groupId])).length, 30);
  assert.equal((await rows('select user_id from public.khatma_members where khatma_id = $1', [groupId])).length, 2);
  // Carol still cannot see private khatmas or their parts.
  assert.equal((await rows('select id from public.khatmas where id = $1', [personalId])).length, 0);
  assert.equal((await rows('select id from public.khatma_parts where khatma_id = $1', [personalId])).length, 0);
  // Carol sees zero quran_divisions (internal reference data has no policies).
  assert.equal((await rows('select * from public.quran_divisions')).length, 0);
});

await test('delete_khatma removes it, cascades and notifies other members', async () => {
  await actAs(alice);
  await ok("select public.create_khatma('Temp group','','group','private',30,current_date,'juz') as id");
  const temp = (await rows("select * from public.khatmas where title = 'Temp group'"))[0];
  await actAs(bob);
  await ok('select public.join_khatma_by_code($1)', [temp.invite_code]);
  await actAs(alice);
  // Complete one part so a reading_log row exists; it must survive deletion.
  const part = (await rows('select id from public.khatma_parts where khatma_id = $1 order by part_index limit 1', [temp.id]))[0].id;
  await ok('select public.complete_part($1)', [part]);
  await ok('select public.delete_khatma($1)', [temp.id]);
  assert.equal((await rows('select count(*)::int as c from public.khatmas where id = $1', [temp.id]))[0].c, 0);
  assert.equal((await rows('select count(*)::int as c from public.khatma_parts where khatma_id = $1', [temp.id]))[0].c, 0);
  assert.equal((await rows('select count(*)::int as c from public.khatma_members where khatma_id = $1', [temp.id]))[0].c, 0);
  const note = await rows("select * from public.notifications where user_id = $1 and type = 'khatma_deleted' order by created_at desc limit 1", [bob]);
  assert.equal(note.length, 1);
  assert.equal(note[0].data.khatmaTitle, 'Temp group');
  assert.equal(note[0].link, null);
  // History is preserved after khatma deletion.
  const log = await rows("select * from public.reading_log where user_id = $1 and khatma_title = 'Temp group'", [alice]);
  assert.equal(log.length, 1);
  // Deleting again (now missing) -> not_found.
  await fails('select public.delete_khatma($1)', [temp.id], 'not_found');
});

await test('personal khatma completion flow (owner-only, no assignments)', async () => {
  await actAs(alice);
  const fastPartId = (await rows("select p.id from public.khatma_parts p join public.khatmas k on k.id = p.khatma_id where k.title = 'Fast personal' order by p.part_index limit 1"))[0].id;
  await fails('select public.claim_part($1)', [fastPartId], 'not_group');
  await fails('select public.assign_part($1, $2)', [fastPartId, alice], 'not_group');
  await ok('select public.complete_part($1)', [fastPartId]);
  const done = (await rows('select * from public.khatma_parts where id = $1', [fastPartId]))[0];
  assert.equal(done.assigned_to, alice, 'completing an unassigned part auto-assigns the caller');
  assert.equal(done.completed_by, alice);
  await db.query("delete from public.user_achievements where user_id = $1", [alice]);
  const s0 = (await ok('select public.get_user_stats() as s')).rows[0].s;
  assert.ok(s0.achievements.find((a) => a.code === 'first_part').unlockedAt);
  // Bob cannot read Alice's personal khatma.
  await actAs(bob);
  await fails('select * from public.get_khatma_members($1)', [personalId], 'not_found');
});

await db.close();
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
