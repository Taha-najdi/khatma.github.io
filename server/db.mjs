/**
 * Local SQLite database (Node's built-in node:sqlite — no native dependencies).
 * Mirrors the Supabase/PostgreSQL schema in supabase/migrations so the client
 * can run against either backend through the same interface.
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT 'emerald',
  language TEXT NOT NULL DEFAULT 'ar',
  theme TEXT NOT NULL DEFAULT 'light',
  palette TEXT NOT NULL DEFAULT 'emerald',
  reminder_enabled INTEGER NOT NULL DEFAULT 0,
  reminder_time TEXT NOT NULL DEFAULT '20:00',
  is_guest INTEGER NOT NULL DEFAULT 0,
  google_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS khatmas (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('personal','group')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public')),
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  start_date TEXT NOT NULL,
  division_mode TEXT NOT NULL CHECK (division_mode IN ('daily','juz','hizb','surah')),
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_khatmas_owner ON khatmas(owner_id);
CREATE INDEX IF NOT EXISTS idx_khatmas_public ON khatmas(visibility, type);

CREATE TABLE IF NOT EXISTS khatma_members (
  khatma_id TEXT NOT NULL REFERENCES khatmas(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (khatma_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_members_user ON khatma_members(user_id);

CREATE TABLE IF NOT EXISTS khatma_parts (
  id TEXT PRIMARY KEY,
  khatma_id TEXT NOT NULL REFERENCES khatmas(id) ON DELETE CASCADE,
  part_index INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('daily','juz','hizb','surah')),
  juz_number INTEGER,
  hizb_number INTEGER,
  surah_number INTEGER,
  day_number INTEGER,
  start_page INTEGER NOT NULL,
  end_page INTEGER NOT NULL,
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  completed_at TEXT,
  completed_by TEXT,
  UNIQUE (khatma_id, part_index)
);
CREATE INDEX IF NOT EXISTS idx_parts_khatma ON khatma_parts(khatma_id);
CREATE INDEX IF NOT EXISTS idx_parts_assigned ON khatma_parts(assigned_to);

CREATE TABLE IF NOT EXISTS khatma_activity (
  id TEXT PRIMARY KEY,
  khatma_id TEXT NOT NULL REFERENCES khatmas(id) ON DELETE CASCADE,
  actor_id TEXT,
  actor_name TEXT,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_khatma ON khatma_activity(khatma_id, created_at);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  khatma_id TEXT NOT NULL REFERENCES khatmas(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  author_name TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_announcements_khatma ON announcements(khatma_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

CREATE TABLE IF NOT EXISTS reading_progress (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER NOT NULL,
  page_number INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'verse',
  surah_number INTEGER NOT NULL,
  ayah_number INTEGER,
  page_number INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(user_id, created_at);

CREATE TABLE IF NOT EXISTS reading_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  khatma_id TEXT,
  khatma_title TEXT,
  part_id TEXT,
  part_json TEXT,
  pages INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'part_completed',
  occurred_on TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_log_user ON reading_log(user_id, occurred_on);
CREATE INDEX IF NOT EXISTS idx_log_part ON reading_log(part_id);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, code)
);
`;

export function openDatabase(dataDir) {
  const dir = resolve(dataDir);
  mkdirSync(dir, { recursive: true });
  const dbFile = resolve(dir, 'khatma.db');
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);

  // Lightweight in-place migrations for databases created by earlier versions.
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('palette')) {
    db.exec("ALTER TABLE users ADD COLUMN palette TEXT NOT NULL DEFAULT 'emerald'");
  }
  if (!userCols.includes('is_guest')) {
    db.exec('ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.includes('google_id')) {
    db.exec('ALTER TABLE users ADD COLUMN google_id TEXT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL');

  // Bookmarks: verse bookmarks, Surah favourites and Mushaf page bookmarks share
  // one table and are separated by `kind`. Older rows are backfilled from ayah_number.
  const bookmarkCols = db.prepare('PRAGMA table_info(bookmarks)').all().map((c) => c.name);
  if (!bookmarkCols.includes('kind')) {
    db.exec("ALTER TABLE bookmarks ADD COLUMN kind TEXT NOT NULL DEFAULT 'verse'");
    db.exec("UPDATE bookmarks SET kind = 'surah' WHERE ayah_number IS NULL");
  }
  db.exec('DROP INDEX IF EXISTS idx_bookmarks_unique_ayah');
  db.exec('DROP INDEX IF EXISTS idx_bookmarks_unique_surah');
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bookmarks_unique_ayah ON bookmarks(user_id, surah_number, ayah_number) WHERE kind = 'verse'");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bookmarks_unique_surah ON bookmarks(user_id, surah_number) WHERE kind = 'surah'");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bookmarks_unique_page ON bookmarks(user_id, page_number) WHERE kind = 'page'");

  let depth = 0;
  function tx(fn) {
    if (depth > 0) return fn();
    depth++;
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore rollback errors */
      }
      throw err;
    } finally {
      depth--;
    }
  }

  return { db, tx, file: dbFile };
}
