/**
 * End-to-end browser tests for KHATMA.
 *
 * Runs the production build (served by the local backend) and drives three
 * browser contexts (owner, member, visitor) through every major feature:
 * auth, personal khatma + reader + autosave, bookmarks, search, history,
 * group khatma with realtime updates, invites, assignments, announcements,
 * notifications, profile/preferences, languages, themes, responsive layout.
 *
 * Run: npm run test:e2e   (requires `npm run build` first)
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const SHOTS = resolve(__dirname, 'screenshots');
const quran = JSON.parse(readFileSync(resolve(root, 'src/data/quran.json'), 'utf8'));
const ayahText = (s, a) => quran.ayahs.find((x) => x.s === s && x.a === a).t;
const pad3 = (n) => String(n).padStart(3, '0');

/** Tiny PCM WAV so audio tests run deterministically against intercepted recitation URLs. */
function makeWav(seconds) {
  const sampleRate = 8000;
  const samples = Math.floor(sampleRate * seconds);
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const v = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.12 * 32767;
    buf.writeInt16LE(Math.round(v), 44 + i * 2);
  }
  return buf;
}

if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('dist/ not found — run `npm run build` first.');
  process.exit(1);
}
mkdirSync(SHOTS, { recursive: true });

/* ─────────────────────────── test server ─────────────────────────── */

const freePort = () =>
  new Promise((res) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => res(p));
    });
  });

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(join(tmpdir(), 'khatma-e2e-'));

/* Mock Google OAuth provider so the full "Continue with Google" flow runs offline. */
const googleMockProfile = {
  sub: 'e2e-google-sub',
  email: 'amina.google@example.com',
  email_verified: true,
  name: 'Amina Google',
};
const googleMock = createHttpServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/auth') {
    const redirect = new URL(url.searchParams.get('redirect_uri'));
    redirect.searchParams.set('code', 'e2e-auth-code');
    redirect.searchParams.set('state', url.searchParams.get('state'));
    res.writeHead(302, { Location: redirect.toString() });
    res.end();
    return;
  }
  if (url.pathname === '/token' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const form = new URLSearchParams(raw);
    if (form.get('code') !== 'e2e-auth-code' || form.get('client_secret') !== 'e2e-secret') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'invalid_grant' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ access_token: 'e2e-access-token', token_type: 'Bearer' }));
    return;
  }
  if (url.pathname === '/userinfo') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(googleMockProfile));
    return;
  }
  res.writeHead(404);
  res.end();
});
googleMock.listen(0, '127.0.0.1');
await new Promise((r) => googleMock.once('listening', r));
const googleMockBase = `http://127.0.0.1:${googleMock.address().port}`;

const serverLog = [];
const server = spawn(process.execPath, ['server/index.mjs'], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    KHATMA_DATA_DIR: dataDir,
    GOOGLE_CLIENT_ID: 'e2e-client',
    GOOGLE_CLIENT_SECRET: 'e2e-secret',
    GOOGLE_OAUTH_AUTH_URL: `${googleMockBase}/auth`,
    GOOGLE_OAUTH_TOKEN_URL: `${googleMockBase}/token`,
    GOOGLE_OAUTH_USERINFO_URL: `${googleMockBase}/userinfo`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', (d) => serverLog.push(String(d)));
server.stderr.on('data', (d) => serverLog.push(String(d)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {
      /* not ready yet */
    }
    await sleep(150);
  }
  throw new Error(`server did not start:\n${serverLog.join('')}`);
}
await waitForServer();

/* ─────────────────────────── harness ─────────────────────────── */

const problems = [];
const netErrors = [];

function watch(page, label) {
  page.setDefaultTimeout(15000);
  page.on('pageerror', (err) => problems.push(`[pageerror:${label}] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/net::ERR_ABORTED|Failed to load resource/.test(text)) {
      netErrors.push(`[${label}] ${text}`);
      return;
    }
    problems.push(`[console:${label}] ${text}`);
  });
  return page;
}

const browser = await chromium.launch({ headless: true });
const newContext = async (opts = {}) => {
  const ctx = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    ...opts,
  });
  return ctx;
};

async function shot(page, name, opts = {}) {
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true, ...opts });
}

async function waitText(page, text, timeout = 12000) {
  try {
    await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });
  } catch (e) {
    const where = typeof page.url === 'function' ? page.url() : 'locator';
    throw new Error(`expected text "${text}" not visible on ${where}`);
  }
}

async function waitGone(page, text, timeout = 8000) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: 'hidden', timeout });
}

async function waitUrl(page, re, timeout = 12000) {
  try {
    await page.waitForURL(re, { timeout, waitUntil: 'commit' });
  } catch (e) {
    throw new Error(`expected URL matching ${re}, got ${page.url()}`);
  }
}

async function noOverflow(page, label) {
  const o = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  assert.ok(o.sw <= o.iw + 1, `${label}: horizontal overflow (${o.sw}px > ${o.iw}px)`);
}

async function register(page, { name, email, password = 'Password123!' }) {
  await page.goto(`${base}/register`);
  await page.locator('#reg-name').waitFor({ state: 'visible' });
  await page.fill('#reg-name', name);
  await page.fill('#reg-email', email);
  await page.fill('#reg-password', password);
  await page.fill('#reg-confirm', password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await waitUrl(page, /\/dashboard$/);
  await page.locator('h1').first().waitFor({ state: 'visible' });
}

let passed = 0;
let failed = 0;
const failures = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (err) {
    failed++;
    failures.push({ name, error: err });
    console.error(`  ✗ ${name}\n      ${String(err.message || err).split('\n').join('\n      ')}`);
    for (const [label, pg] of Object.entries(pages)) {
      try {
        await pg.screenshot({ path: join(SHOTS, `FAIL-${label}.png`), fullPage: false });
      } catch {
        /* page may be closed */
      }
    }
  }
}

/* ─────────────────────────── shared state ─────────────────────────── */

let pageA;
let pageB;
let pageC;
const ctxs = {};
const pages = {};
let personalId;
let personalStartPage2;
let groupId;
let groupCode;
let inviteUrl;

const EMAIL_A = 'amina@example.com';
const EMAIL_B = 'bilal@example.com';
const EMAIL_C = 'yusuf@example.com';
const PASSWORD = 'Password123!';

console.log('\nKHATMA end-to-end tests (production build + local backend)');

const ctxA = await newContext();
const ctxB = await newContext();
const ctxC = await newContext();
ctxs.A = ctxA;
ctxs.B = ctxB;
ctxs.C = ctxC;
pageA = watch(await ctxA.newPage(), 'A');
pageB = watch(await ctxB.newPage(), 'B');
pageC = watch(await ctxC.newPage(), 'C');
pages.A = pageA;
pages.B = pageB;
pages.C = pageC;

/* ─────────────────────────── landing ─────────────────────────── */

await step('landing page renders, language switcher and theme toggle work', async () => {
  await pageA.goto(`${base}/`);
  await pageA.getByRole('heading', { level: 1 }).first().waitFor({ state: 'visible' });
  await waitText(pageA, 'Gather around');
  await waitText(pageA, 'Start your khatma');
  assert.equal(await pageA.locator('html').getAttribute('lang'), 'en');
  assert.equal(await pageA.locator('html').getAttribute('dir'), 'ltr');
  await noOverflow(pageA, 'landing desktop');
  await shot(pageA, '01-landing-en-light');

  // Language → Français
  await pageA.locator('header button[aria-label="Language"], button[aria-label="Language"]').first().click();
  await pageA.getByRole('menuitemradio', { name: 'Français' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'fr');
  assert.equal(await pageA.locator('html').getAttribute('dir'), 'ltr');
  await waitText(pageA, 'Se réunir autour');

  // Language → العربية (RTL)
  await pageA.locator('button[aria-label="Langue"]').first().click();
  await pageA.getByRole('menuitemradio', { name: 'العربية' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl');

  // Back to English
  await pageA.locator('button[aria-label="اللغة"]').first().click();
  await pageA.getByRole('menuitemradio', { name: 'English' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr');

  // Theme toggle (light → dark → light)
  await pageA.locator('button[aria-label="Dark"]').first().click();
  await pageA.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await shot(pageA, '02-landing-en-dark');
  await pageA.locator('button[aria-label="Light"]').first().click();
  await pageA.waitForFunction(() => !document.documentElement.classList.contains('dark'));
});

/* ─────────────────────────── auth + personal khatma ─────────────────────────── */

await step('register user A (Amina) and land on the dashboard', async () => {
  await pageA.goto(`${base}/`);
  await pageA.getByRole('link', { name: /Start your khatma/i }).first().click();
  await waitUrl(pageA, /\/register$/);
  await pageA.fill('#reg-name', 'Amina');
  await pageA.fill('#reg-email', EMAIL_A);
  await pageA.fill('#reg-password', PASSWORD);
  await pageA.fill('#reg-confirm', PASSWORD);
  await shot(pageA, '03-register');
  // Client-side validation: mismatched passwords.
  await pageA.fill('#reg-confirm', 'Different123!');
  await pageA.getByRole('button', { name: 'Create account' }).click();
  await pageA.getByRole('alert').filter({ hasText: 'Passwords do not match' }).waitFor({ state: 'visible' });
  await pageA.fill('#reg-confirm', PASSWORD);
  await pageA.getByRole('button', { name: 'Create account' }).click();
  await waitUrl(pageA, /\/dashboard$/);
  await waitText(pageA, 'Welcome, Amina');
  await waitText(pageA, 'Start your first khatma');
  await noOverflow(pageA, 'dashboard empty');
  await shot(pageA, '04-dashboard-empty');
});

await step('create a personal 30-day khatma with daily portions', async () => {
  await pageA.goto(`${base}/khatmas/new`);
  await pageA.locator('#k-title').waitFor({ state: 'visible' });
  // Validation: empty title is rejected on the client.
  await pageA.getByRole('button', { name: 'Create khatma' }).click();
  await pageA.getByRole('alert').filter({ hasText: 'Enter a khatma title' }).waitFor({ state: 'visible' });

  await pageA.fill('#k-title', 'My 30-day khatma');
  await pageA.fill('#k-desc', 'A daily portion of the Quran');
  await pageA.getByRole('button', { name: '30 days', exact: true }).click();
  const daily = pageA.getByRole('button', { name: /Daily portion \(pages\)/ });
  assert.equal(await daily.getAttribute('aria-pressed'), 'true');
  await waitText(pageA, '30 Portions');
  await waitText(pageA, '20.1 pages / day');
  await shot(pageA, '05-create-khatma-personal');

  await pageA.getByRole('button', { name: 'Create khatma' }).click();
  await waitUrl(pageA, /\/khatmas\/[0-9a-f-]{36}$/);
  personalId = pageA.url().split('/').pop();
  await pageA.getByRole('heading', { name: 'My 30-day khatma' }).waitFor({ state: 'visible' });
  await waitText(pageA, "Today’s portion");
  await waitText(pageA, '0 of 30 portions');
  await pageA.getByText('Daily', { exact: true }).first().waitFor({ state: 'visible' });
  await shot(pageA, '06-khatma-personal');
});

await step('mark the first portion as read and see progress update', async () => {
  await pageA.getByRole('button', { name: 'Mark as read' }).first().click();
  await waitText(pageA, 'May Allah accept it! Portion recorded.');
  await waitText(pageA, '1 of 30 portions');
  await waitText(pageA, "You completed today’s portion");
  // "Completed" filter chip should now show 1.
  const completedChip = pageA.getByRole('button', { name: /^Completed\s+1$/ });
  await completedChip.waitFor({ state: 'visible' });
  // Undo and redo to exercise both actions.
  await pageA.getByRole('button', { name: 'Undo' }).first().click();
  await waitText(pageA, 'Completion undone.');
  await waitText(pageA, '0 of 30 portions');
  await pageA.getByRole('button', { name: 'Mark as read' }).first().click();
  await waitText(pageA, '1 of 30 portions');
  await shot(pageA, '07-khatma-personal-after-reading');
});

await step('open the Mushaf from “Read now”, verify text, autosave and paging', async () => {
  // Part 1 is completed, so the first “Read now” is Day 2 (starts at page 21).
  const readNow = pageA.getByRole('link', { name: 'Read now' }).first();
  await readNow.click();
  await waitUrl(pageA, /\/quran\/page\/\d+\?from=khatma&khatmaId=/);
  const pageNum = Number(pageA.url().match(/\/quran\/page\/(\d+)/)[1]);
  assert.equal(pageNum, 21, 'Day 2 starts on page 21 for a 30-day daily khatma');
  personalStartPage2 = pageNum;
  await pageA.getByRole('heading', { name: 'Page 21 of 604' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'From khatma: My 30-day khatma');
  await waitText(pageA, 'Juz 1 · Hizb 2');

  // Verified Quran text for the first ayah of the page is rendered verbatim.
  const first = quran.ayahs.find((a) => a.p === pageNum);
  await pageA.locator('main .ayah-flow').first().waitFor({ state: 'visible' });
  const rendered = await pageA.locator('main .ayah-flow').first().innerText();
  assert.ok(rendered.includes(first.t), `page ${pageNum} should render ayah ${first.s}:${first.a} verbatim`);

  // Autosave indicator appears after the debounce.
  await waitText(pageA, 'Position saved', 6000);
  await shot(pageA, '08-reader-page-21');

  // Next / previous page.
  await pageA.getByRole('button', { name: 'Next page' }).first().click();
  await waitUrl(pageA, /\/quran\/page\/22\?/);
  await pageA.getByRole('heading', { name: 'Page 22 of 604' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Juz 2 · Hizb 3');
  await waitText(pageA, 'Position saved', 6000);
  await pageA.getByRole('button', { name: 'Previous page' }).first().click();
  await waitUrl(pageA, /\/quran\/page\/21\?/);

  // Keyboard navigation.
  await pageA.keyboard.press('ArrowRight');
  await waitUrl(pageA, /\/quran\/page\/22\?/);
  await pageA.keyboard.press('ArrowLeft');
  await waitUrl(pageA, /\/quran\/page\/21\?/);

  // Font size controls.
  await pageA.getByRole('button', { name: 'Increase font size' }).click();
  await shot(pageA, '09-reader-font-increased', { fullPage: false });

  // Let the debounced autosave persist page 21 as the last read position.
  await sleep(900);
  await waitText(pageA, 'Position saved', 6000);

  // Back to the khatma through the context banner.
  await pageA.getByRole('link', { name: 'Open', exact: true }).first().click();
  await waitUrl(pageA, new RegExp(`/khatmas/${personalId}$`));
  await pageA.getByRole('heading', { name: 'My 30-day khatma' }).waitFor({ state: 'visible' });
});

/* ─────────────────────────── Quran hub, readers, search ─────────────────────────── */

await step('Quran hub, Surah reader, bookmark and favourite', async () => {
  await pageA.goto(`${base}/quran`);
  await pageA.getByRole('heading', { name: 'The Holy Mushaf' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Al-Faatiha');
  // Continue-reading card should reflect the autosaved position (page 21, Surah 2 ayah 135).
  await waitText(pageA, 'Continue reading');
  await waitText(pageA, 'Continue from page 21');
  await shot(pageA, '10-quran-hub');

  // Open Surah 1 from the hub list.
  const surahLink = pageA.locator('a[href="/quran/surah/1"]').first();
  await surahLink.waitFor({ state: 'visible' });
  await surahLink.click();
  await waitUrl(pageA, /\/quran\/surah\/1$/);
  await pageA.getByRole('heading', { name: 'Al-Faatiha' }).waitFor({ state: 'visible' });
  const firstAyah = ayahText(1, 1);
  await pageA.locator('main .quran-text').first().waitFor({ state: 'visible' });
  assert.ok((await pageA.locator('main .quran-text').first().innerText()).includes(firstAyah), 'Surah 1 ayah 1 text must be verbatim');

  // Bookmark ayah 1.
  const bmBtn = pageA.locator('#ayah-1-1 button[aria-label="Bookmark verse"]');
  await bmBtn.click();
  await waitText(pageA, 'Bookmark saved.');
  await pageA.locator('#ayah-1-1 button[aria-label="Remove bookmark"]').waitFor({ state: 'visible' });

  // Add the Surah to favourites.
  await pageA.getByRole('button', { name: 'Add Surah to favourites' }).click();
  await waitText(pageA, 'Added to favourites.');
  await pageA.getByRole('button', { name: 'Remove from favourites' }).waitFor({ state: 'visible' });
  await shot(pageA, '11-surah-reader-al-fatiha');

  // Next Surah button.
  await pageA.getByRole('button', { name: /Next Surah/ }).first().click();
  await waitUrl(pageA, /\/quran\/surah\/2$/);
  await pageA.getByRole('heading', { name: /Al-Baqara/ }).waitFor({ state: 'visible' });
});

await step('Juz reader and verse search', async () => {
  await pageA.goto(`${base}/quran/juz/1`);
  await pageA.locator('main .quran-text').first().waitFor({ state: 'visible' });
  assert.ok((await pageA.locator('main .quran-text').first().innerText()).includes(ayahText(1, 1)), 'Juz 1 starts with Al-Fatiha 1');
  await waitText(pageA, 'Juz 1');
  await shot(pageA, '12-juz-reader');

  await pageA.goto(`${base}/quran`);
  await pageA.getByRole('heading', { name: 'The Holy Mushaf' }).waitFor({ state: 'visible' });
  const hubSearch = pageA.locator('main input[type="search"]').first();
  await hubSearch.fill('الرحمن');
  await hubSearch.press('Enter');
  await waitUrl(pageA, /\/quran\/search\?q=/);
  await waitText(pageA, 'Search results for “الرحمن”');
  await waitText(pageA, 'Verses (');
  const verseLinks = pageA.locator('a[href*="/quran/page/"][href*="ayah="]');
  await verseLinks.first().waitFor({ state: 'visible' });
  assert.ok((await verseLinks.count()) > 5, 'search should return several verses for Ar-Rahman');
  await shot(pageA, '13-search-results');

  // Open the first result and verify the target ayah is highlighted on the reader page.
  const href = await verseLinks.first().getAttribute('href');
  await verseLinks.first().click();
  await waitUrl(pageA, /\/quran\/page\/\d+\?ayah=\d+:\d+/);
  await pageA.locator('[id^="mushaf-ayah-"]').first().waitFor({ state: 'visible' });
  await waitText(pageA, 'Read the full Surah');
  assert.ok(href.includes('ayah='));
});

await step('bookmarks page shows the saved verse and favourite Surah', async () => {
  await pageA.goto(`${base}/bookmarks`);
  await pageA.getByRole('heading', { name: 'Bookmarks' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Al-Faatiha');
  await waitText(pageA, 'Surah 1 · Ayah 1');
  await waitText(pageA, 'Page 1');
  await shot(pageA, '14-bookmarks-verses');

  await pageA.getByRole('button', { name: /^Surahs\s+1$/ }).click();
  await pageA.locator('article').filter({ hasText: 'Al-Faatiha' }).first().waitFor({ state: 'visible' });

  // Removing from bookmarks with the UI updates the list.
  await pageA.getByRole('button', { name: /^Verses\s+1$/ }).click();
  await pageA.locator('article').first().getByRole('button', { name: 'Remove' }).click();
  await waitText(pageA, 'Removed from bookmarks.');
  await waitText(pageA, 'No saved verses');
});

await step('Mushaf page bookmark: save, persist, open from bookmarks and remove', async () => {
  await pageA.goto(`${base}/quran/page/21`);
  await pageA.getByRole('heading', { name: 'Page 21 of 604' }).waitFor({ state: 'visible' });
  await pageA.locator('main .ayah-flow').first().waitFor({ state: 'visible' });
  await pageA.getByRole('button', { name: 'Bookmark page' }).click();
  await waitText(pageA, 'Page bookmarked.');
  await pageA.getByRole('button', { name: 'Remove page bookmark' }).waitFor({ state: 'visible' });
  await shot(pageA, '14b-reader-page-bookmarked');

  // Persisted server-side: a full reload keeps the page bookmarked.
  await pageA.reload();
  await pageA.getByRole('button', { name: 'Remove page bookmark' }).waitFor({ state: 'visible' });

  // Listed on the Bookmarks page under the new Pages tab with a direct link to the Mushaf page.
  await pageA.goto(`${base}/bookmarks`);
  await pageA.getByRole('heading', { name: 'Bookmarks' }).waitFor({ state: 'visible' });
  await pageA.getByRole('button', { name: /^Pages\s+1$/ }).click();
  const pageCard = pageA.locator('article').filter({ hasText: 'Page 21' }).first();
  await pageCard.waitFor({ state: 'visible' });
  await waitText(pageA, 'Starts at Al-Baqara');
  await shot(pageA, '14c-bookmarks-pages');
  await pageCard.getByRole('link', { name: 'Open' }).click();
  await waitUrl(pageA, /\/quran\/page\/21$/);
  await pageA.getByRole('button', { name: 'Remove page bookmark' }).waitFor({ state: 'visible' });
  await shot(pageA, '14c2-reader-page-21-ornate');

  // Removing the page bookmark restores the add button and empties the Pages tab.
  await pageA.getByRole('button', { name: 'Remove page bookmark' }).click();
  await waitText(pageA, 'Page bookmark removed.');
  await pageA.getByRole('button', { name: 'Bookmark page' }).waitFor({ state: 'visible' });
  await pageA.goto(`${base}/bookmarks`);
  await pageA.getByRole('button', { name: /^Pages\s+0$/ }).click();
  await waitText(pageA, 'No bookmarked pages');
});

await step('Quran audio player: 10 reciters, transport, repeat/speed and playback across pages', async () => {
  const longWav = makeWav(8);
  const shortWav = makeWav(0.55);
  let wavMode = 'long';
  const requests = [];
  const audioRoute = async (route) => {
    requests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'audio/wav',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      body: wavMode === 'short' ? shortWav : longWav,
    });
  };
  const waitRequest = async (pred, label) => {
    const started = Date.now();
    while (Date.now() - started < 6000) {
      if (requests.some(pred)) return;
      await sleep(50);
    }
    throw new Error(`audio request not seen: ${label}\nseen: ${requests.slice(-6).join('\n')}`);
  };
  await pageA.route('https://everyayah.com/**', audioRoute);
  await pageA.route('https://cdn.islamic.network/**', audioRoute);

  // Open the player from the Quran hub banner.
  await pageA.goto(`${base}/quran`);
  await pageA.getByRole('heading', { name: 'The Holy Mushaf' }).waitFor({ state: 'visible' });
  await pageA.locator('main').getByRole('button', { name: 'Listen', exact: true }).click();
  const dialog = pageA.getByRole('dialog', { name: 'Listen to the Holy Quran' });
  await dialog.waitFor({ state: 'visible' });

  // All ten reciters are offered by name.
  const reciterNames = [
    'Mishary Rashid Alafasy',
    'Abdul Rahman Al-Sudais',
    'Saud Al-Shuraim',
    'Maher Al-Muaiqly',
    'Yasser Al-Dosari',
    'Abdul Basit Abdus Samad',
    'Mahmoud Khalil Al-Husary',
    'Muhammad Siddiq Al-Minshawi',
    'Hani Ar-Rifai',
    'Nasser Al-Qatami',
  ];
  for (const name of reciterNames) {
    await dialog.getByRole('button', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).waitFor({ state: 'visible' });
  }
  assert.equal(await dialog.locator('select option').count(), 114, 'surah selector lists all 114 Surahs');

  // Select a reciter; the choice is stored for next visits.
  const yasser = dialog.getByRole('button', { name: /Yasser Al-Dosari/ });
  await yasser.click();
  assert.equal(await yasser.getAttribute('aria-pressed'), 'true');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.reciter')), 'yasser');

  // Choose Surah 112: playback starts with the chosen reciter's EveryAyah URL.
  await dialog.getByLabel('Choose a Surah').selectOption('112');
  await dialog.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await waitText(dialog, 'Ayah 1 of 4');
  await waitRequest((u) => u === 'https://everyayah.com/data/Yasser_Ad-Dussary_128kbps/112001.mp3', 'Surah 112 ayah 1');
  await pageA.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="Playback progress"]');
    return !!el && Number(el.max) > 5;
  });
  await shot(pageA, '14d-audio-player');

  // Next / previous verse controls.
  await dialog.getByRole('button', { name: 'Next verse' }).click();
  await waitText(dialog, 'Ayah 2 of 4');
  await waitRequest((u) => u.endsWith('/Yasser_Ad-Dussary_128kbps/112002.mp3'), 'next verse');
  await dialog.getByRole('button', { name: 'Previous verse' }).click();
  await waitText(dialog, 'Ayah 1 of 4');
  await waitRequest((u) => u.endsWith('/Yasser_Ad-Dussary_128kbps/112001.mp3'), 'previous verse');

  // Changing the reciter mid-playback restarts the same ayah with the new voice.
  await dialog.getByRole('button', { name: /Mahmoud Khalil Al-Husary/ }).click();
  await waitRequest((u) => u === 'https://everyayah.com/data/Husary_128kbps/112001.mp3', 'reciter change → Husary');
  await dialog.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await waitText(dialog, 'Ayah 1 of 4');
  await yasser.click();
  await waitRequest((u) => u === 'https://everyayah.com/data/Yasser_Ad-Dussary_128kbps/112001.mp3' && requests.filter((x) => x === u).length >= 2, 'reciter change → Yasser');

  // Playback speed, repeat mode and seeking.
  const speedBtn = dialog.getByRole('button', { name: '1.5×', exact: true });
  await speedBtn.click();
  assert.equal(await speedBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.speed')), '1.5');
  const repeatVerseBtn = dialog.getByRole('button', { name: 'Repeat verse' });
  await repeatVerseBtn.click();
  assert.equal(await repeatVerseBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.repeat')), 'verse');
  const range = dialog.getByLabel('Playback progress');
  await range.fill('3');
  await sleep(150);
  const seeked = Number(await range.inputValue());
  assert.ok(seeked >= 2.5 && seeked <= 4.5, `seeking should move the progress bar near 3s, got ${seeked}`);

  // Collapse to the persistent mini player: playback continues.
  await dialog.getByRole('button', { name: 'Close player', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  const bar = pageA.getByRole('region', { name: 'Quran Audio' });
  await bar.waitFor({ state: 'visible' });
  await waitText(bar, 'Al-Ikhlaas');
  await waitText(bar, 'Yasser Al-Dosari');
  await bar.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });

  // Audio keeps playing while turning Mushaf pages.
  await pageA.getByRole('link', { name: /Continue from page 21/ }).click();
  await waitUrl(pageA, /\/quran\/page\/21\?ayah=/);
  await pageA.locator('main .ayah-flow').first().waitFor({ state: 'visible' });
  await bar.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await pageA.getByRole('button', { name: 'Next page' }).first().click();
  await waitUrl(pageA, /\/quran\/page\/22/);
  await pageA.locator('main .ayah-flow').first().waitFor({ state: 'visible' });
  await waitText(bar, 'Al-Ikhlaas');
  assert.equal(await bar.getByRole('button', { name: 'Pause recitation' }).isVisible(), true, 'playback survives Mushaf page navigation');

  // Tapping a verse on the Mushaf recites it and highlights the playing ayah.
  const firstOnPage22 = quran.ayahs.find((a) => a.p === 22);
  await pageA.locator('main .ayah-unit').first().click();
  await waitText(bar, 'Al-Baqara');
  await waitRequest(
    (u) => u.endsWith(`/Yasser_Ad-Dussary_128kbps/${pad3(firstOnPage22.s)}${pad3(firstOnPage22.a)}.mp3`),
    'clicked Mushaf ayah'
  );
  await pageA.locator('main .ayah-unit.ayah-playing').first().waitFor({ state: 'visible' });
  await shot(pageA, '14e-audio-playing-on-mushaf');

  // Client-side navigation to the Surah reader keeps the audio playing; verse button reflects it.
  await pageA.locator('a[href="/quran"]').first().click();
  await pageA.getByRole('heading', { name: 'The Holy Mushaf' }).waitFor({ state: 'visible' });
  await pageA.locator('a[href="/quran/surah/1"]').first().click();
  await waitUrl(pageA, /\/quran\/surah\/1$/);
  await pageA.getByRole('heading', { name: 'Al-Faatiha' }).waitFor({ state: 'visible' });
  await bar.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await pageA.locator('#ayah-1-1 button[aria-label="Play recitation"]').click();
  await pageA.locator('#ayah-1-1 button[aria-label="Pause recitation"]').waitFor({ state: 'visible' });
  await waitRequest((u) => u.endsWith('/Yasser_Ad-Dussary_128kbps/001001.mp3'), 'Surah 1 ayah 1 from the verse card');

  // Reopen the full player: repeat-verse loops on ayah 1, then repeat-off auto-advances.
  await pageA.locator('header').getByRole('button', { name: 'Open Quran audio player' }).click();
  await dialog.waitFor({ state: 'visible' });
  await waitText(dialog, 'Ayah 1 of 7');
  wavMode = 'short';
  await dialog.getByRole('button', { name: /^Play Surah/ }).click();
  await dialog.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await sleep(2300);
  assert.equal(await dialog.getByText('Ayah 1 of 7').first().isVisible(), true, 'repeat verse keeps reciting ayah 1');
  await dialog.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await dialog.getByRole('button', { name: 'Off', exact: true }).click();
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.repeat')), 'off');
  await dialog.getByRole('button', { name: /^Play Surah/ }).click();
  await waitText(dialog, 'Ayah 2 of 7', 8000);
  await dialog.getByRole('button', { name: 'Repeat Surah' }).click();
  assert.equal(await dialog.getByRole('button', { name: 'Repeat Surah' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.repeat')), 'surah');
  await dialog.getByRole('button', { name: 'Off', exact: true }).click();
  wavMode = 'long';

  // Stop closes the player and removes the mini bar.
  await dialog.getByRole('button', { name: 'Stop and close player' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await bar.waitFor({ state: 'hidden' });

  // Selected reciter and playback speed survive a full reload.
  await pageA.reload();
  await pageA.getByRole('heading', { name: 'Al-Faatiha' }).waitFor({ state: 'visible' });
  await pageA.locator('header').getByRole('button', { name: 'Open Quran audio player' }).click();
  await dialog.waitFor({ state: 'visible' });
  assert.equal(await dialog.getByRole('button', { name: /Yasser Al-Dosari/ }).getAttribute('aria-pressed'), 'true', 'reciter is remembered');
  assert.equal(await dialog.getByRole('button', { name: '1.5×', exact: true }).getAttribute('aria-pressed'), 'true', 'speed is remembered');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.reciter')), 'yasser');
  assert.equal(await pageA.evaluate(() => localStorage.getItem('khatma.audio.speed')), '1.5');

  // Error state + retry: abort the MP3 request, restore the network, then retry.
  await pageA.route('https://everyayah.com/**', (route) => route.abort('failed'));
  await dialog.getByLabel('Choose a Surah').selectOption('112');
  await waitText(dialog, 'Could not load this recitation', 10000);
  await shot(pageA, '14f-audio-error');
  await pageA.unroute('https://everyayah.com/**');
  await pageA.route('https://everyayah.com/**', audioRoute);
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await dialog.getByRole('button', { name: 'Pause recitation' }).waitFor({ state: 'visible' });
  await waitText(dialog, 'Ayah 1 of 4');
  await dialog.getByRole('button', { name: 'Close player', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });

  // Stop playback and remove the test audio routes before the remaining steps.
  await bar.getByRole('button', { name: 'Stop and close player' }).click();
  await bar.waitFor({ state: 'hidden' });
  await pageA.unroute('https://everyayah.com/**');
  await pageA.unroute('https://cdn.islamic.network/**');
});

await step('reading history lists the completed portion', async () => {
  await pageA.goto(`${base}/history`);
  await pageA.getByRole('heading', { name: 'Reading history' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'You completed Day 1');
  await waitText(pageA, 'From the khatma “My 30-day khatma”');
  await waitText(pageA, 'Total pages read');
  await waitText(pageA, 'Completed portions');
  // 20 pages for day 1 of a 30-day khatma.
  const text = await pageA.locator('main').innerText();
  assert.ok(/\b20\b/.test(text), 'history should show 20 pages read');
  await shot(pageA, '15-history');
});

await step('dashboard shows active khatma, resume card and stats', async () => {
  await pageA.goto(`${base}/dashboard`);
  await waitText(pageA, 'Welcome, Amina');
  await waitText(pageA, 'My 30-day khatma');
  await waitText(pageA, 'Continue reading');
  await waitText(pageA, 'Your week');
  await waitText(pageA, 'Your achievements');
  // Unlocked so far: first_khatma and first_part → 2 of 15.
  await waitText(pageA, '2 of 15');
  await noOverflow(pageA, 'dashboard with data');
  await shot(pageA, '16-dashboard');
});

/* ─────────────────────────── group khatma ─────────────────────────── */

await step('create a private group khatma (Juz division) and open the invite modal', async () => {
  await pageA.goto(`${base}/khatmas/new`);
  await pageA.locator('#k-title').waitFor({ state: 'visible' });
  await pageA.getByRole('button', { name: /Group khatma/ }).click();
  await pageA.fill('#k-title', 'Ramadan group');
  await pageA.fill('#k-desc', 'Read together');
  // Group khatmas force a Juz / Hizb / Surah division; Juz is preselected.
  assert.equal(await pageA.getByRole('button', { name: /Juz \(30\)/ }).getAttribute('aria-pressed'), 'true');
  assert.equal(await pageA.getByRole('button', { name: /Daily portion \(pages\)/ }).isDisabled(), true);
  await waitText(pageA, '30 Portions');
  await waitText(pageA, 'Group khatmas are divided by Juz');
  await pageA.getByRole('button', { name: 'Custom' }).click();
  await pageA.fill('#k-custom-days', '30');
  await shot(pageA, '17-create-khatma-group');

  await pageA.getByRole('button', { name: 'Create khatma' }).click();
  await waitUrl(pageA, /\/khatmas\/[0-9a-f-]{36}$/);
  groupId = pageA.url().split('/').pop();
  assert.notEqual(groupId, personalId);
  await pageA.getByRole('heading', { name: 'Ramadan group' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Owner');
  await waitText(pageA, 'Private');
  await waitText(pageA, '0 of 30 portions');
  await shot(pageA, '18-khatma-group-owner');

  // Invite modal exposes the code and the join link.
  await pageA.getByRole('button', { name: 'Invite', exact: true }).click();
  const dialog = pageA.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  groupCode = (await dialog.locator('p.font-mono').innerText()).trim();
  assert.match(groupCode, /^[A-Z0-9]{8}$/);
  inviteUrl = await dialog.locator('#invite-link').inputValue();
  assert.equal(inviteUrl, `${base}/join/${groupCode}`);
  await shot(pageA, '19-invite-modal', { fullPage: false });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialog.waitFor({ state: 'hidden' });
});

await step('owner posts an announcement', async () => {
  await pageA.getByPlaceholder('Write an announcement for the khatma members…').fill('Let us finish Juz 1 tonight, in sha Allah.');
  await pageA.getByRole('button', { name: 'Post announcement' }).click();
  await waitText(pageA, 'Announcement posted.');
  await waitText(pageA, 'Let us finish Juz 1 tonight, in sha Allah.');
});

await step('user B registers and joins the private group through the invite link', async () => {
  await register(pageB, { name: 'Bilal', email: EMAIL_B });
  await pageB.goto(inviteUrl);
  await waitText(pageB, 'Amina invites you to join');
  await pageB.getByRole('heading', { name: 'Ramadan group' }).waitFor({ state: 'visible' });
  await waitText(pageB, 'Members');
  await shot(pageB, '20-join-page');
  await pageB.getByRole('button', { name: 'Join khatma' }).click();
  await waitUrl(pageB, new RegExp(`/khatmas/${groupId}$`));
  await pageB.getByRole('heading', { name: 'Ramadan group' }).waitFor({ state: 'visible' });
  await waitText(pageB, 'Let us finish Juz 1 tonight');
  await waitText(pageB, '0 of 30 portions');
  // Non-owners do not see owner controls.
  assert.equal(await pageB.getByRole('button', { name: 'Invite', exact: true }).count(), 0);
  assert.equal(await pageB.getByRole('button', { name: 'Post announcement' }).count(), 0);
  await shot(pageB, '21-khatma-group-member');
});

await step('realtime: owner sees the new member and receives a notification', async () => {
  await pageA.bringToFront();
  await waitText(pageA, '2 members', 15000);
  const membersSection = pageA.locator('section', { has: pageA.getByRole('heading', { name: /Members/ }) });
  await membersSection.getByText('Bilal', { exact: true }).first().waitFor({ state: 'visible', timeout: 8000 });

  const bell = pageA.locator('header button[aria-label="Notifications"]');
  await bell.click();
  await waitText(pageA, 'New member');
  await waitText(pageA, 'Bilal joined the khatma “Ramadan group”.');
  await shot(pageA, '22-owner-notifications-popover', { fullPage: false });
  await bell.click();
  await pageA.getByText('Bilal joined the khatma “Ramadan group”.').waitFor({ state: 'hidden', timeout: 5000 });
  await pageA.locator('h1').first().click();
});

await step('member claims a portion; realtime updates the owner; member completes it', async () => {
  await pageB.bringToFront();
  // First claimable portion is Juz 1.
  await pageB.getByRole('button', { name: 'Claim this portion' }).first().click();
  await waitText(pageB, 'Portion claimed — may Allah grant you success!');
  await pageB.getByRole('button', { name: 'Release', exact: true }).first().waitFor({ state: 'visible' });
  await pageB.getByRole('link', { name: 'Read now' }).first().waitFor({ state: 'visible' });
  // The claimant's name is written on the claimed portion.
  await waitText(pageB, 'Claimed by Bilal (you)');
  await shot(pageB, '21b-member-claimed-with-name');

  await pageA.bringToFront();
  await waitText(pageA, 'Claimed by Bilal', 15000);
  await shot(pageA, '23-owner-realtime-claim');

  await pageB.bringToFront();
  await pageB.getByRole('button', { name: 'Mark as read' }).first().click();
  await waitText(pageB, 'May Allah accept it! Portion recorded.');
  await waitText(pageB, '1 of 30 portions');
  await pageB.getByRole('button', { name: 'Undo' }).first().waitFor({ state: 'visible' });

  await pageA.bringToFront();
  await waitText(pageA, '1 of 30 portions', 15000);
  await waitText(pageA, 'Bilal completed Juz 1', 15000); // activity feed
  const bell = pageA.locator('header button[aria-label="Notifications"]');
  await bell.click();
  await waitText(pageA, 'A portion was completed');
  await waitText(pageA, 'Bilal completed Juz 1 in the khatma “Ramadan group”.');
  await bell.click();
  await pageA.locator('h1').first().click();
  await shot(pageA, '24-owner-realtime-complete');
});

await step('owner assigns Juz 2 to Bilal; member is notified in realtime', async () => {
  const select = pageA.locator('select[aria-label="Assign to…"]').first();
  await select.waitFor({ state: 'visible' });
  await select.selectOption({ label: 'Bilal' });
  await waitText(pageA, 'Portion assigned.');

  await pageB.bringToFront();
  // Realtime: the owner's assignment reaches B's open khatma page.
  const juz2Row = pageB.locator('main li').filter({ has: pageB.getByRole('heading', { name: 'Juz 2', exact: true }) });
  await juz2Row.getByRole('button', { name: 'Release', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await juz2Row.getByRole('link', { name: 'Read now' }).waitFor({ state: 'visible' });
  await pageB.goto(`${base}/notifications`);
  await pageB.getByRole('heading', { name: 'Notifications', exact: true }).waitFor({ state: 'visible' });
  await waitText(pageB, 'A portion was assigned to you');
  await waitText(pageB, 'Amina assigned you Juz 2 in the khatma “Ramadan group”.');
  await shot(pageB, '25-member-notifications');
  // Clicking the notification opens the khatma.
  await pageB.getByText('Amina assigned you Juz 2 in the khatma “Ramadan group”.').first().click();
  await waitUrl(pageB, new RegExp(`/khatmas/${groupId}$`));
});

await step('owner edits the khatma and makes it public', async () => {
  await pageA.bringToFront();
  await pageA.goto(`${base}/khatmas/${groupId}`);
  await pageA.getByRole('heading', { name: 'Ramadan group' }).waitFor({ state: 'visible' });
  await pageA.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = pageA.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  await pageA.fill('#edit-title', 'Ramadan group 2026');
  await pageA.fill('#edit-desc', 'Reading the Quran together this Ramadan');
  await dialog.getByRole('button', { name: 'Public', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await waitText(pageA, 'Changes saved.');
  await dialog.waitFor({ state: 'hidden' });
  await pageA.getByRole('heading', { name: 'Ramadan group 2026' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Reading the Quran together this Ramadan');
  await waitText(pageA, 'Public');
});

await step('user C registers, finds the public khatma in Explore, joins and claims Juz 3', async () => {
  await register(pageC, { name: 'Yusuf', email: EMAIL_C });
  await pageC.goto(`${base}/explore`);
  await pageC.getByRole('heading', { name: 'Explore public khatmas' }).waitFor({ state: 'visible' });
  const card = pageC.locator('article').filter({ hasText: 'Ramadan group 2026' });
  await card.waitFor({ state: 'visible' });
  await card.getByText('Owner: Amina').waitFor({ state: 'visible' });
  await card.getByText('2 members').waitFor({ state: 'visible' });
  // Private/personal khatmas never appear in Explore.
  assert.equal(await pageC.getByText('My 30-day khatma').count(), 0);
  await shot(pageC, '26-explore');
  await card.getByRole('button', { name: 'Join', exact: true }).click();
  await waitUrl(pageC, new RegExp(`/khatmas/${groupId}$`));
  await pageC.getByRole('heading', { name: 'Ramadan group 2026' }).waitFor({ state: 'visible' });
  await waitText(pageC, '3 members');

  // Realtime on the owner: member count and the new claim.
  await pageA.bringToFront();
  await waitText(pageA, '3 members', 15000);

  await pageC.bringToFront();
  await pageC.getByRole('button', { name: 'Claim this portion' }).first().click();
  await waitText(pageC, 'Portion claimed — may Allah grant you success!');

  await pageA.bringToFront();
  await waitText(pageA, 'Claimed by Yusuf', 15000);
  await shot(pageA, '27-owner-after-joins');
});

await step('non-member cannot see the private personal khatma; deep links are guarded', async () => {
  await pageC.goto(`${base}/khatmas/${personalId}`);
  await waitText(pageC, 'This khatma does not exist or you no longer have access to it');
  await pageC.goto(`${base}/khatmas/00000000-0000-4000-8000-000000000000`);
  await waitText(pageC, 'This khatma does not exist or you no longer have access to it');
});

await step('notifications page lists events and marks everything as read', async () => {
  await pageA.goto(`${base}/notifications`);
  await pageA.getByRole('heading', { name: 'Notifications', exact: true }).waitFor({ state: 'visible' });
  await waitText(pageA, 'Bilal joined the khatma “Ramadan group”.');
  await waitText(pageA, 'Bilal completed Juz 1 in the khatma “Ramadan group”.');
  await waitText(pageA, 'Yusuf joined the khatma “Ramadan group 2026”.');
  await waitText(pageA, 'unread');
  await shot(pageA, '28-notifications-page');
  await pageA.getByRole('button', { name: 'Mark all as read' }).click();
  await waitText(pageA, 'All notifications marked as read.');
  await pageA.waitForFunction(() => !/unread/i.test(document.querySelector('main')?.innerText || ''));
  assert.equal(await pageA.getByRole('button', { name: 'Mark all as read' }).isDisabled(), true);
});

/* ─────────────────────────── profile & settings ─────────────────────────── */

await step('profile: rename, avatar colour, theme, language and daily reminder', async () => {
  await pageA.goto(`${base}/profile`);
  await pageA.getByRole('heading', { name: 'Profile & settings' }).waitFor({ state: 'visible' });
  await waitText(pageA, 'of 15');

  // Rename + avatar colour.
  await pageA.fill('#profile-name', 'Amina B.');
  await pageA.getByRole('button', { name: 'gold' }).click();
  await pageA.getByRole('button', { name: 'Save changes' }).click();
  await waitText(pageA, 'Changes saved.');
  await pageA.getByText('Amina B.').first().waitFor({ state: 'visible' });

  // Dark theme.
  await pageA.locator('main').getByRole('button', { name: 'Dark', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await sleep(300);
  await shot(pageA, '29-profile-dark');
  await pageA.locator('main').getByRole('button', { name: 'Light', exact: true }).click();
  await pageA.waitForFunction(() => !document.documentElement.classList.contains('dark'));

  // Colour theme → Sapphire: the whole palette (page background, surfaces, accents, hero) changes and persists.
  const emeraldBg = await pageA.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await pageA.locator('main').getByRole('button', { name: 'Sapphire', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.dataset.palette === 'sapphire');
  await sleep(300);
  const sapphireBg = await pageA.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.notEqual(sapphireBg, emeraldBg, 'palette must change the page background, not only an accent');
  assert.equal(sapphireBg, 'rgb(238, 243, 251)');
  await shot(pageA, '29b-profile-sapphire');

  // Sapphire in dark mode: the dark surfaces switch to midnight blue too.
  await pageA.locator('main').getByRole('button', { name: 'Dark', exact: true }).click();
  await pageA.waitForFunction(
    () => document.documentElement.classList.contains('dark') && document.documentElement.dataset.palette === 'sapphire'
  );
  await sleep(300);
  assert.equal(await pageA.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(7, 13, 27)');
  await shot(pageA, '29c-profile-sapphire-dark');
  await pageA.locator('main').getByRole('button', { name: 'Light', exact: true }).click();
  await pageA.waitForFunction(() => !document.documentElement.classList.contains('dark'));

  // Palette survives a full reload (adopted from the saved profile).
  await pageA.reload();
  await pageA.getByRole('heading', { name: 'Profile & settings' }).waitFor({ state: 'visible' });
  await pageA.waitForFunction(() => document.documentElement.dataset.palette === 'sapphire');

  // The other palettes also re-theme the background; then restore Emerald for the remaining steps.
  await pageA.locator('main').getByRole('button', { name: 'Plum', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.dataset.palette === 'plum');
  await sleep(200);
  assert.equal(await pageA.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(245, 240, 248)');
  await pageA.locator('main').getByRole('button', { name: 'Terracotta', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.dataset.palette === 'terracotta');
  await sleep(200);
  assert.equal(await pageA.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(249, 241, 232)');
  await pageA.locator('main').getByRole('button', { name: 'Emerald', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.dataset.palette === 'emerald');

  // Language → Français, then back to English through the header menu.
  await pageA.locator('main').getByRole('button', { name: 'Français', exact: true }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'fr');
  await pageA.getByRole('heading', { name: 'Profil et paramètres' }).waitFor({ state: 'visible' });
  await pageA.locator('header button[aria-label="Langue"]').click();
  await pageA.getByRole('menuitemradio', { name: 'English' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'en');
  await pageA.getByRole('heading', { name: 'Profile & settings' }).waitFor({ state: 'visible' });

  // Daily reminder: enable, set to 00:00 so it is due today, expect a notification.
  const toggle = pageA.getByRole('switch', { name: 'Enable daily reminder' });
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await toggle.click();
  await pageA.waitForFunction(() => document.querySelector('[role="switch"]')?.getAttribute('aria-checked') === 'true');
  await waitText(pageA, 'Preferences saved.');
  const time = pageA.locator('#reminder-time');
  await time.waitFor({ state: 'visible' });
  assert.equal(await time.isDisabled(), false);
  await shot(pageA, '30-profile-light');
  await time.fill('00:00');
  // A reminder at 00:00 is immediately due; the notification arrives in realtime.
  await pageA.goto(`${base}/notifications`);
  await waitText(pageA, 'Daily reading reminder', 12000);
  await waitText(pageA, 'Don’t forget your daily portion');
  await shot(pageA, '30b-daily-reminder');
});

/* ─────────────────────────── RTL + responsive ─────────────────────────── */

await step('Arabic RTL switch and mobile layout checks', async () => {
  await pageA.goto(`${base}/dashboard`);
  await waitText(pageA, 'Amina B.');
  await pageA.locator('header button[aria-label="Language"]').click();
  await pageA.getByRole('menuitemradio', { name: 'العربية' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl');
  await pageA.locator('h1').first().waitFor({ state: 'visible' });
  await noOverflow(pageA, 'dashboard arabic desktop');
  await shot(pageA, '31-dashboard-ar-rtl');

  // Mobile context shares A's session (and therefore Arabic/RTL).
  const storage = await ctxA.storageState();
  const ctxM = await newContext({
    storageState: storage,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const m = await ctxM.newPage();
  watch(m, 'mobile');
  ctxs.M = ctxM;
  pages.M = m;

  await m.goto(`${base}/dashboard`);
  await m.locator('main').waitFor({ state: 'visible' });
  await m.waitForFunction(() => document.querySelectorAll('main h1, main h2').length > 0);
  await sleep(400);
  await noOverflow(m, 'mobile dashboard');
  await shot(m, '32-mobile-dashboard-ar', { fullPage: false });

  // Bottom navigation → More drawer.
  await m.locator('nav.fixed button').last().click();
  const drawer = m.getByRole('dialog');
  await drawer.waitFor({ state: 'visible' });
  await drawer.getByText('Amina B.').first().waitFor({ state: 'visible' });
  await shot(m, '33-mobile-drawer-ar', { fullPage: false });
  await drawer.locator('button').first().click();
  await drawer.waitFor({ state: 'hidden' });

  await m.goto(`${base}/khatmas`);
  await m.getByText('My 30-day khatma').first().waitFor({ state: 'visible' });
  await noOverflow(m, 'mobile khatmas');
  await shot(m, '34-mobile-khatmas-ar', { fullPage: false });

  await m.goto(`${base}/khatmas/${groupId}`);
  await m.getByRole('heading', { name: 'Ramadan group 2026' }).waitFor({ state: 'visible' });
  await sleep(500);
  await noOverflow(m, 'mobile khatma detail');
  await shot(m, '35-mobile-khatma-detail-ar', { fullPage: false });

  await m.goto(`${base}/quran/page/${personalStartPage2}`);
  await m.locator('main .ayah-flow').first().waitFor({ state: 'visible' });
  await noOverflow(m, 'mobile reader');
  await shot(m, '36-mobile-reader-ar', { fullPage: false });

  // Recite from the Mushaf on mobile: the audio bar sits above the bottom nav without overflow.
  const mobileWav = makeWav(5);
  const mobileAudio = (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/wav',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      body: mobileWav,
    });
  await ctxM.route('https://everyayah.com/**', mobileAudio);
  await ctxM.route('https://cdn.islamic.network/**', mobileAudio);
  await m.getByRole('button', { name: 'استمع لهذه الصفحة' }).click();
  const mBar = m.getByRole('region', { name: 'القرآن الصوتي' });
  await mBar.waitFor({ state: 'visible' });
  await mBar.getByRole('button', { name: 'إيقاف مؤقت' }).waitFor({ state: 'visible' });
  await noOverflow(m, 'mobile reader with audio bar');
  await shot(m, '36b-mobile-reader-audio-ar', { fullPage: false });

  // Expanded audio sheet on mobile: ten reciters and transport controls fit a 390px screen.
  await mBar.getByRole('button', { name: 'توسيع المشغّل' }).first().click();
  const mAudioDialog = m.getByRole('dialog', { name: 'استمع إلى القرآن الكريم' });
  await mAudioDialog.waitFor({ state: 'visible' });
  assert.equal(await mAudioDialog.locator('select option').count(), 114);
  assert.equal(await mAudioDialog.getByRole('button', { name: /مشاري راشد العفاسي/ }).count(), 1);
  await noOverflow(m, 'mobile audio sheet');
  await shot(m, '36c-mobile-audio-sheet-ar', { fullPage: false });
  await mAudioDialog.getByRole('button', { name: 'إيقاف وإغلاق المشغّل' }).click();
  await mAudioDialog.waitFor({ state: 'hidden' });
  await mBar.waitFor({ state: 'hidden' });
  await ctxM.unroute('https://everyayah.com/**');
  await ctxM.unroute('https://cdn.islamic.network/**');

  await m.goto(`${base}/khatmas/new`);
  await m.locator('#k-title').waitFor({ state: 'visible' });
  await noOverflow(m, 'mobile create khatma');
  await shot(m, '37-mobile-create-ar', { fullPage: false });

  // Restore English on A's context for the remaining steps.
  await pageA.bringToFront();
  await pageA.locator('header button[aria-label="اللغة"]').click();
  await pageA.getByRole('menuitemradio', { name: 'English' }).click();
  await pageA.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr');
});

/* ─────────────────────────── leaving / deleting ─────────────────────────── */

await step('member B leaves the group; owner sees it in realtime', async () => {
  // Owner opens the khatma first so the departure can be observed live.
  await pageA.bringToFront();
  await pageA.goto(`${base}/khatmas/${groupId}`);
  await pageA.getByRole('heading', { name: 'Ramadan group 2026' }).waitFor({ state: 'visible' });
  await waitText(pageA, '3 members', 15000);

  await pageB.bringToFront();
  await pageB.goto(`${base}/khatmas/${groupId}`);
  await pageB.getByRole('heading', { name: 'Ramadan group 2026' }).waitFor({ state: 'visible' });
  await pageB.getByRole('button', { name: 'Leave', exact: true }).click();
  const dialog = pageB.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  await waitText(pageB, 'Leave this khatma?');
  await dialog.getByRole('button', { name: 'Leave', exact: true }).click();
  await waitUrl(pageB, /\/khatmas$/);
  await waitText(pageB, 'You left the khatma.');

  await pageA.bringToFront();
  await waitText(pageA, '2 members', 15000);
});

await step('owner deletes the group khatma from the list; remaining member is notified', async () => {
  await pageA.goto(`${base}/khatmas`);
  await pageA.getByText('Ramadan group 2026').first().waitFor({ state: 'visible' });
  const groupCard = pageA.locator('div.card').filter({ hasText: 'Ramadan group 2026' }).first();
  await groupCard.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = pageA.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  await waitText(pageA, 'Delete this khatma permanently?');
  await shot(pageA, '38-delete-confirm', { fullPage: false });
  await dialog.getByRole('button', { name: 'Delete khatma' }).click();
  await waitText(pageA, 'Khatma deleted.');
  await pageA.getByText('My 30-day khatma').first().waitFor({ state: 'visible' });
  await pageA.getByText('Ramadan group 2026').waitFor({ state: 'hidden', timeout: 5000 });
  await shot(pageA, '39-khatmas-list');

  await pageC.goto(`${base}/notifications`);
  await pageC.getByRole('heading', { name: 'Notifications', exact: true }).waitFor({ state: 'visible' });
  await waitText(pageC, 'A khatma was deleted');
  await waitText(pageC, 'The owner deleted the khatma “Ramadan group 2026”.');
});

await step('logout, auth guard redirect and login again', async () => {
  await pageA.goto(`${base}/profile`);
  await pageA.getByRole('heading', { name: 'Profile & settings' }).waitFor({ state: 'visible' });
  await pageA.locator('main').getByRole('button', { name: 'Sign out' }).click();
  await waitUrl(pageA, new RegExp(`${base}/$`));
  await waitText(pageA, 'Start your khatma');

  await pageA.goto(`${base}/dashboard`);
  await waitUrl(pageA, /\/login$/);
  await pageA.locator('#login-email').waitFor({ state: 'visible' });
  await shot(pageA, '40-login');

  // Wrong password → error message.
  await pageA.fill('#login-email', EMAIL_A);
  await pageA.fill('#login-password', 'WrongPassword1!');
  await pageA.getByRole('button', { name: 'Sign in', exact: true }).click();
  await pageA.getByRole('alert').filter({ hasText: 'Incorrect email or password' }).waitFor({ state: 'visible' });

  await pageA.fill('#login-password', PASSWORD);
  await pageA.getByRole('button', { name: 'Sign in', exact: true }).click();
  await waitUrl(pageA, /\/dashboard$/);
  await waitText(pageA, 'My 30-day khatma');
  await waitText(pageA, 'Amina B.');

  // Registration of an existing email shows the proper error.
  await pageA.goto(`${base}/profile`);
  await pageA.locator('main').getByRole('button', { name: 'Sign out' }).click();
  await waitUrl(pageA, new RegExp(`${base}/$`));
  await pageA.goto(`${base}/register`);
  await pageA.fill('#reg-name', 'Amina Again');
  await pageA.fill('#reg-email', EMAIL_A);
  await pageA.fill('#reg-password', PASSWORD);
  await pageA.fill('#reg-confirm', PASSWORD);
  await pageA.getByRole('button', { name: 'Create account' }).click();
  await pageA.getByRole('alert').filter({ hasText: 'already registered' }).waitFor({ state: 'visible' });
});

await step('Google sign-in (OAuth), account reuse and guest access', async () => {
  /* ── Unconfigured Google: clicking never leaves the page for raw JSON ── */
  const ctxUn = await newContext({ viewport: { width: 1280, height: 900 } });
  ctxs.Unconfigured = ctxUn;
  pages.Unconfigured = watch(await ctxUn.newPage(), 'Unconfigured');
  const pageUn = pages.Unconfigured;
  let providerCalls = 0;
  await pageUn.route('**/api/auth/providers', async (route) => {
    providerCalls++;
    // Hold the first provider check so the click happens while googleReady is still null.
    if (providerCalls === 1) await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ google: false, guest: true }),
    });
  });
  await pageUn.goto(`${base}/login`, { waitUntil: 'domcontentloaded' });
  await pageUn.locator('[data-testid="google-btn"]').waitFor({ state: 'visible' });
  await pageUn.locator('[data-testid="google-btn"]').click();
  await pageUn
    .getByRole('alert')
    .filter({ hasText: 'Google sign-in is not set up on this server yet' })
    .waitFor({ state: 'visible' });
  assert.ok(pageUn.url().startsWith(`${base}/login`), 'stayed on the login page');
  assert.notEqual((await pageUn.locator('body').innerText()).includes('"google_not_configured"'), true);
  assert.ok(providerCalls >= 2, 'provider availability was re-checked on click');
  await ctxUn.close();

  /* ── Google sign-in through the mock OAuth provider ── */
  const ctxG = await newContext({ viewport: { width: 1280, height: 900 } });
  ctxs.G = ctxG;
  pages.G = watch(await ctxG.newPage(), 'G');
  const pageG = pages.G;
  await pageG.goto(`${base}/login`);
  await pageG.locator('[data-testid="google-btn"]').waitFor({ state: 'visible' });
  await pageG.locator('[data-testid="guest-btn"]').waitFor({ state: 'visible' });
  await waitText(pageG, 'Continue as guest');
  await shot(pageG, '44-login-options');
  await pageG.locator('[data-testid="google-btn"]').click();
  await waitUrl(pageG, /\/dashboard$/);
  await waitText(pageG, 'Welcome, Amina');
  const gMe = await pageG.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
  assert.equal(gMe.user.email, 'amina.google@example.com');
  assert.equal(gMe.user.name, 'Amina Google');
  assert.equal(gMe.user.isGuest, false);
  await shot(pageG, '45-google-dashboard');
  // Session survives a reload.
  await pageG.reload();
  await waitText(pageG, 'Welcome, Amina');
  // Sign out and use Google again: the same account is reused, not duplicated.
  await pageG.goto(`${base}/profile`);
  await pageG.locator('main').getByRole('button', { name: 'Sign out' }).click();
  await waitUrl(pageG, new RegExp(`${base}/$`));
  await pageG.goto(`${base}/login`);
  await pageG.locator('[data-testid="google-btn"]').click();
  await waitUrl(pageG, /\/dashboard$/);
  await waitText(pageG, 'Welcome, Amina');
  const gMe2 = await pageG.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
  assert.equal(gMe2.user.id, gMe.user.id);

  /* ── Guest access from the register page (mobile) ── */
  const ctxGuest = await newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  ctxs.Guest = ctxGuest;
  pages.Guest = watch(await ctxGuest.newPage(), 'Guest');
  const pageGuest = pages.Guest;
  await pageGuest.goto(`${base}/register`);
  await pageGuest.locator('[data-testid="google-btn"]').waitFor({ state: 'visible' });
  await pageGuest.locator('[data-testid="guest-btn"]').waitFor({ state: 'visible' });
  await noOverflow(pageGuest, 'register mobile auth options');
  await pageGuest.locator('[data-testid="guest-btn"]').click();
  await waitUrl(pageGuest, /\/dashboard$/);
  await waitText(pageGuest, 'Welcome, Guest');
  const guestMe = await pageGuest.evaluate(() => fetch('/api/auth/me').then((r) => r.json()));
  assert.equal(guestMe.user.isGuest, true);
  assert.equal(guestMe.user.name, 'Guest');
  assert.match(guestMe.user.email, /@guest\.khatma\.local$/);
  await noOverflow(pageGuest, 'guest dashboard mobile');
  await shot(pageGuest, '46-guest-dashboard-mobile');
  // A guest can create a khatma like any signed-in user.
  await pageGuest.goto(`${base}/khatmas/new`);
  await pageGuest.locator('#k-title').waitFor({ state: 'visible' });
  await pageGuest.fill('#k-title', 'Guest khatma');
  await pageGuest.getByRole('button', { name: 'Create khatma' }).click();
  await waitUrl(pageGuest, /\/khatmas\/[0-9a-f-]{36}$/);
  await pageGuest.getByRole('heading', { name: 'Guest khatma' }).waitFor({ state: 'visible' });
  // Profile shows the guest badge instead of a synthetic email.
  await pageGuest.goto(`${base}/profile`);
  await pageGuest.getByRole('heading', { name: 'Profile & settings' }).waitFor({ state: 'visible' });
  assert.equal(await pageGuest.locator('#profile-email').inputValue(), 'Guest — no email address');
  await waitText(pageGuest, 'You are browsing as a guest');
  await shot(pageGuest, '47-guest-profile-mobile');
  await pageGuest.locator('main').getByRole('button', { name: 'Sign out' }).click();
  await waitUrl(pageGuest, new RegExp(`${base}/$`));
});

/* ─────────────────────────── public pages on mobile + dark ─────────────────────────── */

await step('landing page on mobile and in dark mode (logged out)', async () => {
  const ctxL = await newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  const l = await ctxL.newPage();
  watch(l, 'landing');
  ctxs.L = ctxL;
  pages.L = l;
  await l.goto(`${base}/`);
  await waitText(l, 'Gather around');
  await l.locator('button[aria-label="Dark"]').first().click();
  await l.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await shot(l, '41-landing-desktop-dark');

  await l.goto(`${base}/404-does-not-exist`);
  await waitText(l, 'Page not found');
  await waitText(l, 'Back to home');

  const ctxLM = await newContext({ locale: 'ar-SA', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const lm = await ctxLM.newPage();
  watch(lm, 'landing-mobile');
  ctxs.LM = ctxLM;
  pages.LM = lm;
  // Arabic locale should default the UI to Arabic/RTL.
  await lm.goto(`${base}/`);
  await lm.waitForFunction(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl');
  await lm.getByRole('heading', { level: 1 }).first().waitFor({ state: 'visible' });
  await sleep(400);
  await noOverflow(lm, 'mobile landing arabic');
  await shot(lm, '42-mobile-landing-ar-default', { fullPage: false });
  await lm.screenshot({ path: join(SHOTS, '43-mobile-landing-ar-full.png'), fullPage: true });
});

/* ─────────────────────────── teardown + report ─────────────────────────── */

await browser.close();
server.kill();
googleMock.close();
await sleep(400);
try {
  rmSync(dataDir, { recursive: true, force: true });
} catch {
  /* Windows may keep the SQLite file locked for a moment */
}

const realProblems = problems.filter((p) => !/Failed to load resource.*\b(400|401|404|409|422|429)\b/.test(p));
if (realProblems.length > 0) {
  failed++;
  console.error(`\n  ✗ browser console/page errors:\n${realProblems.map((p) => `      ${p}`).join('\n')}`);
} else if (problems.length > 0) {
  console.log(`\n  ℹ expected 4xx network logs during negative tests: ${problems.length}`);
}
if (netErrors.length > 0) console.log(`  ℹ aborted requests (navigation/SSE): ${netErrors.length}`);

console.log(`\n${passed} passed, ${failed} failed`);
console.log(`Screenshots: ${SHOTS}`);
if (failed > 0) {
  console.error('Server log tail:\n' + serverLog.join('').split('\n').slice(-15).join('\n'));
  process.exit(1);
}
