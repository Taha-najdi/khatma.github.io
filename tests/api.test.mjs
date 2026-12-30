/**
 * End-to-end API tests for the local backend (Express + SQLite).
 * Run: npm run test:api
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'khatma-api-'));
const { app, db } = createApp({
  dataDir: tmp,
  serveStatic: false,
  google: { clientId: '', clientSecret: '' },
});
const server = app.listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;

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
  }
}

class Client {
  constructor() {
    this.cookie = '';
  }
  async req(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) {
      const pair = set.split(';')[0];
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      /* no body */
    }
    return { status: res.status, body: json, error: json?.error?.code };
  }
  get(path) {
    return this.req('GET', path);
  }
  post(path, body) {
    return this.req('POST', path, body ?? {});
  }
  patch(path, body) {
    return this.req('PATCH', path, body);
  }
  put(path, body) {
    return this.req('PUT', path, body);
  }
  del(path) {
    return this.req('DELETE', path);
  }
}

function localDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const alice = new Client();
const bob = new Client();
const carol = new Client();
const anon = new Client();

let groupId;
let groupCode;
let personalId;
let bobPartId;
let alicePartId;
let bobPart3;
let announcementId;

console.log('\nKHATMA API tests');

await test('health check', async () => {
  const r = await anon.get('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

await test('unauthenticated access is rejected', async () => {
  for (const [m, p] of [
    ['GET', '/api/khatmas'],
    ['POST', '/api/khatmas'],
    ['GET', '/api/stats'],
    ['GET', '/api/notifications'],
    ['GET', '/api/explore'],
  ]) {
    const r = await anon.req(m, p, m === 'POST' ? {} : undefined);
    assert.equal(r.status, 401, `${m} ${p}`);
    assert.equal(r.error, 'not_authenticated');
  }
  const me = await anon.get('/api/auth/me');
  assert.equal(me.body.user, null);
});

await test('registration validation', async () => {
  assert.equal((await anon.post('/api/auth/register', { name: 'A', email: 'a@b.co', password: 'password123' })).error, 'invalid_name');
  assert.equal((await anon.post('/api/auth/register', { name: 'Alice', email: 'not-an-email', password: 'password123' })).error, 'invalid_email');
  assert.equal((await anon.post('/api/auth/register', { name: 'Alice', email: 'alice@example.com', password: 'short' })).error, 'weak_password');
});

await test('register, me, logout, login', async () => {
  const r = await alice.post('/api/auth/register', { name: 'Alice', email: 'Alice@Example.com', password: 'password123', language: 'fr' });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.email, 'alice@example.com');
  assert.equal(r.body.user.language, 'fr');
  assert.equal(r.body.user.reminderEnabled, false);
  assert.ok(!('password_hash' in r.body.user));
  assert.ok(alice.cookie?.startsWith('khatma_session='));

  const me = await alice.get('/api/auth/me');
  assert.equal(me.body.user.name, 'Alice');

  const dup = await anon.post('/api/auth/register', { name: 'Alice2', email: 'alice@example.com', password: 'password123' });
  assert.equal(dup.status, 409);
  assert.equal(dup.error, 'email_taken');

  assert.equal((await anon.post('/api/auth/login', { email: 'alice@example.com', password: 'wrongpass1' })).status, 401);

  await alice.post('/api/auth/logout');
  assert.equal((await alice.get('/api/auth/me')).body.user, null);
  const login = await alice.post('/api/auth/login', { email: 'alice@example.com', password: 'password123' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.name, 'Alice');
});

await test('profile preferences update & validation', async () => {
  const r = await alice.patch('/api/me', { name: 'Alice A.', avatarColor: 'gold', language: 'ar', theme: 'dark', palette: 'sapphire' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Alice A.');
  assert.equal(r.body.user.avatarColor, 'gold');
  assert.equal(r.body.user.theme, 'dark');
  assert.equal(r.body.user.palette, 'sapphire');
  assert.equal((await alice.patch('/api/me', { avatarColor: 'neon' })).error, 'invalid_avatar');
  assert.equal((await alice.patch('/api/me', { palette: 'neon' })).error, 'invalid_palette');
  assert.equal((await alice.patch('/api/me', { reminderTime: '25:99' })).error, 'invalid_time');
  assert.equal((await alice.patch('/api/me', {})).error, 'invalid_input');
});

await test('register Bob & Carol', async () => {
  const r1 = await bob.post('/api/auth/register', { name: 'Bob', email: 'bob@example.com', password: 'password123' });
  assert.equal(r1.status, 201);
  const r2 = await carol.post('/api/auth/register', { name: 'Carol', email: 'carol@example.com', password: 'password123' });
  assert.equal(r2.status, 201);
});

await test('create personal khatma with daily portions (validation + coverage)', async () => {
  const bad = [
    [{ title: '', type: 'personal', durationDays: 30, startDate: localDate(), divisionMode: 'daily' }, 'invalid_title'],
    [{ title: 'x', type: 'personal', durationDays: 0, startDate: localDate(), divisionMode: 'daily' }, 'invalid_duration'],
    [{ title: 'x', type: 'personal', durationDays: 400, startDate: localDate(), divisionMode: 'daily' }, 'invalid_duration'],
    [{ title: 'x', type: 'personal', durationDays: 30, startDate: '2026-02-31', divisionMode: 'daily' }, 'invalid_start_date'],
    [{ title: 'x', type: 'personal', durationDays: 30, startDate: localDate(), divisionMode: 'weekly' }, 'invalid_division'],
    [{ title: 'x', type: 'group', durationDays: 30, startDate: localDate(), divisionMode: 'daily' }, 'invalid_division'],
    [{ title: 'x', type: 'team', durationDays: 30, startDate: localDate(), divisionMode: 'daily' }, 'invalid_type'],
  ];
  for (const [body, code] of bad) {
    const r = await alice.post('/api/khatmas', body);
    assert.equal(r.error, code, JSON.stringify(body));
  }

  const r = await alice.post('/api/khatmas', {
    title: 'ختمة رمضان',
    description: 'ختمة شخصية',
    type: 'personal',
    visibility: 'public',
    durationDays: 30,
    startDate: localDate(),
    divisionMode: 'daily',
  });
  assert.equal(r.status, 201);
  const { detail } = r.body;
  personalId = detail.khatma.id;
  assert.equal(detail.khatma.visibility, 'private', 'personal khatmas are always private');
  assert.equal(detail.parts.length, 30);
  assert.equal(detail.parts[0].startPage, 1);
  assert.equal(detail.parts[29].endPage, 604);
  for (let i = 1; i < 30; i++) assert.equal(detail.parts[i].startPage, detail.parts[i - 1].endPage + 1);
  assert.equal(detail.isOwner, true);
  assert.equal(detail.myRole, 'owner');
  assert.equal(detail.members.length, 1);
});

await test('division modes: 7-day, juz, hizb, surah', async () => {
  const r7 = await alice.post('/api/khatmas', { title: '7 days', type: 'personal', durationDays: 7, startDate: localDate(), divisionMode: 'daily' });
  assert.equal(r7.body.detail.parts.length, 7);
  assert.equal(r7.body.detail.parts[0].endPage, 86);
  assert.equal(r7.body.detail.parts[6].startPage, 518);

  const juz = await alice.post('/api/khatmas', { title: 'Juz', type: 'personal', durationDays: 30, startDate: localDate(), divisionMode: 'juz' });
  assert.equal(juz.body.detail.parts.length, 30);
  assert.equal(juz.body.detail.parts[0].startPage, 1);
  assert.equal(juz.body.detail.parts[0].endPage, 21);
  assert.equal(juz.body.detail.parts[29].startPage, 582);
  assert.equal(juz.body.detail.parts[29].endPage, 604);

  const hizb = await alice.post('/api/khatmas', { title: 'Hizb', type: 'personal', durationDays: 60, startDate: localDate(), divisionMode: 'hizb' });
  assert.equal(hizb.body.detail.parts.length, 60);
  assert.equal(hizb.body.detail.parts[0].endPage, 10, 'Hizb 1 covers pages 1-10');
  assert.equal(hizb.body.detail.parts[1].startPage, 11);
  assert.equal(hizb.body.detail.parts[1].endPage, 21, 'Hizb 2 completes Juz 1 on page 21');
  assert.equal(hizb.body.detail.parts[59].endPage, 604);

  const surah = await alice.post('/api/khatmas', { title: 'Surah', type: 'personal', durationDays: 114, startDate: localDate(), divisionMode: 'surah' });
  const sp = surah.body.detail.parts;
  assert.equal(sp.length, 114);
  assert.equal(sp[0].surahNumber, 1);
  assert.equal(sp[0].startPage, 1);
  assert.equal(sp[1].surahNumber, 2);
  assert.equal(sp[1].startPage, 2);
  assert.equal(sp[1].endPage, 49);
  assert.equal(sp[113].surahNumber, 114);
  assert.equal(sp[113].endPage, 604);
});

await test('personal khatma: complete/uncomplete part, progress, history', async () => {
  const d = (await alice.get(`/api/khatmas/${personalId}`)).body.detail;
  const part = d.parts[0];
  const c = await alice.post(`/api/parts/${part.id}/complete`);
  assert.equal(c.status, 200);
  const done = c.body.detail.parts.find((p) => p.id === part.id);
  assert.ok(done.completedAt);
  assert.equal(done.completedBy, d.khatma.ownerId);
  assert.equal(done.assignedTo, d.khatma.ownerId);

  const list = (await alice.get('/api/khatmas')).body.items;
  const mine = list.find((k) => k.id === personalId);
  assert.equal(mine.partsCompleted, 1);
  assert.equal(mine.partsTotal, 30);

  const hist = (await alice.get('/api/history')).body.items;
  assert.equal(hist[0].partId, part.id);
  assert.equal(hist[0].pages, part.endPage - part.startPage + 1);
  assert.equal(hist[0].khatmaTitle, 'ختمة رمضان');
  assert.equal(hist[0].part.kind, 'daily');

  // Idempotent complete
  const c2 = await alice.post(`/api/parts/${part.id}/complete`);
  assert.equal(c2.status, 200);
  assert.equal((await alice.get('/api/history')).body.items.filter((h) => h.partId === part.id).length, 1);

  const u = await alice.post(`/api/parts/${part.id}/uncomplete`);
  assert.equal(u.body.detail.parts.find((p) => p.id === part.id).completedAt, null);
  assert.equal((await alice.get('/api/history')).body.items.filter((h) => h.partId === part.id).length, 0);

  // re-complete for later stats
  await alice.post(`/api/parts/${part.id}/complete`);
});

await test('claims/assignments are rejected on personal khatmas', async () => {
  const d = (await alice.get(`/api/khatmas/${personalId}`)).body.detail;
  const p = d.parts[1];
  assert.equal((await alice.post(`/api/parts/${p.id}/claim`)).error, 'not_group');
  assert.equal((await alice.post(`/api/parts/${p.id}/assign`, { userId: d.khatma.ownerId })).error, 'not_group');
  assert.equal((await bob.get(`/api/khatmas/${personalId}`)).status, 404);
});

await test('personal invite code cannot be used to join', async () => {
  const d = (await alice.get(`/api/khatmas/${personalId}`)).body.detail;
  const r = await bob.post('/api/khatmas/join', { code: d.khatma.inviteCode });
  assert.equal(r.error, 'not_joinable');
  assert.equal((await bob.get(`/api/invites/${d.khatma.inviteCode}`)).status, 404);
});

await test('create group khatma (30 juz, private) + invite preview + join by code', async () => {
  const r = await alice.post('/api/khatmas', {
    title: 'ختمة العائلة',
    description: 'نتعاون على الختمة',
    type: 'group',
    visibility: 'private',
    durationDays: 30,
    startDate: localDate(-2),
    divisionMode: 'juz',
  });
  assert.equal(r.status, 201);
  const { detail } = r.body;
  groupId = detail.khatma.id;
  groupCode = detail.khatma.inviteCode;
  assert.match(groupCode, /^[A-Z0-9]{8}$/);
  assert.equal(detail.parts.length, 30);
  assert.equal(detail.parts[0].juzNumber, 1);

  // private group is hidden from non-members
  assert.equal((await bob.get(`/api/khatmas/${groupId}`)).status, 404);
  assert.equal((await bob.get(`/api/explore`)).body.items.some((i) => i.id === groupId), false);
  assert.equal((await bob.post(`/api/khatmas/${groupId}/join`)).status, 404);

  // invite preview works with the code (case-insensitive, trimmed)
  const prev = await bob.get(`/api/invites/${groupCode.toLowerCase()}`);
  assert.equal(prev.status, 200);
  assert.equal(prev.body.preview.title, 'ختمة العائلة');
  assert.equal(prev.body.preview.ownerName, 'Alice A.');
  assert.equal(prev.body.preview.isMember, false);
  assert.equal(prev.body.preview.partsTotal, 30);
  assert.equal((await bob.get('/api/invites/ZZZZZZZZ')).status, 404);

  // join by code
  const j = await bob.post('/api/khatmas/join', { code: groupCode });
  assert.equal(j.status, 200);
  assert.equal(j.body.khatmaId, groupId);
  // idempotent
  const j2 = await bob.post('/api/khatmas/join', { code: groupCode });
  assert.equal(j2.status, 200);
  const d = (await bob.get(`/api/khatmas/${groupId}`)).body.detail;
  assert.equal(d.members.length, 2);
  assert.equal(d.myRole, 'member');
  assert.equal(d.isOwner, false);
  assert.equal(d.isMember, true);
  assert.equal(d.members[0].role, 'owner');
  // bad code
  assert.equal((await bob.post('/api/khatmas/join', { code: 'NOPE1234' })).status, 404);
  assert.equal((await bob.post('/api/khatmas/join', { code: '!!' })).error, 'invalid_code');
  // owner got a notification
  const notes = (await alice.get('/api/notifications')).body.items;
  assert.equal(notes[0].type, 'member_joined');
  assert.equal(notes[0].data.actorName, 'Bob');
});

await test('part claiming prevents conflicts', async () => {
  let d = (await bob.get(`/api/khatmas/${groupId}`)).body.detail;
  bobPartId = d.parts[0].id;
  alicePartId = d.parts[1].id;
  bobPart3 = d.parts[2].id;

  const claim = await bob.post(`/api/parts/${bobPartId}/claim`);
  assert.equal(claim.status, 200);
  assert.equal(claim.body.detail.parts[0].assignedTo, d.khatma.ownerId ? claim.body.detail.members.find((m) => m.name === 'Bob').userId : null);

  // Alice tries to claim the same part → part_taken
  const conflict = await alice.post(`/api/parts/${bobPartId}/claim`);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.error, 'part_taken');

  // Alice claims part 2
  const a = await alice.post(`/api/parts/${alicePartId}/claim`);
  assert.equal(a.status, 200);
  assert.equal(a.body.detail.parts[1].assignedTo, a.body.detail.khatma.ownerId);

  // Bob cannot release or complete Alice's part
  assert.equal((await bob.post(`/api/parts/${alicePartId}/release`)).error, 'forbidden');
  assert.equal((await bob.post(`/api/parts/${alicePartId}/complete`)).error, 'forbidden');

  // Bob cannot assign (not owner)
  assert.equal((await bob.post(`/api/parts/${bobPart3}/assign`, { userId: 'x' })).error, 'forbidden');
  // Claiming again is harmless
  assert.equal((await bob.post(`/api/parts/${bobPartId}/claim`)).status, 200);
});

await test('owner assignment controls & notifications', async () => {
  let d = (await alice.get(`/api/khatmas/${groupId}`)).body.detail;
  const bobId = d.members.find((m) => m.name === 'Bob').userId;
  const carolId = db.prepare("SELECT id FROM users WHERE email = 'carol@example.com'").get().id;

  // assign part 3 to Bob
  const asg = await alice.post(`/api/parts/${bobPart3}/assign`, { userId: bobId });
  assert.equal(asg.status, 200);
  assert.equal(asg.body.detail.parts[2].assignedTo, bobId);

  const bobNotes = (await bob.get('/api/notifications')).body.items;
  assert.equal(bobNotes[0].type, 'part_assigned');
  assert.equal(bobNotes[0].data.part.partIndex, 3);

  // Carol is not a member → cannot be assigned
  assert.equal((await alice.post(`/api/parts/${bobPart3}/assign`, { userId: carolId })).error, 'not_member');

  // Owner can claim on behalf (assign to self)
  const self = await alice.post(`/api/parts/${d.parts[3].id}/assign`, { userId: d.khatma.ownerId });
  assert.equal(self.body.detail.parts[3].assignedTo, d.khatma.ownerId);

  // Owner can release someone else's pending part by unassigning
  const un = await alice.post(`/api/parts/${bobPart3}/assign`, { userId: null });
  assert.equal(un.body.detail.parts[2].assignedTo, null);

  // reassign to Bob again for later
  await alice.post(`/api/parts/${bobPart3}/assign`, { userId: bobId });
});

await test('completing parts, notifications and activity feed', async () => {
  const bobId = db.prepare("SELECT id FROM users WHERE email = 'bob@example.com'").get().id;

  const c1 = await bob.post(`/api/parts/${bobPartId}/complete`);
  assert.equal(c1.status, 200);
  assert.ok(c1.body.detail.parts[0].completedAt);
  assert.equal(c1.body.detail.parts[0].completedBy, bobId);
  // Alice (owner) notified of Bob's completion
  const aliceNotes = (await alice.get('/api/notifications')).body.items;
  assert.equal(aliceNotes[0].type, 'part_completed');
  assert.equal(aliceNotes[0].data.actorName, 'Bob');
  assert.equal(aliceNotes[0].data.part.partIndex, 1);

  // Completed part cannot be assigned/unassigned
  assert.equal((await alice.post(`/api/parts/${bobPartId}/assign`, { userId: null })).error, 'part_completed');
  assert.equal((await bob.post(`/api/parts/${bobPartId}/release`)).error, 'part_completed');

  // Owner completes own claimed part
  const c2 = await alice.post(`/api/parts/${alicePartId}/complete`);
  assert.equal(c2.status, 200);

  // Owner completes Bob's assigned part on his behalf → Bob gets notified
  const c3 = await alice.post(`/api/parts/${bobPart3}/complete`);
  assert.equal(c3.status, 200);
  const bobNotes = (await bob.get('/api/notifications')).body.items;
  assert.equal(bobNotes[0].type, 'part_completed');
  // Bob cannot uncomplete a part completed by owner? (assigned_to is Bob, so he may) → test owner's part by Bob
  assert.equal((await bob.post(`/api/parts/${alicePartId}/uncomplete`)).error, 'forbidden');

  const act = (await bob.get(`/api/khatmas/${groupId}/activity`)).body.items;
  const types = act.map((a) => a.type);
  for (const expected of ['part_completed', 'part_claimed', 'member_joined', 'khatma_created']) {
    assert.ok(types.includes(expected), `activity includes ${expected}`);
  }
  assert.ok(act[0].actorName);
});

await test('announcements: owner only, members notified', async () => {
  assert.equal((await bob.post(`/api/khatmas/${groupId}/announcements`, { body: 'hi' })).error, 'forbidden');
  assert.equal((await alice.post(`/api/khatmas/${groupId}/announcements`, { body: '' })).error, 'invalid_body');
  const r = await alice.post(`/api/khatmas/${groupId}/announcements`, { body: 'سنختم الليلة بإذن الله' });
  assert.equal(r.status, 201);
  announcementId = r.body.item.id;
  const list = (await bob.get(`/api/khatmas/${groupId}/announcements`)).body.items;
  assert.equal(list.length, 1);
  assert.equal(list[0].authorName, 'Alice A.');
  const bobNotes = (await bob.get('/api/notifications')).body.items;
  assert.equal(bobNotes[0].type, 'announcement');
  assert.equal((await bob.del(`/api/announcements/${announcementId}`)).error, 'forbidden');
  assert.equal((await carol.get(`/api/khatmas/${groupId}/announcements`)).status, 404);
});

await test('public group: explore, join, duplicate join, leave releases parts', async () => {
  const r = await alice.post('/api/khatmas', {
    title: 'ختمة المسجد',
    type: 'group',
    visibility: 'public',
    durationDays: 15,
    startDate: localDate(),
    divisionMode: 'surah',
  });
  const pubId = r.body.detail.khatma.id;
  assert.equal(r.body.detail.parts.length, 114);

  const explore = (await carol.get('/api/explore')).body.items;
  const item = explore.find((i) => i.id === pubId);
  assert.ok(item, 'public khatma visible in explore');
  assert.equal(item.ownerName, 'Alice A.');
  assert.equal(item.memberCount, 1);
  assert.equal(item.partsClaimable, 114);
  assert.equal(item.isMember, false);

  // Non-member can view public khatma but cannot claim/complete parts
  const view = await carol.get(`/api/khatmas/${pubId}`);
  assert.equal(view.status, 200);
  assert.equal(view.body.detail.isMember, false);
  assert.equal((await carol.post(`/api/parts/${view.body.detail.parts[0].id}/claim`)).error, 'not_member');

  // Carol joins via public join
  const j = await carol.post(`/api/khatmas/${pubId}/join`);
  assert.equal(j.status, 200);
  assert.equal(j.body.khatmaId, pubId);
  assert.equal((await carol.post(`/api/khatmas/${pubId}/join`)).status, 200);
  const d = (await carol.get(`/api/khatmas/${pubId}`)).body.detail;
  assert.equal(d.members.length, 2);

  // Carol claims a surah, then leaves → part released
  await carol.post(`/api/parts/${d.parts[0].id}/claim`);
  const leave = await carol.post(`/api/khatmas/${pubId}/leave`);
  assert.equal(leave.status, 200);
  const after = (await alice.get(`/api/khatmas/${pubId}`)).body.detail;
  assert.equal(after.members.length, 1);
  assert.equal(after.parts[0].assignedTo, null);
  assert.ok((await alice.get(`/api/khatmas/${pubId}/activity`)).body.items.some((a) => a.type === 'member_left'));
  assert.equal((await carol.get(`/api/khatmas/${pubId}`)).body.detail.isMember, false);

  // owner cannot leave
  assert.equal((await alice.post(`/api/khatmas/${pubId}/leave`)).error, 'owner_cannot_leave');

  // Bob leaves private group: his pending part is released, completed part stays completed
  const bobLeave = await bob.post(`/api/khatmas/${groupId}/leave`);
  assert.equal(bobLeave.status, 200);
  const g = (await alice.get(`/api/khatmas/${groupId}`)).body.detail;
  assert.equal(g.members.length, 1);
  const p1 = g.parts.find((p) => p.partIndex === 1);
  assert.ok(p1.completedAt);
  assert.equal(p1.assignedTo, null);
  const p4 = g.parts.find((p) => p.partIndex === 4);
  assert.equal(p4.completedAt, null);
  assert.equal((await bob.get(`/api/khatmas/${groupId}`)).status, 404);
});

await test('rejoin, owner removes member, announce delete, ownership transfer', async () => {
  // Bob rejoins private group via code
  const j = await bob.post('/api/khatmas/join', { code: groupCode });
  assert.equal(j.status, 200);
  let d = (await alice.get(`/api/khatmas/${groupId}`)).body.detail;
  const bobId = d.members.find((m) => m.name === 'Bob').userId;

  // owner removes Bob
  const rm = await alice.del(`/api/khatmas/${groupId}/members/${bobId}`);
  assert.equal(rm.status, 200);
  assert.equal(rm.body.detail.members.length, 1);
  assert.equal((await alice.del(`/api/khatmas/${groupId}/members/${d.khatma.ownerId}`)).error, 'cannot_remove_owner');
  const bobNotes = (await bob.get('/api/notifications')).body.items;
  assert.ok(bobNotes.some((n) => n.type === 'removed_from_khatma'));
  // cannot access anymore
  assert.equal((await bob.get(`/api/khatmas/${groupId}`)).status, 404);

  // owner deletes announcement
  assert.equal((await alice.del(`/api/announcements/${announcementId}`)).status, 200);
  assert.equal((await alice.get(`/api/khatmas/${groupId}/announcements`)).body.items.length, 0);

  // transfer ownership to Carol after she joins
  await carol.post('/api/khatmas/join', { code: groupCode });
  d = (await alice.get(`/api/khatmas/${groupId}`)).body.detail;
  const carolId = d.members.find((m) => m.name === 'Carol').userId;
  assert.equal((await bob.post(`/api/khatmas/${groupId}/transfer`, { userId: carolId })).status, 404);
  const t = await alice.post(`/api/khatmas/${groupId}/transfer`, { userId: carolId });
  assert.equal(t.status, 200);
  assert.equal(t.body.detail.khatma.ownerId, carolId);
  assert.equal(t.body.detail.isOwner, false);
  assert.equal(t.body.detail.myRole, 'member');
  // old owner can no longer post announcements, new owner can
  assert.equal((await alice.post(`/api/khatmas/${groupId}/announcements`, { body: 'x' })).error, 'forbidden');
  assert.equal((await carol.post(`/api/khatmas/${groupId}/announcements`, { body: 'مرحباً بالجميع' })).status, 201);
  // old owner can now leave
  assert.equal((await alice.post(`/api/khatmas/${groupId}/leave`)).status, 200);
  // Carol (owner) cannot leave
  assert.equal((await carol.post(`/api/khatmas/${groupId}/leave`)).error, 'owner_cannot_leave');
  // transfer back to Alice isn't possible since she left; continue with Carol as owner.
});

await test('completing all parts marks khatma completed and blocks further joins', async () => {
  // carol is now owner of groupId; complete all remaining parts
  let d = (await carol.get(`/api/khatmas/${groupId}`)).body.detail;
  for (const p of d.parts) {
    if (!p.completedAt) {
      const r = await carol.post(`/api/parts/${p.id}/complete`);
      assert.equal(r.status, 200, `complete part ${p.partIndex}`);
      if (r.body.detail.khatma.completedAt) d = r.body.detail;
    }
  }
  d = (await carol.get(`/api/khatmas/${groupId}`)).body.detail;
  assert.ok(d.khatma.completedAt, 'khatma completedAt set');
  assert.ok(d.parts.every((p) => p.completedAt));
  const act = (await carol.get(`/api/khatmas/${groupId}/activity`)).body.items;
  assert.ok(act.some((a) => a.type === 'khatma_completed'));

  // uncompleting reopens the khatma
  const somePart = d.parts[5];
  const u = await carol.post(`/api/parts/${somePart.id}/uncomplete`);
  assert.equal(u.body.detail.khatma.completedAt, null);
  // complete again
  await carol.post(`/api/parts/${somePart.id}/complete`);

  // joining a completed khatma by code is blocked
  assert.equal((await bob.post('/api/khatmas/join', { code: groupCode })).error, 'khatma_closed');
  // completed public khatmas remain listed but are marked as completed
  const listed = (await bob.get('/api/explore')).body.items;
  assert.ok(listed.some((i) => i.id === groupId) === false, 'private khatma is never listed');
});

await test('reading progress: validation, upsert and resume', async () => {
  assert.equal((await anon.put('/api/reading/progress', { surahNumber: 1, ayahNumber: 1, pageNumber: 1 })).status, 401);
  assert.equal((await bob.get('/api/reading/progress')).body.progress, null);
  assert.equal((await bob.put('/api/reading/progress', { surahNumber: 115, ayahNumber: 1, pageNumber: 1 })).error, 'invalid_reference');
  assert.equal((await bob.put('/api/reading/progress', { surahNumber: 2, ayahNumber: 300, pageNumber: 3 })).error, 'invalid_reference');
  assert.equal((await bob.put('/api/reading/progress', { surahNumber: 2, ayahNumber: 5, pageNumber: 700 })).error, 'invalid_reference');
  const save = await bob.put('/api/reading/progress', { surahNumber: 18, ayahNumber: 10, pageNumber: 296 });
  assert.equal(save.status, 200);
  assert.equal(save.body.progress.pageNumber, 296);
  const save2 = await bob.put('/api/reading/progress', { surahNumber: 36, ayahNumber: 1, pageNumber: 440 });
  const p = (await bob.get('/api/reading/progress')).body.progress;
  assert.equal(p.surahNumber, 36);
  assert.equal(p.pageNumber, 440);
  // Alice's progress is separate
  assert.equal((await alice.get('/api/reading/progress')).body.progress, null);
});

await test('bookmarks: verses, surah favourites and Mushaf pages', async () => {
  const verse = await bob.post('/api/bookmarks', { surahNumber: 2, ayahNumber: 255, pageNumber: 42 });
  assert.equal(verse.status, 201);
  assert.equal(verse.body.item.kind, 'verse', 'ayah bookmark defaults to kind=verse');
  const dup = await bob.post('/api/bookmarks', { surahNumber: 2, ayahNumber: 255, pageNumber: 42 });
  assert.equal(dup.status, 200, 'idempotent bookmark');
  assert.equal(dup.body.item.id, verse.body.item.id);
  const fav = await bob.post('/api/bookmarks', { surahNumber: 18, ayahNumber: null, pageNumber: 293 });
  assert.equal(fav.body.item.kind, 'surah', 'null ayah defaults to kind=surah');
  await bob.post('/api/bookmarks', { surahNumber: 18, ayahNumber: null, pageNumber: 293 });
  assert.equal((await bob.post('/api/bookmarks', { surahNumber: 1, ayahNumber: 99, pageNumber: 1 })).error, 'invalid_reference');

  // Mushaf page bookmarks: unique per page, independent from ayah/surah bookmarks on the same page.
  const pageBm = await bob.post('/api/bookmarks', { surahNumber: 2, ayahNumber: null, pageNumber: 42, kind: 'page' });
  assert.equal(pageBm.status, 201);
  assert.equal(pageBm.body.item.kind, 'page');
  assert.equal(pageBm.body.item.pageNumber, 42);
  assert.equal(pageBm.body.item.ayahNumber, null);
  const pageDup = await bob.post('/api/bookmarks', { surahNumber: 99, ayahNumber: null, pageNumber: 42, kind: 'page' });
  assert.equal(pageDup.status, 200, 'page bookmark is deduplicated by page number');
  assert.equal(pageDup.body.item.id, pageBm.body.item.id);
  assert.equal((await bob.post('/api/bookmarks', { surahNumber: 2, ayahNumber: null, pageNumber: 605, kind: 'page' })).error, 'invalid_reference');
  assert.equal((await bob.post('/api/bookmarks', { surahNumber: 2, ayahNumber: 1, pageNumber: 0, kind: 'page' })).error, 'invalid_reference');

  const list = (await bob.get('/api/bookmarks')).body.items;
  assert.equal(list.length, 3);
  assert.ok(list.some((b) => b.kind === 'verse' && b.ayahNumber === 255 && b.surahNumber === 2));
  assert.ok(list.some((b) => b.kind === 'surah' && b.ayahNumber === null && b.surahNumber === 18));
  assert.ok(list.some((b) => b.kind === 'page' && b.pageNumber === 42));
  // Alice cannot delete Bob's bookmark
  assert.equal((await alice.del(`/api/bookmarks/${list[0].id}`)).status, 404);
  assert.equal((await bob.del(`/api/bookmarks/${list[0].id}`)).status, 200);
  if (list[0].id !== pageBm.body.item.id) {
    assert.equal((await bob.del(`/api/bookmarks/${pageBm.body.item.id}`)).status, 200);
  }
  const left = (await bob.get('/api/bookmarks')).body.items;
  assert.equal(left.length, 2, 'verse bookmark and Surah favourite remain after removing the page bookmark');
  assert.ok(left.every((b) => b.kind !== 'page'));
  assert.ok(left.some((b) => b.kind === 'verse'));
  assert.ok(left.some((b) => b.kind === 'surah'));
});

await test('stats & achievements', async () => {
  const s = (await alice.get('/api/stats')).body.stats;
  assert.ok(s.totalKhatmas >= 6);
  assert.equal(s.weekly.length, 7);
  assert.ok(s.partsCompleted >= 3);
  assert.ok(s.pagesRead >= 21);
  assert.ok(s.dayStreak >= 1);
  assert.ok(s.bestStreak >= 1);
  const unlocked = s.achievements.filter((a) => a.unlockedAt).map((a) => a.code);
  assert.ok(unlocked.includes('first_khatma'));
  assert.ok(unlocked.includes('first_part'));
  assert.ok(unlocked.includes('group_founder'));
  assert.equal(s.achievements.length, 15);
  assert.ok(s.achievements.some((a) => a.code === 'streak_30' && a.unlockedAt === null));
  // Bob: has completed 1 part himself (Juz 1 = 21 pages); parts completed on his behalf count for the actor.
  const sb = (await bob.get('/api/stats')).body.stats;
  assert.equal(sb.partsCompleted, 1);
  assert.equal(sb.pagesRead, 21);
  assert.equal(sb.completedToday, 1);
});

await test('completing a personal khatma unlocks completion achievements', async () => {
  const r = await alice.post('/api/khatmas', { title: 'Week', type: 'personal', durationDays: 7, startDate: localDate(), divisionMode: 'daily' });
  const { khatma, parts } = r.body.detail;
  let last;
  for (const p of parts) last = await alice.post(`/api/parts/${p.id}/complete`);
  assert.ok(last.body.detail.khatma.completedAt, 'personal khatma completed when all parts are done');
  const s = (await alice.get('/api/stats')).body.stats;
  const unlocked = s.achievements.filter((a) => a.unlockedAt).map((a) => a.code);
  assert.ok(unlocked.includes('first_complete'));
  assert.ok(unlocked.includes('pages_604'), '604 pages completed in total');
  assert.equal(s.completedKhatmas, 1);
  const hist = (await alice.get('/api/history')).body.items;
  assert.equal(hist[0].khatmaId, khatma.id);
});

await test('notifications: read, read-all, daily reminder', async () => {
  const list = (await alice.get('/api/notifications')).body.items;
  assert.ok(list.length > 0);
  const unread = list.filter((n) => !n.readAt);
  assert.ok(unread.length > 0);
  assert.equal((await bob.post(`/api/notifications/${unread[0].id}/read`)).status, 404, 'cannot read others notification');
  assert.equal((await alice.post(`/api/notifications/${unread[0].id}/read`)).status, 200);
  await alice.post('/api/notifications/read-all');
  const after = await alice.get('/api/notifications');
  assert.equal(after.body.unread, 0);

  // daily reminder disabled → null
  assert.equal((await alice.post('/api/notifications/daily-reminder')).body.item, null);
  await alice.patch('/api/me', { reminderEnabled: true, reminderTime: '00:00' });
  const first = await alice.post('/api/notifications/daily-reminder');
  assert.equal(first.status, 201);
  assert.equal(first.body.item.type, 'daily_reminder');
  assert.equal(first.body.item.link, '/dashboard');
  const second = await alice.post('/api/notifications/daily-reminder');
  assert.equal(second.body.item, null, 'reminder only once per day');
});

await test('khatma update + delete & history survives deletion', async () => {
  const r = await alice.post('/api/khatmas', { title: 'Temp', type: 'personal', durationDays: 7, startDate: localDate(), divisionMode: 'daily' });
  const id = r.body.detail.khatma.id;
  const part = r.body.detail.parts[0];
  const upd = await alice.patch(`/api/khatmas/${id}`, { title: 'Temp updated', description: 'desc' });
  assert.equal(upd.body.detail.khatma.title, 'Temp updated');
  assert.equal((await bob.patch(`/api/khatmas/${id}`, { title: 'hack' })).status, 404);
  await alice.post(`/api/parts/${part.id}/complete`);
  const before = (await alice.get('/api/stats')).body.stats.pagesRead;
  assert.equal((await alice.del(`/api/khatmas/${id}`)).status, 200);
  assert.equal((await alice.get(`/api/khatmas/${id}`)).status, 404);
  const after = (await alice.get('/api/stats')).body.stats.pagesRead;
  assert.equal(after, before, 'reading history survives khatma deletion');
  const hist = (await alice.get('/api/history')).body.items;
  assert.ok(hist.some((h) => h.khatmaTitle === 'Temp updated'));
});

await test('group deletion notifies other members', async () => {
  const g = await alice.post('/api/khatmas', { title: 'To delete', type: 'group', visibility: 'private', durationDays: 30, startDate: localDate(), divisionMode: 'juz' });
  const id = g.body.detail.khatma.id;
  await bob.post('/api/khatmas/join', { code: g.body.detail.khatma.inviteCode });
  assert.equal((await bob.del(`/api/khatmas/${id}`)).error, 'forbidden');
  assert.equal((await alice.del(`/api/khatmas/${id}`)).status, 200);
  const bobNotes = (await bob.get('/api/notifications')).body.items;
  assert.equal(bobNotes[0].type, 'khatma_deleted');
  assert.equal(bobNotes[0].link, null);
});

await test('realtime SSE delivers khatma + notification events', async () => {
  const controller = new AbortController();
  const res = await fetch(`${base}/api/realtime`, { headers: { Cookie: alice.cookie }, signal: controller.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const events = [];
  const pump = (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const line = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (line) events.push(JSON.parse(line.slice(6)));
        }
      }
    } catch {
      /* aborted */
    }
  })();
  const waitFor = async (pred, ms = 3000) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (events.some(pred)) return true;
      await new Promise((r) => setTimeout(r, 25));
    }
    return false;
  };
  assert.ok(await waitFor((e) => e.type === 'connected'), 'connected event');

  // Alice creates a group; then Bob (needs to be member) → use a fresh group and join Bob.
  const g = await alice.post('/api/khatmas', { title: 'Realtime', type: 'group', visibility: 'private', durationDays: 30, startDate: localDate(), divisionMode: 'juz' });
  const gid = g.body.detail.khatma.id;
  assert.ok(await waitFor((e) => e.type === 'khatma' && e.khatmaId === gid), 'khatma event on create');

  events.length = 0;
  // Bob joins via code → alice should receive a notification event (and khatma event)
  await bob.post('/api/khatmas/join', { code: g.body.detail.khatma.inviteCode });
  assert.ok(await waitFor((e) => e.type === 'notifications'), 'notification event to owner on join');
  assert.ok(await waitFor((e) => e.type === 'khatma' && e.khatmaId === gid), 'khatma event on join');
  controller.abort();
  await pump;
});

await test('auth providers, unconfigured Google OAuth and guest sessions', async () => {
  const anon = new Client();
  const providers = await anon.get('/api/auth/providers');
  assert.equal(providers.status, 200);
  assert.deepEqual(providers.body, { google: false, guest: true });

  const start = await anon.get('/api/auth/google');
  assert.equal(start.status, 503);
  assert.equal(start.error, 'google_not_configured');

  // A browser navigation to the Google entry point goes back to the login page (friendly
  // error), while API callers keep getting the JSON 503 above.
  const browserStart = await fetch(`${base}/api/auth/google?lang=en`, {
    redirect: 'manual',
    headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
  });
  assert.equal(browserStart.status, 302);
  assert.equal(browserStart.headers.get('location'), '/login?oauth=google&error=google_not_configured');

  const cb = await fetch(`${base}/api/auth/google/callback?code=x&state=y`, { redirect: 'manual' });
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/login?oauth=google&error=google_not_configured');

  const g = new Client();
  const guest = await g.post('/api/auth/guest', { language: 'en' });
  assert.equal(guest.status, 201);
  assert.equal(guest.body.user.isGuest, true);
  assert.equal(guest.body.user.name, 'Guest');
  assert.equal(guest.body.user.language, 'en');
  assert.equal(guest.body.user.theme, 'light');
  assert.equal(guest.body.user.palette, 'emerald');
  assert.match(guest.body.user.email, /^guest-[0-9a-f-]+@guest\.khatma\.local$/);

  const me = await g.get('/api/auth/me');
  assert.equal(me.body.user.id, guest.body.user.id);
  assert.equal(me.body.user.isGuest, true);

  const patched = await g.patch('/api/me', { theme: 'dark', palette: 'sapphire', name: 'Visitor' });
  assert.equal(patched.body.user.theme, 'dark');
  assert.equal(patched.body.user.palette, 'sapphire');
  assert.equal(patched.body.user.name, 'Visitor');

  const khatma = await g.post('/api/khatmas', {
    title: 'Guest khatma',
    type: 'personal',
    visibility: 'private',
    durationDays: 7,
    startDate: localDate(),
    divisionMode: 'daily',
  });
  assert.equal(khatma.status, 201);
  assert.equal(khatma.body.detail.isOwner, true);

  const g2 = new Client();
  const guest2 = await g2.post('/api/auth/guest', { language: 'fr' });
  assert.equal(guest2.status, 201);
  assert.notEqual(guest2.body.user.id, guest.body.user.id);
  assert.equal(guest2.body.user.name, 'Invité');
  assert.equal(guest2.body.user.isGuest, true);

  // A guest email is synthetic and cannot be used for password login.
  const login = await g2.post('/api/auth/login', { email: guest2.body.user.email, password: 'anything123' });
  assert.equal(login.status, 401);
  assert.equal(login.error, 'invalid_credentials');

  await g.post('/api/auth/logout', {});
  assert.equal((await g.get('/api/auth/me')).body.user, null);
});

await test('Google OAuth flow (mocked provider): state, sign-up, sign-in, linking, errors', async () => {
  const http = await import('node:http');
  const googleProfile = {
    sub: 'google-sub-1001',
    email: 'New.User@Gmail.com',
    email_verified: true,
    name: 'Nour Google',
  };
  let tokenRequests = 0;
  const mock = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://mock').pathname;
    if (pathname === '/auth') {
      const u = new URL(req.url, 'http://mock');
      const redirect = new URL(u.searchParams.get('redirect_uri'));
      redirect.searchParams.set('code', 'mock-code');
      redirect.searchParams.set('state', u.searchParams.get('state'));
      res.writeHead(302, { Location: redirect.toString() });
      res.end();
      return;
    }
    if (pathname === '/token' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      if (
        form.get('grant_type') !== 'authorization_code' ||
        form.get('code') !== 'mock-code' ||
        form.get('client_id') !== 'test-client' ||
        form.get('client_secret') !== 'test-secret'
      ) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_grant' }));
        return;
      }
      tokenRequests++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock-access-token', token_type: 'Bearer' }));
      return;
    }
    if (pathname === '/userinfo') {
      if (req.headers.authorization !== 'Bearer mock-access-token') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_token' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(googleProfile));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  mock.listen(0, '127.0.0.1');
  await new Promise((r) => mock.once('listening', r));
  const mockBase = `http://127.0.0.1:${mock.address().port}`;

  const tmp2 = mkdtempSync(join(tmpdir(), 'khatma-api-oauth-'));
  const oauth = createApp({
    dataDir: tmp2,
    serveStatic: false,
    google: {
      clientId: 'test-client',
      clientSecret: 'test-secret',
      authUrl: `${mockBase}/auth`,
      tokenUrl: `${mockBase}/token`,
      userinfoUrl: `${mockBase}/userinfo`,
    },
  });
  const oauthServer = oauth.app.listen(0);
  await new Promise((r) => oauthServer.once('listening', r));
  const obase = `http://127.0.0.1:${oauthServer.address().port}`;

  async function begin(next = '/dashboard', lang = 'en') {
    const res = await fetch(`${obase}/api/auth/google?lang=${lang}&next=${encodeURIComponent(next)}`, {
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    const authUrl = new URL(res.headers.get('location'));
    assert.equal(`${authUrl.origin}${authUrl.pathname}`, `${mockBase}/auth`);
    assert.equal(authUrl.searchParams.get('client_id'), 'test-client');
    assert.equal(authUrl.searchParams.get('redirect_uri'), `${obase}/api/auth/google/callback`);
    assert.equal(authUrl.searchParams.get('response_type'), 'code');
    assert.equal(authUrl.searchParams.get('scope'), 'openid email profile');
    const state = authUrl.searchParams.get('state');
    assert.ok(state && state.length >= 32, 'state should be random and long');
    const oauthCookie = res.headers.getSetCookie().find((c) => c.startsWith('khatma_oauth='));
    assert.ok(oauthCookie, 'state cookie set');
    assert.match(oauthCookie, /HttpOnly/);
    // Follow the mock Google consent page: it redirects back with code + state.
    const consent = await fetch(authUrl, { redirect: 'manual' });
    assert.equal(consent.status, 302);
    const callbackUrl = consent.headers.get('location');
    assert.ok(callbackUrl.startsWith(`${obase}/api/auth/google/callback?`));
    const cb = await fetch(callbackUrl, { redirect: 'manual', headers: { Cookie: oauthCookie.split(';')[0] } });
    assert.equal(cb.status, 302);
    const cookies = cb.headers.getSetCookie();
    const session = cookies.find((c) => c.startsWith('khatma_session=') && !c.startsWith('khatma_session=;'));
    return { cb, cookies, session, state, oauthCookie: oauthCookie.split(';')[0] };
  }

  async function meFor(sessionCookie) {
    const res = await fetch(`${obase}/api/auth/me`, { headers: { Cookie: sessionCookie.split(';')[0] } });
    return (await res.json()).user;
  }

  try {
    const providers = await (await fetch(`${obase}/api/auth/providers`)).json();
    assert.deepEqual(providers, { google: true, guest: true });

    // 1) First Google sign-in creates an account, uses the requested language and redirects to next.
    const first = await begin('/khatmas', 'fr');
    assert.equal(first.cb.headers.get('location'), '/khatmas');
    assert.ok(first.session, 'session cookie issued');
    assert.ok(first.cookies.some((c) => c.startsWith('khatma_oauth=;')), 'state cookie cleared');
    const user1 = await meFor(first.session);
    assert.equal(user1.email, 'new.user@gmail.com');
    assert.equal(user1.name, 'Nour Google');
    assert.equal(user1.language, 'fr');
    assert.equal(user1.isGuest, false);
    assert.equal(user1.palette, 'emerald');

    // 2) Signing in again with the same Google account reuses the same user.
    const second = await begin('/dashboard', 'en');
    assert.equal(second.cb.headers.get('location'), '/dashboard');
    const user2 = await meFor(second.session);
    assert.equal(user2.id, user1.id);
    assert.ok(tokenRequests >= 2, 'token endpoint called');

    // 3) An existing email/password account is linked by verified Google email (same user id).
    const reg = await fetch(`${obase}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Existing', email: 'existing@example.com', password: 'Password123!' }),
    });
    assert.equal(reg.status, 201);
    const regUser = (await reg.json()).user;
    googleProfile.sub = 'google-sub-2002';
    googleProfile.email = 'existing@example.com';
    googleProfile.name = 'Existing Google';
    const linked = await begin('/profile', 'en');
    const linkedUser = await meFor(linked.session);
    assert.equal(linkedUser.id, regUser.id);
    assert.equal(linkedUser.name, 'Existing');

    // 4) A different Google identity claiming the same email is rejected (no silent account takeover).
    googleProfile.sub = 'google-sub-9999';
    const hijack = await begin();
    assert.equal(hijack.cb.headers.get('location'), '/login?oauth=google&error=google_failed');
    assert.equal(hijack.session, undefined);

    // 5) Unverified Google email is rejected.
    googleProfile.sub = 'google-sub-3003';
    googleProfile.email = 'unverified@example.com';
    googleProfile.email_verified = false;
    const unverified = await begin();
    assert.equal(unverified.cb.headers.get('location'), '/login?oauth=google&error=google_email_unverified');
    assert.equal(unverified.session, undefined);
    googleProfile.email_verified = true;

    // 6) Missing / mismatched state cookie is rejected.
    const noCookie = await fetch(
      `${obase}/api/auth/google/callback?code=mock-code&state=whatever`,
      { redirect: 'manual' }
    );
    assert.equal(noCookie.status, 302);
    assert.equal(noCookie.headers.get('location'), '/login?oauth=google&error=google_state');
    const wrongCookie = await fetch(`${obase}/api/auth/google/callback?code=mock-code&state=not-the-state`, {
      redirect: 'manual',
      headers: { Cookie: first.oauthCookie },
    });
    assert.equal(wrongCookie.headers.get('location'), '/login?oauth=google&error=google_state');

    // 7) User cancelling on Google's consent screen is reported cleanly.
    const denied = await fetch(`${obase}/api/auth/google/callback?error=access_denied`, {
      redirect: 'manual',
      headers: { Cookie: first.oauthCookie },
    });
    assert.equal(denied.headers.get('location'), '/login?oauth=google&error=google_cancelled');

    // 8) Open-redirect attempts in `next` are neutralised.
    const sneaky = await begin('//evil.example/steal');
    assert.equal(sneaky.cb.headers.get('location'), '/dashboard');
  } finally {
    oauthServer.close();
    oauth.db.close();
    mock.close();
    await new Promise((r) => setTimeout(r, 50));
    try {
      rmSync(tmp2, { recursive: true, force: true });
    } catch {
      /* windows file lock - temp dir is fine to leave */
    }
  }
});

await test('invalid JSON body returns 400', async () => {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.equal(res.status, 400);
  const j = await res.json();
  assert.equal(j.error.code, 'invalid_request');
});

await test('rate limiting on login', async () => {
  const c = new Client();
  let limited = false;
  for (let i = 0; i < 20; i++) {
    const r = await c.post('/api/auth/login', { email: 'bob@example.com', password: 'wrong-password' });
    if (r.status === 429) {
      limited = true;
      break;
    }
  }
  assert.ok(limited, 'login attempts are rate limited');
});

console.log(`\n${passed} passed, ${failed} failed`);
server.close();
db.close();
try {
  rmSync(tmp, { recursive: true, force: true });
} catch {
  /* windows file lock – temp dir is fine to leave */
}
process.exit(failed ? 1 : 0);
