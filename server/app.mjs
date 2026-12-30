/**
 * KHATMA local backend — Express + SQLite (node:sqlite) + Server-Sent Events.
 * Implements the exact same domain operations as the Supabase backend
 * (src/lib/supabaseBackend.ts + supabase/migrations) so the frontend can switch
 * between the bundled local server and a hosted Supabase project.
 */
import express from 'express';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.mjs';
import { buildParts, getSurah, isValidReference, TOTAL_PAGES } from './quran-data.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const AVATAR_COLORS = ['emerald', 'gold', 'teal', 'plum', 'rose', 'ocean', 'amber', 'sage'];
const LANGS = ['ar', 'fr', 'en'];
const THEMES = ['light', 'dark', 'system'];
const PALETTES = ['emerald', 'sapphire', 'plum', 'terracotta'];
const SESSION_COOKIE = 'khatma_session';
const OAUTH_COOKIE = 'khatma_oauth';
const SESSION_DAYS = 30;
const MAX_DURATION_DAYS = 365;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GUEST_NAMES = { ar: 'ضيف', fr: 'Invité', en: 'Guest' };
const GUEST_EMAIL_DOMAIN = 'guest.khatma.local';

export const ACHIEVEMENTS = [
  { code: 'first_khatma', metric: 'totalKhatmas', threshold: 1 },
  { code: 'group_founder', metric: 'groupKhatmas', threshold: 1 },
  { code: 'first_part', metric: 'partsCompleted', threshold: 1 },
  { code: 'parts_10', metric: 'partsCompleted', threshold: 10 },
  { code: 'parts_25', metric: 'partsCompleted', threshold: 25 },
  { code: 'parts_50', metric: 'partsCompleted', threshold: 50 },
  { code: 'parts_100', metric: 'partsCompleted', threshold: 100 },
  { code: 'pages_100', metric: 'pagesRead', threshold: 100 },
  { code: 'pages_604', metric: 'pagesRead', threshold: 604 },
  { code: 'pages_2000', metric: 'pagesRead', threshold: 2000 },
  { code: 'first_complete', metric: 'completedKhatmas', threshold: 1 },
  { code: 'khatmas_3', metric: 'completedKhatmas', threshold: 3 },
  { code: 'streak_3', metric: 'bestStreak', threshold: 3 },
  { code: 'streak_7', metric: 'bestStreak', threshold: 7 },
  { code: 'streak_30', metric: 'bestStreak', threshold: 30 },
];

class AppError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code, status = 400) => {
  throw new AppError(code, status);
};

/* ───────────────────────── time helpers ───────────────────────── */
const nowIso = () => new Date().toISOString();
const pad2 = (n) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const timeHM = (d = new Date()) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
function parseDateUTC(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return t;
}
function addDays(dateStr, days) {
  const t = parseDateUTC(dateStr);
  const d = new Date(t + days * 86400000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/* ───────────────────────── validation helpers ───────────────────────── */
function bodyOf(req) {
  const b = req.body;
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
}
function str(value, code, min = 1, max = 500) {
  if (typeof value !== 'string') fail(code, 422);
  const s = value.trim();
  if (s.length < min || s.length > max) fail(code, 422);
  return s;
}
function optionalStr(value, code, min, max) {
  if (value === undefined) return undefined;
  return str(value, code, min, max);
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function validEmail(value) {
  if (typeof value !== 'string') return null;
  const e = value.trim().toLowerCase();
  if (e.length > 254 || !EMAIL_RE.test(e)) return null;
  return e;
}

/* ───────────────────────── crypto helpers ───────────────────────── */
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(pw, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

/* ───────────────────────── row mappers ───────────────────────── */
const toProfile = (r) => ({
  id: r.id,
  email: r.email,
  name: r.name,
  avatarColor: r.avatar_color,
  language: r.language,
  theme: r.theme,
  palette: r.palette || 'emerald',
  reminderEnabled: !!r.reminder_enabled,
  reminderTime: r.reminder_time,
  isGuest: !!r.is_guest,
  createdAt: r.created_at,
});
const toKhatma = (r) => ({
  id: r.id,
  ownerId: r.owner_id,
  title: r.title,
  description: r.description,
  type: r.type,
  visibility: r.visibility,
  durationDays: r.duration_days,
  startDate: r.start_date,
  divisionMode: r.division_mode,
  inviteCode: r.invite_code,
  createdAt: r.created_at,
  completedAt: r.completed_at,
});
const toPart = (r) => ({
  id: r.id,
  khatmaId: r.khatma_id,
  partIndex: r.part_index,
  kind: r.kind,
  juzNumber: r.juz_number,
  hizbNumber: r.hizb_number,
  surahNumber: r.surah_number,
  dayNumber: r.day_number,
  startPage: r.start_page,
  endPage: r.end_page,
  assignedTo: r.assigned_to,
  completedAt: r.completed_at,
  completedBy: r.completed_by,
});
const partDescriptor = (p) => ({
  partIndex: p.partIndex ?? p.part_index,
  kind: p.kind,
  juzNumber: p.juzNumber ?? p.juz_number ?? null,
  hizbNumber: p.hizbNumber ?? p.hizb_number ?? null,
  surahNumber: p.surahNumber ?? p.surah_number ?? null,
  dayNumber: p.dayNumber ?? p.day_number ?? null,
  startPage: p.startPage ?? p.start_page,
  endPage: p.endPage ?? p.end_page,
});
const parseJson = (s, fallback) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};

/* ═══════════════════════════ APP FACTORY ═══════════════════════════ */
export function createApp(options = {}) {
  const dataDir = options.dataDir || process.env.KHATMA_DATA_DIR || resolve(__dirname, 'data');
  const { db, tx } = openDatabase(dataDir);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const explicitDist = options.distDir ? resolve(options.distDir) : resolve(__dirname, '../dist');
  const distDir = existsSync(explicitDist) ? explicitDist : null;
  const serveStatic = options.serveStatic ?? (process.env.NODE_ENV === 'production' && options.serveStatic !== false);

  /* ───────────── Google OAuth configuration ───────────── */
  const google = {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    authUrl: process.env.GOOGLE_OAUTH_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: process.env.GOOGLE_OAUTH_TOKEN_URL || 'https://oauth2.googleapis.com/token',
    userinfoUrl: process.env.GOOGLE_OAUTH_USERINFO_URL || 'https://www.googleapis.com/oauth2/v3/userinfo',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || '',
    ...(options.google || {}),
  };
  const googleEnabled = Boolean(google.clientId && google.clientSecret);
  const publicUrl = String(options.publicUrl ?? process.env.APP_URL ?? '').replace(/\/+$/, '');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (serveStatic) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.islamic.network https://everyayah.com",
          "media-src 'self' https://cdn.islamic.network https://everyayah.com",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
      );
    }
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  /* ───────────── SSE (realtime) ───────────── */
  const sseClients = new Map(); // userId -> Set<res>
  const dirtyKhatmas = new Map(); // khatmaId -> Set<extraUserIds>
  const dirtyUsers = new Set();

  function notifyUsers(userIds, payload) {
    const data = `data: ${JSON.stringify(payload)}\n\n`;
    for (const uid of userIds) {
      const set = sseClients.get(uid);
      if (!set) continue;
      for (const res of set) {
        try {
          res.write(data);
        } catch {
          /* client disappeared; close handler cleans up */
        }
      }
    }
  }
  function touchKhatma(khatmaId, ...extraUsers) {
    if (!dirtyKhatmas.has(khatmaId)) dirtyKhatmas.set(khatmaId, new Set());
    for (const u of extraUsers) if (u) dirtyKhatmas.get(khatmaId).add(u);
  }
  function touchUser(userId) {
    if (userId) dirtyUsers.add(userId);
  }
  function flushRealtime() {
    for (const [khatmaId, extras] of dirtyKhatmas) {
      const ids = new Set(extras);
      const rows = db.prepare('SELECT user_id FROM khatma_members WHERE khatma_id = ?').all(khatmaId);
      for (const r of rows) ids.add(r.user_id);
      notifyUsers(ids, { type: 'khatma', khatmaId });
    }
    for (const uid of dirtyUsers) notifyUsers([uid], { type: 'notifications' });
    dirtyKhatmas.clear();
    dirtyUsers.clear();
  }

  /* ───────────── rate limiting ───────────── */
  const buckets = new Map();
  function rateLimit(key, max, windowMs) {
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.reset < now) {
      b = { count: 0, reset: now + windowMs };
      buckets.set(key, b);
    }
    b.count++;
    if (b.count > max) fail('rate_limited', 429);
  }

  /* ───────────── DB helpers ───────────── */
  const q = {
    userById: (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id),
    userByEmail: (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email),
    userByGoogleId: (sub) => db.prepare('SELECT * FROM users WHERE google_id = ?').get(sub),
    khatma: (id) => db.prepare('SELECT * FROM khatmas WHERE id = ?').get(id),
    membership: (khatmaId, userId) =>
      db.prepare('SELECT * FROM khatma_members WHERE khatma_id = ? AND user_id = ?').get(khatmaId, userId),
    memberIds: (khatmaId) =>
      db.prepare('SELECT user_id FROM khatma_members WHERE khatma_id = ?').all(khatmaId).map((r) => r.user_id),
    part: (id) => db.prepare('SELECT * FROM khatma_parts WHERE id = ?').get(id),
  };

  function insertNotification(userId, type, data, link) {
    if (!userId) return;
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO notifications (id, user_id, type, data, link, created_at) VALUES (?,?,?,?,?,?)').run(
      id,
      userId,
      type,
      JSON.stringify(data || {}),
      link === undefined ? null : link,
      nowIso()
    );
    touchUser(userId);
  }

  function addActivity(khatmaId, actor, type, data = {}) {
    db.prepare(
      'INSERT INTO khatma_activity (id, khatma_id, actor_id, actor_name, type, data, created_at) VALUES (?,?,?,?,?,?,?)'
    ).run(crypto.randomUUID(), khatmaId, actor?.id ?? null, actor?.name ?? null, type, JSON.stringify(data), nowIso());
  }

  function uniqueInviteCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(8);
      for (let i = 0; i < 8; i++) code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
      const exists = db.prepare('SELECT 1 AS x FROM khatmas WHERE invite_code = ?').get(code);
      if (!exists) return code;
    }
    fail('unknown', 500);
  }

  function getDetail(userId, khatmaId) {
    const k = q.khatma(khatmaId);
    if (!k) fail('not_found', 404);
    const membership = q.membership(khatmaId, userId);
    const isPublicGroup = k.type === 'group' && k.visibility === 'public';
    if (!membership && !isPublicGroup) fail('not_found', 404);
    const rows = db
      .prepare(
        `SELECT m.role, m.joined_at, u.id AS uid, u.name, u.email, u.avatar_color
         FROM khatma_members m JOIN users u ON u.id = m.user_id
         WHERE m.khatma_id = ?
         ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.joined_at ASC`
      )
      .all(khatmaId);
    const members = rows.map((r) => ({
      userId: r.uid,
      name: r.name,
      email: membership ? r.email : undefined,
      avatarColor: r.avatar_color,
      role: r.role,
      joinedAt: r.joined_at,
    }));
    const parts = db.prepare('SELECT * FROM khatma_parts WHERE khatma_id = ? ORDER BY part_index').all(khatmaId).map(toPart);
    const owner = members.find((m) => m.userId === k.owner_id);
    return {
      khatma: toKhatma(k),
      parts,
      members,
      myRole: membership ? membership.role : 'member',
      isMember: !!membership,
      isOwner: !!membership && k.owner_id === userId,
      ownerName: owner?.name || '',
    };
  }

  function requireKhatmaRow(khatmaId) {
    const k = q.khatma(khatmaId);
    if (!k) fail('not_found', 404);
    return k;
  }
  function requireMember(khatmaId, userId) {
    const k = requireKhatmaRow(khatmaId);
    const m = q.membership(khatmaId, userId);
    if (!m) {
      if (k.type === 'group' && k.visibility === 'public') fail('not_member', 403);
      fail('not_found', 404);
    }
    return { k, membership: m };
  }
  function requireOwner(khatmaId, userId) {
    const k = requireKhatmaRow(khatmaId);
    const m = q.membership(khatmaId, userId);
    if (!m) {
      if (k.type === 'group' && k.visibility === 'public') fail('forbidden', 403);
      fail('not_found', 404);
    }
    if (k.owner_id !== userId) fail('forbidden', 403);
    return k;
  }
  function requireView(khatmaId, userId) {
    const k = requireKhatmaRow(khatmaId);
    const m = q.membership(khatmaId, userId);
    if (!m && !(k.type === 'group' && k.visibility === 'public')) fail('not_found', 404);
    return k;
  }

  /* ───────────── sessions & auth middleware ───────────── */
  function createSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(
      sha256(token),
      userId,
      nowIso(),
      expires.toISOString()
    );
    const secure = req.secure ? '; Secure' : '';
    res.append(
      'Set-Cookie',
      `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`
    );
  }
  function clearSessionCookie(req, res) {
    res.append('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${req.secure ? '; Secure' : ''}`);
  }

  /* ───────────── Google OAuth state cookie ───────────── */
  function googleRedirectUri(req) {
    if (google.redirectUri) return google.redirectUri;
    return `${req.protocol}://${req.get('host')}/api/auth/google/callback`;
  }
  function safeNext(value) {
    if (typeof value !== 'string') return '/dashboard';
    if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\r\n]/.test(value)) {
      return '/dashboard';
    }
    return value;
  }
  function readOAuthCookie(req) {
    const raw = parseCookies(req)[OAUTH_COOKIE];
    if (!raw) return null;
    try {
      const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  function setOAuthCookie(req, res, payload) {
    const value = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const secure = req.secure ? '; Secure' : '';
    res.append('Set-Cookie', `${OAUTH_COOKIE}=${value}; HttpOnly; Path=/api/auth; SameSite=Lax; Max-Age=600${secure}`);
  }
  function clearOAuthCookie(req, res) {
    res.append('Set-Cookie', `${OAUTH_COOKIE}=; HttpOnly; Path=/api/auth; SameSite=Lax; Max-Age=0${req.secure ? '; Secure' : ''}`);
  }

  app.use((req, _res, next) => {
    req.user = null;
    req.sessionHash = null;
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token && token.length >= 32) {
      const hash = sha256(token);
      const row = db
        .prepare(
          `SELECT s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
        )
        .get(hash);
      if (row && row.expires_at > nowIso()) {
        req.user = row;
        req.sessionHash = hash;
      } else if (row) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
      }
    }
    next();
  });

  function requireAuth(req, _res, next) {
    if (!req.user) return next(new AppError('not_authenticated', 401));
    next();
  }

  /* ═══════════════════════════ AUTH ROUTES ═══════════════════════════ */
  app.post('/api/auth/register', (req, res) => {
    rateLimit(`register:${req.ip}`, 20, 10 * 60 * 1000);
    const b = bodyOf(req);
    const name = str(b.name, 'invalid_name', 2, 60);
    const email = validEmail(b.email);
    if (!email) fail('invalid_email', 422);
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 72) fail('weak_password', 422);
    const language = LANGS.includes(b.language) ? b.language : 'ar';
    if (q.userByEmail(email)) fail('email_taken', 409);

    const id = crypto.randomUUID();
    const avatarColor = AVATAR_COLORS[crypto.randomInt(AVATAR_COLORS.length)];
    tx(() => {
      db.prepare(
        'INSERT INTO users (id, email, password_hash, name, avatar_color, language, theme, reminder_enabled, reminder_time, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
      ).run(id, email, hashPassword(b.password), name, avatarColor, language, 'light', 0, '20:00', nowIso());
      createSession(req, res, id);
    });
    res.status(201).json({ user: toProfile(q.userById(id)) });
  });

  app.post('/api/auth/login', (req, res) => {
    rateLimit(`login:${req.ip}`, 30, 10 * 60 * 1000);
    const b = bodyOf(req);
    const email = validEmail(b.email);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!email || !password) fail('invalid_credentials', 401);
    rateLimit(`login:${email}`, 15, 10 * 60 * 1000);
    const user = q.userByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) fail('invalid_credentials', 401);
    createSession(req, res, user.id);
    res.json({ user: toProfile(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user ? toProfile(req.user) : null });
  });

  app.get('/api/auth/providers', (_req, res) => {
    res.json({ google: googleEnabled, guest: true });
  });

  /* Sign in as a guest: creates a real session-backed account with no email/password. */
  app.post('/api/auth/guest', (req, res) => {
    rateLimit(`guest:${req.ip}`, 20, 10 * 60 * 1000);
    const b = bodyOf(req);
    const language = LANGS.includes(b.language) ? b.language : 'ar';
    const id = crypto.randomUUID();
    const avatarColor = AVATAR_COLORS[crypto.randomInt(AVATAR_COLORS.length)];
    tx(() => {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, name, avatar_color, language, theme, reminder_enabled, reminder_time, is_guest, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id,
        `guest-${id}@${GUEST_EMAIL_DOMAIN}`,
        '',
        GUEST_NAMES[language],
        avatarColor,
        language,
        'light',
        0,
        '20:00',
        1,
        nowIso()
      );
      createSession(req, res, id);
    });
    res.status(201).json({ user: toProfile(q.userById(id)) });
  });

  /* Google OAuth 2.0 (authorization code flow). Enabled when GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set. */
  app.get('/api/auth/google', (req, res, next) => {
    rateLimit(`oauth:${req.ip}`, 30, 10 * 60 * 1000);
    if (!googleEnabled) {
      // A browser following the button/link should land back on the login page with a
      // friendly error, never on a raw JSON page. API clients still receive JSON 503.
      const accept = String(req.headers.accept || '');
      if (accept.includes('text/html')) {
        return res.redirect(302, '/login?oauth=google&error=google_not_configured');
      }
      return next(new AppError('google_not_configured', 503));
    }
    const state = crypto.randomBytes(24).toString('hex');
    const lang = LANGS.includes(req.query.lang) ? req.query.lang : 'ar';
    const nextPath = safeNext(req.query.next);
    setOAuthCookie(req, res, { state, next: nextPath, lang });
    const url = new URL(google.authUrl);
    url.searchParams.set('client_id', google.clientId);
    url.searchParams.set('redirect_uri', googleRedirectUri(req));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('prompt', 'select_account');
    res.redirect(302, url.toString());
  });

  app.get('/api/auth/google/callback', async (req, res, next) => {
    const redirectError = (code) => {
      if (!res.headersSent) res.redirect(302, `${publicUrl}/login?oauth=google&error=${encodeURIComponent(code)}`);
    };
    try {
      rateLimit(`oauth-cb:${req.ip}`, 30, 10 * 60 * 1000);
      const pending = readOAuthCookie(req);
      clearOAuthCookie(req, res);
      if (!googleEnabled) return redirectError('google_not_configured');
      if (req.query.error) return redirectError('google_cancelled');
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      if (!pending || typeof pending.state !== 'string' || !state || pending.state !== state) {
        return redirectError('google_state');
      }
      if (!code) return redirectError('google_failed');

      let info;
      try {
        const tokenRes = await fetch(google.tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({
            code,
            client_id: google.clientId,
            client_secret: google.clientSecret,
            redirect_uri: googleRedirectUri(req),
            grant_type: 'authorization_code',
          }).toString(),
        });
        if (!tokenRes.ok) return redirectError('google_failed');
        const tokenData = await tokenRes.json();
        if (!tokenData || typeof tokenData.access_token !== 'string') return redirectError('google_failed');
        const profileRes = await fetch(google.userinfoUrl, {
          headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/json' },
        });
        if (!profileRes.ok) return redirectError('google_failed');
        info = await profileRes.json();
      } catch {
        return redirectError('google_failed');
      }

      const sub = info && typeof info.sub === 'string' ? info.sub : '';
      const email = info ? validEmail(info.email) : null;
      const verified = !!info && (info.email_verified === true || info.email_verified === 'true');
      if (!sub || !email) return redirectError('google_failed');
      if (!verified) return redirectError('google_email_unverified');

      let user = q.userByGoogleId(sub) || q.userByEmail(email);
      if (user) {
        // Never silently attach a different Google identity to an existing account.
        if (user.google_id && user.google_id !== sub) return redirectError('google_failed');
        if (!user.google_id) db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(sub, user.id);
      } else {
        const id = crypto.randomUUID();
        let name = typeof info.name === 'string' ? info.name.trim().slice(0, 60) : '';
        if (name.length < 2) name = email.split('@')[0].slice(0, 60) || 'User';
        const lang = LANGS.includes(pending.lang) ? pending.lang : 'ar';
        const avatarColor = AVATAR_COLORS[crypto.randomInt(AVATAR_COLORS.length)];
        tx(() => {
          db.prepare(
            `INSERT INTO users (id, email, password_hash, name, avatar_color, language, theme, reminder_enabled, reminder_time, is_guest, google_id, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
          ).run(
            id,
            email,
            hashPassword(crypto.randomBytes(32).toString('hex')),
            name,
            avatarColor,
            lang,
            'light',
            0,
            '20:00',
            0,
            sub,
            nowIso()
          );
        });
        user = q.userById(id);
      }

      createSession(req, res, user.id);
      res.redirect(302, `${publicUrl}${safeNext(pending.next)}`);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/me', requireAuth, (req, res) => {
    const b = bodyOf(req);
    const sets = [];
    const vals = [];
    if (b.name !== undefined) {
      sets.push('name = ?');
      vals.push(str(b.name, 'invalid_name', 2, 60));
    }
    if (b.avatarColor !== undefined) {
      if (!AVATAR_COLORS.includes(b.avatarColor)) fail('invalid_avatar', 422);
      sets.push('avatar_color = ?');
      vals.push(b.avatarColor);
    }
    if (b.language !== undefined) {
      if (!LANGS.includes(b.language)) fail('invalid_language', 422);
      sets.push('language = ?');
      vals.push(b.language);
    }
    if (b.theme !== undefined) {
      if (!THEMES.includes(b.theme)) fail('invalid_theme', 422);
      sets.push('theme = ?');
      vals.push(b.theme);
    }
    if (b.palette !== undefined) {
      if (!PALETTES.includes(b.palette)) fail('invalid_palette', 422);
      sets.push('palette = ?');
      vals.push(b.palette);
    }
    if (b.reminderEnabled !== undefined) {
      if (typeof b.reminderEnabled !== 'boolean') fail('invalid_input', 422);
      sets.push('reminder_enabled = ?');
      vals.push(b.reminderEnabled ? 1 : 0);
    }
    if (b.reminderTime !== undefined) {
      if (typeof b.reminderTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.reminderTime)) fail('invalid_time', 422);
      sets.push('reminder_time = ?');
      vals.push(b.reminderTime);
    }
    if (!sets.length) fail('invalid_input', 422);
    vals.push(req.user.id);
    db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    res.json({ user: toProfile(q.userById(req.user.id)) });
  });

  /* ═══════════════════════════ KHATMA ROUTES ═══════════════════════════ */
  function summarizeKhatma(row, userId) {
    const partsTotal = db.prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ?').get(row.id).c;
    const partsCompleted = db
      .prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ? AND completed_at IS NOT NULL')
      .get(row.id).c;
    const myOpenParts = db
      .prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ? AND assigned_to = ? AND completed_at IS NULL')
      .get(row.id, userId).c;
    const memberCount = db.prepare('SELECT COUNT(*) AS c FROM khatma_members WHERE khatma_id = ?').get(row.id).c;
    return {
      ...toKhatma(row),
      myRole: row.my_role,
      memberCount,
      partsTotal,
      partsCompleted,
      myOpenParts,
    };
  }

  app.get('/api/khatmas', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT k.*, m.role AS my_role FROM khatma_members m JOIN khatmas k ON k.id = m.khatma_id
         WHERE m.user_id = ? ORDER BY (k.completed_at IS NOT NULL) ASC, k.created_at DESC`
      )
      .all(req.user.id);
    res.json({ items: rows.map((r) => summarizeKhatma(r, req.user.id)) });
  });

  app.get('/api/explore', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT k.*, u.name AS owner_name,
           (SELECT COUNT(*) FROM khatma_members m WHERE m.khatma_id = k.id) AS member_count,
           (SELECT COUNT(*) FROM khatma_parts p WHERE p.khatma_id = k.id) AS parts_total,
           (SELECT COUNT(*) FROM khatma_parts p WHERE p.khatma_id = k.id AND p.completed_at IS NOT NULL) AS parts_completed,
           (SELECT COUNT(*) FROM khatma_parts p WHERE p.khatma_id = k.id AND p.completed_at IS NULL AND p.assigned_to IS NULL) AS parts_claimable,
           EXISTS (SELECT 1 FROM khatma_members m WHERE m.khatma_id = k.id AND m.user_id = ?) AS is_member
         FROM khatmas k JOIN users u ON u.id = k.owner_id
         WHERE k.type = 'group' AND k.visibility = 'public'
         ORDER BY (k.completed_at IS NOT NULL) ASC, k.created_at DESC LIMIT 60`
      )
      .all(req.user.id);
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        ownerName: r.owner_name,
        startDate: r.start_date,
        durationDays: r.duration_days,
        divisionMode: r.division_mode,
        memberCount: r.member_count,
        partsTotal: r.parts_total,
        partsCompleted: r.parts_completed,
        partsClaimable: r.parts_claimable,
        completedAt: r.completed_at,
        isMember: !!r.is_member,
        createdAt: r.created_at,
      })),
    });
  });

  app.post('/api/khatmas', requireAuth, (req, res) => {
    const b = bodyOf(req);
    const title = str(b.title, 'invalid_title', 1, 80);
    const description = optionalStr(b.description, 'invalid_description', 0, 500) ?? '';
    const type = b.type;
    if (type !== 'personal' && type !== 'group') fail('invalid_type', 422);
    let visibility = b.visibility === undefined ? 'private' : b.visibility;
    if (type === 'personal') visibility = 'private';
    if (visibility !== 'private' && visibility !== 'public') fail('invalid_visibility', 422);
    const durationDays = b.durationDays;
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) fail('invalid_duration', 422);
    const startDate = typeof b.startDate === 'string' ? b.startDate : '';
    const startT = parseDateUTC(startDate);
    if (startT === null) fail('invalid_start_date', 422);
    const todayT = parseDateUTC(localDate());
    if (startT < todayT - 366 * 86400000 || startT > todayT + 366 * 86400000) fail('invalid_start_date', 422);
    const divisionMode = b.divisionMode;
    if (!['daily', 'juz', 'hizb', 'surah'].includes(divisionMode)) fail('invalid_division', 422);
    if (type === 'group' && divisionMode === 'daily') fail('invalid_division', 422);

    const parts = buildParts(divisionMode, durationDays);
    const id = crypto.randomUUID();
    tx(() => {
      const now = nowIso();
      db.prepare(
        `INSERT INTO khatmas (id, owner_id, title, description, type, visibility, duration_days, start_date, division_mode, invite_code, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).run(id, req.user.id, title, description, type, visibility, durationDays, startDate, divisionMode, uniqueInviteCode(), now);
      db.prepare('INSERT INTO khatma_members (khatma_id, user_id, role, joined_at) VALUES (?,?,?,?)').run(
        id,
        req.user.id,
        'owner',
        now
      );
      const ins = db.prepare(
        `INSERT INTO khatma_parts (id, khatma_id, part_index, kind, juz_number, hizb_number, surah_number, day_number, start_page, end_page)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      );
      for (const p of parts) {
        ins.run(crypto.randomUUID(), id, p.partIndex, p.kind, p.juzNumber, p.hizbNumber, p.surahNumber, p.dayNumber, p.startPage, p.endPage);
      }
      addActivity(id, req.user, 'khatma_created', { type, divisionMode, durationDays });
      touchKhatma(id);
    });
    flushRealtime();
    res.status(201).json({ detail: getDetail(req.user.id, id) });
  });

  app.get('/api/khatmas/:id', requireAuth, (req, res) => {
    res.json({ detail: getDetail(req.user.id, req.params.id) });
  });

  app.patch('/api/khatmas/:id', requireAuth, (req, res) => {
    const k = requireOwner(req.params.id, req.user.id);
    const b = bodyOf(req);
    const sets = [];
    const vals = [];
    if (b.title !== undefined) {
      sets.push('title = ?');
      vals.push(str(b.title, 'invalid_title', 1, 80));
    }
    if (b.description !== undefined) {
      sets.push('description = ?');
      vals.push(optionalStr(b.description, 'invalid_description', 0, 500) ?? '');
    }
    if (b.visibility !== undefined && k.type === 'group') {
      if (b.visibility !== 'private' && b.visibility !== 'public') fail('invalid_visibility', 422);
      sets.push('visibility = ?');
      vals.push(b.visibility);
    }
    if (b.startDate !== undefined) {
      const t = parseDateUTC(typeof b.startDate === 'string' ? b.startDate : '');
      if (t === null) fail('invalid_start_date', 422);
      sets.push('start_date = ?');
      vals.push(b.startDate);
    }
    if (!sets.length) fail('invalid_input', 422);
    vals.push(k.id);
    tx(() => {
      db.prepare(`UPDATE khatmas SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      addActivity(k.id, req.user, 'khatma_updated', {});
      touchKhatma(k.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, k.id) });
  });

  app.delete('/api/khatmas/:id', requireAuth, (req, res) => {
    const k = requireOwner(req.params.id, req.user.id);
    tx(() => {
      const others = q.memberIds(k.id).filter((id) => id !== req.user.id);
      for (const uid of others) insertNotification(uid, 'khatma_deleted', { khatmaTitle: k.title }, null);
      db.prepare('DELETE FROM khatmas WHERE id = ?').run(k.id);
      touchKhatma(k.id, ...others);
    });
    flushRealtime();
    res.json({ ok: true });
  });

  app.get('/api/khatmas/:id/activity', requireAuth, (req, res) => {
    const k = requireView(req.params.id, req.user.id);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 60, 1), 100);
    const rows = db.prepare('SELECT * FROM khatma_activity WHERE khatma_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(k.id, limit);
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        khatmaId: r.khatma_id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        type: r.type,
        data: parseJson(r.data, {}),
        createdAt: r.created_at,
      })),
    });
  });

  app.get('/api/khatmas/:id/announcements', requireAuth, (req, res) => {
    const k = requireView(req.params.id, req.user.id);
    const rows = db.prepare('SELECT * FROM announcements WHERE khatma_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50').all(k.id);
    res.json({
      items: rows.map((r) => ({ id: r.id, khatmaId: r.khatma_id, authorId: r.author_id, authorName: r.author_name, body: r.body, createdAt: r.created_at })),
    });
  });

  app.post('/api/khatmas/:id/announcements', requireAuth, (req, res) => {
    const k = requireOwner(req.params.id, req.user.id);
    const body = str(bodyOf(req).body, 'invalid_body', 1, 1000);
    const id = crypto.randomUUID();
    const now = nowIso();
    tx(() => {
      db.prepare('INSERT INTO announcements (id, khatma_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?,?)').run(
        id,
        k.id,
        req.user.id,
        req.user.name,
        body,
        now
      );
      addActivity(k.id, req.user, 'announcement_posted', { preview: body.slice(0, 90) });
      const others = q.memberIds(k.id).filter((uid) => uid !== req.user.id);
      for (const uid of others) {
        insertNotification(uid, 'announcement', { khatmaId: k.id, khatmaTitle: k.title, actorName: req.user.name, body: body.slice(0, 140) }, `/khatmas/${k.id}`);
      }
      touchKhatma(k.id);
    });
    flushRealtime();
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
    res.status(201).json({ item: { id: row.id, khatmaId: row.khatma_id, authorId: row.author_id, authorName: row.author_name, body: row.body, createdAt: row.created_at } });
  });

  app.delete('/api/announcements/:id', requireAuth, (req, res) => {
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(req.params.id);
    if (!row) fail('not_found', 404);
    const k = requireOwner(row.khatma_id, req.user.id);
    tx(() => {
      db.prepare('DELETE FROM announcements WHERE id = ?').run(row.id);
      touchKhatma(k.id);
    });
    flushRealtime();
    res.json({ ok: true });
  });

  /* ───────────── invites & membership ───────────── */
  app.get('/api/invites/:code', requireAuth, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const k = db.prepare('SELECT * FROM khatmas WHERE invite_code = ?').get(code);
    if (!k || k.type !== 'group') fail('not_found', 404);
    const owner = q.userById(k.owner_id);
    const memberCount = db.prepare('SELECT COUNT(*) AS c FROM khatma_members WHERE khatma_id = ?').get(k.id).c;
    const partsTotal = db.prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ?').get(k.id).c;
    const partsCompleted = db.prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ? AND completed_at IS NOT NULL').get(k.id).c;
    res.json({
      preview: {
        khatmaId: k.id,
        title: k.title,
        description: k.description,
        type: k.type,
        visibility: k.visibility,
        ownerName: owner?.name || '',
        memberCount,
        durationDays: k.duration_days,
        startDate: k.start_date,
        partsTotal,
        partsCompleted,
        isMember: !!q.membership(k.id, req.user.id),
      },
    });
  });

  function joinKhatma(userId, user, k, joinSource) {
    const m = q.membership(k.id, userId);
    if (m) return;
    if (k.type !== 'group') fail('not_joinable', 422);
    if (k.completed_at) fail('khatma_closed', 409);
    tx(() => {
      db.prepare('INSERT INTO khatma_members (khatma_id, user_id, role, joined_at) VALUES (?,?,?,?)').run(k.id, userId, 'member', nowIso());
      addActivity(k.id, user, 'member_joined', { memberName: user.name, via: joinSource });
      if (k.owner_id !== userId) {
        insertNotification(k.owner_id, 'member_joined', { khatmaId: k.id, khatmaTitle: k.title, actorName: user.name }, `/khatmas/${k.id}`);
      }
      touchKhatma(k.id);
    });
  }

  app.post('/api/khatmas/join', requireAuth, (req, res) => {
    rateLimit(`join:${req.user.id}`, 30, 5 * 60 * 1000);
    const raw = bodyOf(req).code;
    if (typeof raw !== 'string') fail('invalid_code', 422);
    const code = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{4,16}$/.test(code)) fail('invalid_code', 422);
    const k = db.prepare('SELECT * FROM khatmas WHERE invite_code = ?').get(code);
    if (!k) fail('invalid_code', 404);
    joinKhatma(req.user.id, req.user, k, 'code');
    flushRealtime();
    res.json({ khatmaId: k.id });
  });

  app.post('/api/khatmas/:id/join', requireAuth, (req, res) => {
    const k = db.prepare('SELECT * FROM khatmas WHERE id = ?').get(req.params.id);
    if (!k || k.type !== 'group' || k.visibility !== 'public') {
      // Private khatmas stay hidden unless the user is already a member.
      if (k && q.membership(k.id, req.user.id)) return res.json({ khatmaId: k.id });
      fail('not_found', 404);
    }
    joinKhatma(req.user.id, req.user, k, 'public');
    flushRealtime();
    res.json({ khatmaId: k.id });
  });

  app.post('/api/khatmas/:id/leave', requireAuth, (req, res) => {
    const k = requireKhatmaRow(req.params.id);
    const m = q.membership(k.id, req.user.id);
    if (!m) {
      if (k.type === 'group' && k.visibility === 'public') fail('not_member', 403);
      fail('not_found', 404);
    }
    if (k.type !== 'group') fail('cannot_leave', 422);
    if (k.owner_id === req.user.id) fail('owner_cannot_leave', 409);
    tx(() => {
      db.prepare('UPDATE khatma_parts SET assigned_to = NULL WHERE khatma_id = ? AND assigned_to = ?').run(k.id, req.user.id);
      db.prepare('DELETE FROM khatma_members WHERE khatma_id = ? AND user_id = ?').run(k.id, req.user.id);
      addActivity(k.id, req.user, 'member_left', { memberName: req.user.name });
      insertNotification(k.owner_id, 'member_left', { khatmaId: k.id, khatmaTitle: k.title, actorName: req.user.name }, `/khatmas/${k.id}`);
      touchKhatma(k.id, req.user.id);
    });
    flushRealtime();
    res.json({ ok: true });
  });

  app.delete('/api/khatmas/:id/members/:userId', requireAuth, (req, res) => {
    const k = requireOwner(req.params.id, req.user.id);
    const targetId = req.params.userId;
    if (targetId === k.owner_id) fail('cannot_remove_owner', 409);
    const target = q.userById(targetId);
    if (!target || !q.membership(k.id, targetId)) fail('not_found', 404);
    tx(() => {
      db.prepare('UPDATE khatma_parts SET assigned_to = NULL WHERE khatma_id = ? AND assigned_to = ?').run(k.id, targetId);
      db.prepare('DELETE FROM khatma_members WHERE khatma_id = ? AND user_id = ?').run(k.id, targetId);
      addActivity(k.id, req.user, 'member_removed', { memberName: target.name, memberId: targetId });
      insertNotification(targetId, 'removed_from_khatma', { khatmaId: k.id, khatmaTitle: k.title, actorName: req.user.name }, null);
      touchKhatma(k.id, targetId);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, k.id) });
  });

  app.post('/api/khatmas/:id/transfer', requireAuth, (req, res) => {
    const k = requireOwner(req.params.id, req.user.id);
    if (k.type !== 'group') fail('not_group', 422);
    const targetId = bodyOf(req).userId;
    if (typeof targetId !== 'string' || targetId === k.owner_id) fail('invalid_input', 422);
    const target = q.userById(targetId);
    if (!target || !q.membership(k.id, targetId)) fail('not_member', 422);
    tx(() => {
      db.prepare("UPDATE khatmas SET owner_id = ? WHERE id = ?").run(targetId, k.id);
      db.prepare("UPDATE khatma_members SET role = 'member' WHERE khatma_id = ? AND user_id = ?").run(k.id, req.user.id);
      db.prepare("UPDATE khatma_members SET role = 'owner' WHERE khatma_id = ? AND user_id = ?").run(k.id, targetId);
      addActivity(k.id, req.user, 'ownership_transferred', { newOwnerName: target.name, newOwnerId: targetId });
      insertNotification(targetId, 'ownership_transferred', { khatmaId: k.id, khatmaTitle: k.title, actorName: req.user.name }, `/khatmas/${k.id}`);
      touchKhatma(k.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, k.id) });
  });

  /* ───────────── parts ───────────── */
  function partContext(partId) {
    const part = q.part(partId);
    if (!part) fail('not_found', 404);
    const khatma = q.khatma(part.khatma_id);
    if (!khatma) fail('not_found', 404);
    return { part, khatma };
  }

  function findIncompleteParts(khatmaId) {
    return db.prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE khatma_id = ? AND completed_at IS NULL').get(khatmaId).c;
  }

  app.post('/api/parts/:id/claim', requireAuth, (req, res) => {
    const { part, khatma } = partContext(req.params.id);
    requireMember(khatma.id, req.user.id);
    if (khatma.type !== 'group') fail('not_group', 422);
    if (part.completed_at) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    if (part.assigned_to && part.assigned_to !== req.user.id) fail('part_taken', 409);
    if (part.assigned_to === req.user.id) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    if (khatma.completed_at) fail('khatma_closed', 409);
    tx(() => {
      const r = db
        .prepare('UPDATE khatma_parts SET assigned_to = ? WHERE id = ? AND assigned_to IS NULL AND completed_at IS NULL')
        .run(req.user.id, part.id);
      if (r.changes === 0) fail('part_taken', 409);
      addActivity(khatma.id, req.user, 'part_claimed', { part: partDescriptor(part) });
      touchKhatma(khatma.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, khatma.id) });
  });

  app.post('/api/parts/:id/release', requireAuth, (req, res) => {
    const { part, khatma } = partContext(req.params.id);
    requireMember(khatma.id, req.user.id);
    if (khatma.type !== 'group') fail('not_group', 422);
    if (part.completed_at) fail('part_completed', 409);
    if (!part.assigned_to) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    if (part.assigned_to !== req.user.id) fail('forbidden', 403);
    tx(() => {
      db.prepare('UPDATE khatma_parts SET assigned_to = NULL WHERE id = ?').run(part.id);
      addActivity(khatma.id, req.user, 'part_released', { part: partDescriptor(part) });
      touchKhatma(khatma.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, khatma.id) });
  });

  app.post('/api/parts/:id/assign', requireAuth, (req, res) => {
    const { part, khatma } = partContext(req.params.id);
    requireOwner(khatma.id, req.user.id);
    if (khatma.type !== 'group') fail('not_group', 422);
    if (part.completed_at) fail('part_completed', 409);
    const targetId = bodyOf(req).userId;
    if (targetId === null || targetId === undefined || targetId === '') {
      if (!part.assigned_to) return res.json({ detail: getDetail(req.user.id, khatma.id) });
      tx(() => {
        db.prepare('UPDATE khatma_parts SET assigned_to = NULL WHERE id = ?').run(part.id);
        addActivity(khatma.id, req.user, 'part_unassigned', { part: partDescriptor(part) });
        touchKhatma(khatma.id);
      });
      flushRealtime();
      return res.json({ detail: getDetail(req.user.id, khatma.id) });
    }
    if (typeof targetId !== 'string') fail('invalid_input', 422);
    const target = q.userById(targetId);
    if (!target || !q.membership(khatma.id, targetId)) fail('not_member', 422);
    if (part.assigned_to === targetId) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    tx(() => {
      db.prepare('UPDATE khatma_parts SET assigned_to = ? WHERE id = ?').run(targetId, part.id);
      addActivity(khatma.id, req.user, 'part_assigned', { part: partDescriptor(part), assigneeName: target.name, assigneeId: targetId });
      if (targetId !== req.user.id) {
        insertNotification(
          targetId,
          'part_assigned',
          { khatmaId: khatma.id, khatmaTitle: khatma.title, part: partDescriptor(part), actorName: req.user.name },
          `/khatmas/${khatma.id}`
        );
      }
      touchKhatma(khatma.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, khatma.id) });
  });

  app.post('/api/parts/:id/complete', requireAuth, (req, res) => {
    const { part, khatma } = partContext(req.params.id);
    requireMember(khatma.id, req.user.id);
    if (part.completed_at) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    if (khatma.type === 'group' && part.assigned_to && part.assigned_to !== req.user.id && khatma.owner_id !== req.user.id) {
      fail('forbidden', 403);
    }
    tx(() => {
      const now = nowIso();
      const assignee = part.assigned_to || req.user.id;
      db.prepare('UPDATE khatma_parts SET assigned_to = ?, completed_at = ?, completed_by = ? WHERE id = ?').run(
        assignee,
        now,
        req.user.id,
        part.id
      );
      const pages = part.end_page - part.start_page + 1;
      const desc = partDescriptor(part);
      db.prepare(
        `INSERT INTO reading_log (id, user_id, khatma_id, khatma_title, part_id, part_json, pages, kind, occurred_on, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      ).run(crypto.randomUUID(), req.user.id, khatma.id, khatma.title, part.id, JSON.stringify(desc), pages, 'part_completed', localDate(), now);
      addActivity(khatma.id, req.user, 'part_completed', { part: desc });

      const notified = new Set();
      const notify = (uid) => {
        if (!uid || uid === req.user.id || notified.has(uid)) return;
        notified.add(uid);
        insertNotification(
          uid,
          'part_completed',
          { khatmaId: khatma.id, khatmaTitle: khatma.title, part: desc, actorName: req.user.name },
          `/khatmas/${khatma.id}`
        );
      };
      notify(khatma.owner_id);
      notify(assignee);

      if (findIncompleteParts(khatma.id) === 0) {
        db.prepare('UPDATE khatmas SET completed_at = ? WHERE id = ?').run(now, khatma.id);
        addActivity(khatma.id, null, 'khatma_completed', {});
        for (const uid of q.memberIds(khatma.id)) {
          if (uid === req.user.id) continue;
          insertNotification(uid, 'khatma_completed', { khatmaId: khatma.id, khatmaTitle: khatma.title }, `/khatmas/${khatma.id}`);
        }
      }
      touchKhatma(khatma.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, khatma.id) });
  });

  app.post('/api/parts/:id/uncomplete', requireAuth, (req, res) => {
    const { part, khatma } = partContext(req.params.id);
    requireMember(khatma.id, req.user.id);
    if (!part.completed_at) return res.json({ detail: getDetail(req.user.id, khatma.id) });
    if (
      khatma.type === 'group' &&
      khatma.owner_id !== req.user.id &&
      part.completed_by !== req.user.id &&
      part.assigned_to !== req.user.id
    ) {
      fail('forbidden', 403);
    }
    tx(() => {
      db.prepare('UPDATE khatma_parts SET completed_at = NULL, completed_by = NULL WHERE id = ?').run(part.id);
      db.prepare("DELETE FROM reading_log WHERE user_id = ? AND part_id = ? AND kind = 'part_completed'").run(req.user.id, part.id);
      addActivity(khatma.id, req.user, 'part_uncompleted', { part: partDescriptor(part) });
      if (khatma.completed_at) db.prepare('UPDATE khatmas SET completed_at = NULL WHERE id = ?').run(khatma.id);
      touchKhatma(khatma.id);
    });
    flushRealtime();
    res.json({ detail: getDetail(req.user.id, khatma.id) });
  });

  /* ═══════════════════════════ READING ROUTES ═══════════════════════════ */
  app.get('/api/reading/progress', requireAuth, (req, res) => {
    const r = db.prepare('SELECT * FROM reading_progress WHERE user_id = ?').get(req.user.id);
    res.json({
      progress: r
        ? { userId: r.user_id, surahNumber: r.surah_number, ayahNumber: r.ayah_number, pageNumber: r.page_number, updatedAt: r.updated_at }
        : null,
    });
  });

  app.put('/api/reading/progress', requireAuth, (req, res) => {
    const b = bodyOf(req);
    const surahNumber = Number(b.surahNumber);
    const ayahNumber = Number(b.ayahNumber);
    const pageNumber = Number(b.pageNumber);
    if (!isValidReference(surahNumber, ayahNumber, pageNumber)) fail('invalid_reference', 422);
    const now = nowIso();
    db.prepare(
      `INSERT INTO reading_progress (user_id, surah_number, ayah_number, page_number, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET surah_number = excluded.surah_number, ayah_number = excluded.ayah_number,
         page_number = excluded.page_number, updated_at = excluded.updated_at`
    ).run(req.user.id, surahNumber, ayahNumber, pageNumber, now);
    res.json({ progress: { userId: req.user.id, surahNumber, ayahNumber, pageNumber, updatedAt: now } });
  });

  const toBookmark = (r) => ({
    id: r.id,
    kind: r.kind || (r.ayah_number == null ? 'surah' : 'verse'),
    surahNumber: r.surah_number,
    ayahNumber: r.ayah_number,
    pageNumber: r.page_number,
    createdAt: r.created_at,
  });

  app.get('/api/bookmarks', requireAuth, (req, res) => {
    const rows = db.prepare('SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC, rowid DESC').all(req.user.id);
    res.json({ items: rows.map(toBookmark) });
  });

  app.post('/api/bookmarks', requireAuth, (req, res) => {
    const b = bodyOf(req);
    const surahNumber = Number(b.surahNumber);
    const surah = getSurah(surahNumber);
    if (!surah) fail('invalid_reference', 422);
    const hasAyah = b.ayahNumber !== null && b.ayahNumber !== undefined;
    let ayahNumber = null;
    let pageNumber = Number(b.pageNumber);
    let kind = b.kind === 'page' ? 'page' : b.kind === 'surah' || !hasAyah ? 'surah' : 'verse';
    if (kind === 'page') {
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > TOTAL_PAGES) fail('invalid_reference', 422);
      ayahNumber = null;
    } else if (kind === 'verse') {
      ayahNumber = Number(b.ayahNumber);
      if (!Number.isInteger(ayahNumber) || ayahNumber < 1 || ayahNumber > surah.ayahCount) fail('invalid_reference', 422);
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > TOTAL_PAGES) pageNumber = surah.startPage;
    } else {
      kind = 'surah';
      ayahNumber = null;
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > TOTAL_PAGES) pageNumber = surah.startPage;
    }
    const existing =
      kind === 'page'
        ? db.prepare("SELECT * FROM bookmarks WHERE user_id = ? AND kind = 'page' AND page_number = ?").get(req.user.id, pageNumber)
        : kind === 'verse'
          ? db.prepare("SELECT * FROM bookmarks WHERE user_id = ? AND kind = 'verse' AND surah_number = ? AND ayah_number = ?").get(req.user.id, surahNumber, ayahNumber)
          : db.prepare("SELECT * FROM bookmarks WHERE user_id = ? AND kind = 'surah' AND surah_number = ? AND ayah_number IS NULL").get(req.user.id, surahNumber);
    if (existing) return res.json({ item: toBookmark(existing) });
    const id = crypto.randomUUID();
    const now = nowIso();
    db.prepare('INSERT INTO bookmarks (id, user_id, kind, surah_number, ayah_number, page_number, created_at) VALUES (?,?,?,?,?,?,?)').run(
      id,
      req.user.id,
      kind,
      surahNumber,
      ayahNumber,
      pageNumber,
      now
    );
    res.status(201).json({ item: { id, kind, surahNumber, ayahNumber, pageNumber, createdAt: now } });
  });

  app.delete('/api/bookmarks/:id', requireAuth, (req, res) => {
    const r = db.prepare('DELETE FROM bookmarks WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
    if (r.changes === 0) fail('not_found', 404);
    res.json({ ok: true });
  });

  app.get('/api/history', requireAuth, (req, res) => {
    const rows = db.prepare('SELECT * FROM reading_log WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 120').all(req.user.id);
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        khatmaId: r.khatma_id,
        khatmaTitle: r.khatma_title,
        partId: r.part_id,
        pages: r.pages,
        kind: r.kind,
        occurredOn: r.occurred_on,
        createdAt: r.created_at,
        part: parseJson(r.part_json, null),
      })),
    });
  });

  /* ───────────── stats & achievements ───────────── */
  function computeStats(userId) {
    const khatmaRows = db
      .prepare('SELECT k.* FROM khatma_members m JOIN khatmas k ON k.id = m.khatma_id WHERE m.user_id = ?')
      .all(userId);
    const totalKhatmas = khatmaRows.length;
    const activeKhatmas = khatmaRows.filter((k) => !k.completed_at).length;
    const completedKhatmas = khatmaRows.filter((k) => k.completed_at).length;
    const personalKhatmas = khatmaRows.filter((k) => k.type === 'personal').length;
    const groupKhatmas = khatmaRows.filter((k) => k.type === 'group').length;

    const partsCompleted = db.prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE completed_by = ?').get(userId).c;
    const partsAssigned = db
      .prepare('SELECT COUNT(*) AS c FROM khatma_parts WHERE assigned_to = ? AND completed_at IS NULL').get(userId).c;
    const partsRemaining = khatmaRows
      .filter((k) => !k.completed_at)
      .reduce((sum, k) => {
        const r = db
          .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN completed_at IS NOT NULL THEN 1 ELSE 0 END) AS done FROM khatma_parts WHERE khatma_id = ?')
          .get(k.id);
        return sum + (r.total - (r.done || 0));
      }, 0);

    const logAgg = db.prepare('SELECT COALESCE(SUM(pages),0) AS pages, COUNT(*) AS cnt FROM reading_log WHERE user_id = ?').get(userId);
    const pagesRead = logAgg.pages;
    const today = localDate();
    const todayAgg = db
      .prepare('SELECT COALESCE(SUM(pages),0) AS pages, COUNT(*) AS cnt FROM reading_log WHERE user_id = ? AND occurred_on = ?')
      .get(userId, today);

    const datesAsc = db
      .prepare('SELECT DISTINCT occurred_on AS d FROM reading_log WHERE user_id = ? ORDER BY occurred_on ASC')
      .all(userId)
      .map((r) => r.d);
    const dateSet = new Set(datesAsc);
    let dayStreak = 0;
    let cursor = dateSet.has(today) ? today : addDays(today, -1);
    while (dateSet.has(cursor)) {
      dayStreak++;
      cursor = addDays(cursor, -1);
    }
    let bestStreak = 0;
    let run = 0;
    let prev = null;
    for (const d of datesAsc) {
      run = prev && addDays(prev, 1) === d ? run + 1 : 1;
      if (run > bestStreak) bestStreak = run;
      prev = d;
    }

    const pageByDay = new Map(
      db
        .prepare('SELECT occurred_on AS d, SUM(pages) AS pages FROM reading_log WHERE user_id = ? AND occurred_on >= ? GROUP BY occurred_on')
        .all(userId, addDays(today, -6))
        .map((r) => [r.d, r.pages])
    );
    const weekly = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      weekly.push({ date: d, pages: pageByDay.get(d) || 0 });
    }

    const base = {
      totalKhatmas,
      activeKhatmas,
      completedKhatmas,
      personalKhatmas,
      groupKhatmas,
      groupsJoined: groupKhatmas,
      partsCompleted,
      partsAssigned,
      partsRemaining,
      pagesRead,
      dayStreak,
      bestStreak,
      completedToday: todayAgg.cnt,
      pagesToday: todayAgg.pages,
      weekly,
    };

    // Unlock achievements (idempotent).
    const existing = new Map(
      db.prepare('SELECT code, unlocked_at FROM user_achievements WHERE user_id = ?').all(userId).map((r) => [r.code, r.unlocked_at])
    );
    let newlyUnlocked = false;
    for (const a of ACHIEVEMENTS) {
      if ((base[a.metric] || 0) >= a.threshold && !existing.has(a.code)) {
        const at = nowIso();
        db.prepare('INSERT OR IGNORE INTO user_achievements (user_id, code, unlocked_at) VALUES (?,?,?)').run(userId, a.code, at);
        existing.set(a.code, at);
        newlyUnlocked = true;
      }
    }
    if (newlyUnlocked) touchUser(userId);
    const unreadNotifications = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(userId).c;
    return {
      ...base,
      achievements: ACHIEVEMENTS.map((a) => ({ code: a.code, unlockedAt: existing.get(a.code) || null })),
      unreadNotifications,
    };
  }

  app.get('/api/stats', requireAuth, (req, res) => {
    const stats = computeStats(req.user.id);
    flushRealtime();
    res.json({ stats });
  });

  /* ═══════════════════════════ NOTIFICATIONS ═══════════════════════════ */
  const toNotification = (r) => ({
    id: r.id,
    userId: r.user_id,
    type: r.type,
    data: parseJson(r.data, {}),
    link: r.link,
    readAt: r.read_at,
    createdAt: r.created_at,
  });

  app.get('/api/notifications', requireAuth, (req, res) => {
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 80').all(req.user.id);
    const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(req.user.id).c;
    res.json({ items: rows.map(toNotification), unread });
  });

  app.post('/api/notifications/read-all', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(nowIso(), req.user.id);
    touchUser(req.user.id);
    flushRealtime();
    res.json({ ok: true });
  });

  app.post('/api/notifications/daily-reminder', requireAuth, (req, res) => {
    const u = req.user;
    if (!u.reminder_enabled) return res.json({ item: null });
    if (timeHM() < u.reminder_time) return res.json({ item: null });
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const exists = db
      .prepare("SELECT 1 AS x FROM notifications WHERE user_id = ? AND type = 'daily_reminder' AND created_at >= ?")
      .get(u.id, dayStart.toISOString());
    if (exists) return res.json({ item: null });
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO notifications (id, user_id, type, data, link, created_at) VALUES (?,?,?,?,?,?)').run(
      id,
      u.id,
      'daily_reminder',
      JSON.stringify({ name: u.name }),
      '/dashboard',
      nowIso()
    );
    touchUser(u.id);
    flushRealtime();
    res.status(201).json({ item: toNotification(db.prepare('SELECT * FROM notifications WHERE id = ?').get(id)) });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
    const r = db.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?').run(nowIso(), req.params.id, req.user.id);
    if (r.changes === 0) fail('not_found', 404);
    touchUser(req.user.id);
    flushRealtime();
    res.json({ ok: true });
  });

  /* ═══════════════════════════ REALTIME (SSE) ═══════════════════════════ */
  app.get('/api/realtime', requireAuth, (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
    let set = sseClients.get(req.user.id);
    if (!set) {
      set = new Set();
      sseClients.set(req.user.id, set);
    }
    set.add(res);
    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* ignore */
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(ping);
      set.delete(res);
      if (set.size === 0) sseClients.delete(req.user.id);
    });
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true, mode: 'local', time: nowIso() }));

  /* API 404 + error handler */
  app.use('/api', (_req, _res, next) => next(new AppError('not_found', 404)));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code } });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'invalid_request' } });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'invalid_request' } });
    }
    console.error('[api] unexpected error:', err);
    res.status(500).json({ error: { code: 'unknown' } });
  });

  /* ═══════════════════════════ STATIC (production local mode) ═══════════════════════════ */
  if (serveStatic && distDir) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(distDir, 'index.html'));
    });
  }

  return { app, db, dataDir };
}
