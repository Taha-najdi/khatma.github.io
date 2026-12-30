-- ═══════════════════════════════════════════════════════════════════════════
-- KHATMA (ختمة) — Supabase / PostgreSQL schema
-- Migration 0001: tables, helper functions, Row Level Security, realtime
--
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL
-- editor. The migration is also validated in CI-less local tests against
-- PGlite (tests/sql.test.mjs).
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────── 0. Role / auth bootstrap ─────────────────────────
-- On a hosted Supabase project these roles and the `auth` schema already exist,
-- so the blocks below are no-ops. On a plain PostgreSQL / PGlite database they
-- create minimal stand-ins so the same migrations can run and be tested.

do $bootstrap$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$bootstrap$;

do $auth$
begin
  if not exists (select 1 from pg_namespace where nspname = 'auth') then
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
  end if;

  if to_regprocedure('auth.uid()') is null then
    execute $fn$
      create function auth.uid() returns uuid
      language sql stable
      as 'select (nullif(current_setting(''request.jwt.claims'', true), '''')::jsonb ->> ''sub'')::uuid'
    $fn$;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  end if;

  if to_regclass('auth.users') is null then
    create table auth.users (
      id uuid primary key default gen_random_uuid(),
      email text unique,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
  end if;
end
$auth$;

grant usage on schema public to anon, authenticated, service_role;

-- ───────────────────────── 1. Tables ─────────────────────────

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  avatar_color text not null default 'emerald'
    check (avatar_color in ('emerald', 'gold', 'teal', 'plum', 'rose', 'ocean', 'amber', 'sage')),
  language text not null default 'ar' check (language in ('ar', 'fr', 'en')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  palette text not null default 'emerald' check (palette in ('emerald', 'sapphire', 'plum', 'terracotta')),
  reminder_enabled boolean not null default false,
  reminder_time text not null default '20:00' check (reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.khatmas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  type text not null check (type in ('personal', 'group')),
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  duration_days integer not null check (duration_days between 1 and 365),
  start_date date not null,
  division_mode text not null check (division_mode in ('daily', 'juz', 'hizb', 'surah')),
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint khatmas_personal_is_private check (type = 'group' or visibility = 'private')
);
create index if not exists idx_khatmas_owner on public.khatmas (owner_id);
create index if not exists idx_khatmas_public on public.khatmas (visibility, type);

create table if not exists public.khatma_members (
  khatma_id uuid not null references public.khatmas (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (khatma_id, user_id)
);
create index if not exists idx_members_user on public.khatma_members (user_id);

create table if not exists public.khatma_parts (
  id uuid primary key default gen_random_uuid(),
  khatma_id uuid not null references public.khatmas (id) on delete cascade,
  part_index integer not null check (part_index >= 1),
  kind text not null check (kind in ('daily', 'juz', 'hizb', 'surah')),
  juz_number integer,
  hizb_number integer,
  surah_number integer,
  day_number integer,
  start_page integer not null check (start_page between 1 and 604),
  end_page integer not null check (end_page between 1 and 604),
  assigned_to uuid references public.profiles (id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  unique (khatma_id, part_index),
  constraint khatma_parts_page_range check (end_page >= start_page)
);
create index if not exists idx_parts_khatma on public.khatma_parts (khatma_id);
create index if not exists idx_parts_assigned on public.khatma_parts (assigned_to);

create table if not exists public.khatma_activity (
  id uuid primary key default gen_random_uuid(),
  khatma_id uuid not null references public.khatmas (id) on delete cascade,
  actor_id uuid,
  actor_name text,
  type text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_activity_khatma on public.khatma_activity (khatma_id, created_at desc);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  khatma_id uuid not null references public.khatmas (id) on delete cascade,
  author_id uuid not null,
  author_name text,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists idx_announcements_khatma on public.announcements (khatma_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  data jsonb not null default '{}'::jsonb,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications (user_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications (user_id) where read_at is null;

create table if not exists public.reading_progress (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  surah_number integer not null check (surah_number between 1 and 114),
  ayah_number integer not null check (ayah_number >= 1),
  page_number integer not null check (page_number between 1 and 604),
  updated_at timestamptz not null default now()
);

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  surah_number integer not null check (surah_number between 1 and 114),
  ayah_number integer check (ayah_number is null or ayah_number >= 1),
  page_number integer not null check (page_number between 1 and 604),
  created_at timestamptz not null default now()
);
create index if not exists idx_bookmarks_user on public.bookmarks (user_id, created_at desc);
create unique index if not exists idx_bookmarks_unique_ayah
  on public.bookmarks (user_id, surah_number, ayah_number) where ayah_number is not null;
create unique index if not exists idx_bookmarks_unique_surah
  on public.bookmarks (user_id, surah_number) where ayah_number is null;

-- Reading history survives khatma deletion: khatma_id / part_id are intentionally
-- not foreign keys, and the khatma title + part descriptor are denormalised.
create table if not exists public.reading_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  khatma_id uuid,
  khatma_title text,
  part_id uuid,
  part_json jsonb,
  pages integer not null default 0,
  kind text not null default 'part_completed',
  occurred_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists idx_log_user on public.reading_log (user_id, occurred_on);
create index if not exists idx_log_part on public.reading_log (part_id);

create table if not exists public.user_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, code)
);

-- Reference table with the canonical Mushaf divisions (30 Juz, 60 Hizb, 114 Surahs).
-- Populated by migration 0002 (generated from the verified bundled dataset).
create table if not exists public.quran_divisions (
  kind text not null check (kind in ('juz', 'hizb', 'surah')),
  idx integer not null,
  juz_number integer,
  surah_number integer,
  start_page integer not null check (start_page between 1 and 604),
  end_page integer not null check (end_page between 1 and 604),
  primary key (kind, idx),
  constraint quran_divisions_range check (end_page >= start_page)
);

-- New auth users automatically get a profile built from their sign-up metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_lang text;
begin
  v_name := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(coalesce(new.email, 'user@khatma'), '@', 1));
  v_name := left(coalesce(nullif(v_name, ''), 'User'), 60);
  v_lang := coalesce(new.raw_user_meta_data ->> 'language', 'ar');
  if v_lang not in ('ar', 'fr', 'en') then
    v_lang := 'ar';
  end if;
  insert into public.profiles (id, email, name, avatar_color, language)
  values (new.id, coalesce(new.email, ''), v_name, 'emerald', v_lang)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ───────────────────────── 2. Access helper functions ─────────────────────────
-- SECURITY DEFINER so RLS policies can consult membership without recursing.

create or replace function public.is_khatma_member(p_khatma_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.khatma_members m
    where m.khatma_id = p_khatma_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.can_view_khatma(p_khatma_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.khatmas k
    where k.id = p_khatma_id
      and (
        (k.type = 'group' and k.visibility = 'public')
        or exists (
          select 1 from public.khatma_members m
          where m.khatma_id = k.id and m.user_id = auth.uid()
        )
      )
  );
$$;

-- ───────────────────────── 3. Row Level Security ─────────────────────────

alter table public.profiles enable row level security;
alter table public.khatmas enable row level security;
alter table public.khatma_members enable row level security;
alter table public.khatma_parts enable row level security;
alter table public.khatma_activity enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.reading_progress enable row level security;
alter table public.bookmarks enable row level security;
alter table public.reading_log enable row level security;
alter table public.user_achievements enable row level security;
alter table public.quran_divisions enable row level security;

-- profiles: a user can only read and edit their own profile. Other users' names
-- are exposed through SECURITY DEFINER RPCs, never by direct table reads.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- khatmas: readable by members and by anyone for public group khatmas.
-- All writes go through SECURITY DEFINER RPCs, so no write policies exist.
drop policy if exists khatmas_select_visible on public.khatmas;
create policy khatmas_select_visible on public.khatmas
  for select to authenticated using (public.can_view_khatma(id));

-- khatma_members: own memberships, co-members of visible khatmas.
drop policy if exists khatma_members_select_visible on public.khatma_members;
create policy khatma_members_select_visible on public.khatma_members
  for select to authenticated using (user_id = auth.uid() or public.can_view_khatma(khatma_id));

-- khatma_parts: readable with the khatma; writes only via RPCs.
drop policy if exists khatma_parts_select_visible on public.khatma_parts;
create policy khatma_parts_select_visible on public.khatma_parts
  for select to authenticated using (public.can_view_khatma(khatma_id));

-- khatma_activity: readable with the khatma; writes only via RPCs.
drop policy if exists khatma_activity_select_visible on public.khatma_activity;
create policy khatma_activity_select_visible on public.khatma_activity
  for select to authenticated using (public.can_view_khatma(khatma_id));

-- announcements: readable with the khatma; writes only via RPCs.
drop policy if exists announcements_select_visible on public.announcements;
create policy announcements_select_visible on public.announcements
  for select to authenticated using (public.can_view_khatma(khatma_id));

-- notifications: strictly private; creation only via SECURITY DEFINER RPCs.
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- reading_progress: full CRUD on own row.
drop policy if exists reading_progress_select_own on public.reading_progress;
create policy reading_progress_select_own on public.reading_progress
  for select to authenticated using (user_id = auth.uid());

drop policy if exists reading_progress_insert_own on public.reading_progress;
create policy reading_progress_insert_own on public.reading_progress
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists reading_progress_update_own on public.reading_progress;
create policy reading_progress_update_own on public.reading_progress
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- bookmarks: full CRUD on own rows.
drop policy if exists bookmarks_select_own on public.bookmarks;
create policy bookmarks_select_own on public.bookmarks
  for select to authenticated using (user_id = auth.uid());

drop policy if exists bookmarks_insert_own on public.bookmarks;
create policy bookmarks_insert_own on public.bookmarks
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists bookmarks_update_own on public.bookmarks;
create policy bookmarks_update_own on public.bookmarks
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists bookmarks_delete_own on public.bookmarks;
create policy bookmarks_delete_own on public.bookmarks
  for delete to authenticated using (user_id = auth.uid());

-- reading_log: read own history; rows are written by complete_part().
drop policy if exists reading_log_select_own on public.reading_log;
create policy reading_log_select_own on public.reading_log
  for select to authenticated using (user_id = auth.uid());

-- user_achievements: read own; unlocked by get_user_stats().
drop policy if exists user_achievements_select_own on public.user_achievements;
create policy user_achievements_select_own on public.user_achievements
  for select to authenticated using (user_id = auth.uid());

-- quran_divisions: internal reference data (no client policies on purpose).

-- ───────────────────────── 4. Privileges ─────────────────────────
-- RLS decides which rows are accessible; these grants only make the API
-- surface reachable for signed-in users. Anonymous visitors get no table access.

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

-- ───────────────────────── 5. Realtime ─────────────────────────
-- Realtime postgres_changes needs REPLICA IDENTITY FULL for filtered
-- update/delete events, and the tables must belong to the supabase_realtime
-- publication (present on hosted Supabase projects only).

alter table public.khatmas replica identity full;
alter table public.khatma_parts replica identity full;
alter table public.khatma_members replica identity full;
alter table public.khatma_activity replica identity full;
alter table public.announcements replica identity full;
alter table public.notifications replica identity full;

do $realtime$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['khatmas', 'khatma_parts', 'khatma_members', 'khatma_activity', 'announcements', 'notifications']
    loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception
        when duplicate_object then null;
        when others then null;
      end;
    end loop;
  end if;
end
$realtime$;
