-- ═══════════════════════════════════════════════════════════════════════════
-- KHATMA (ختمة) — Supabase / PostgreSQL
-- Migration 0002: canonical Quran divisions, domain RPCs, stats, achievements,
--                  daily reminder. All business rules live here (SECURITY
--                  DEFINER) so the client never needs direct write access to
--                  shared tables.
--
-- Error convention: every failure raises an exception whose message is the
-- stable machine code understood by src/lib/errors.ts (e.g. 'part_taken').
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────── 0. Canonical divisions ─────────────────────────
-- Generated from the verified bundled dataset (src/data/quran.json):
-- 30 Juz, 60 Hizb and 114 Surahs with Madani Mushaf page boundaries.

-- __QURAN_DIVISIONS_SEED_BEGIN__
-- Canonical Mushaf divisions — generated from src/data/quran.json by scripts/build-supabase-seed.mjs.
-- Do not edit by hand; run `npm run seed:supabase` to regenerate.
insert into public.quran_divisions (kind, idx, juz_number, surah_number, start_page, end_page) values
  ('juz', 1, 1, null, 1, 21),
  ('juz', 2, 2, null, 22, 41),
  ('juz', 3, 3, null, 42, 61),
  ('juz', 4, 4, null, 62, 81),
  ('juz', 5, 5, null, 82, 101),
  ('juz', 6, 6, null, 102, 120),
  ('juz', 7, 7, null, 121, 141),
  ('juz', 8, 8, null, 142, 161),
  ('juz', 9, 9, null, 162, 181),
  ('juz', 10, 10, null, 182, 200),
  ('juz', 11, 11, null, 201, 221),
  ('juz', 12, 12, null, 222, 241),
  ('juz', 13, 13, null, 242, 261),
  ('juz', 14, 14, null, 262, 281),
  ('juz', 15, 15, null, 282, 301),
  ('juz', 16, 16, null, 302, 321),
  ('juz', 17, 17, null, 322, 341),
  ('juz', 18, 18, null, 342, 361),
  ('juz', 19, 19, null, 362, 381),
  ('juz', 20, 20, null, 382, 401),
  ('juz', 21, 21, null, 402, 421),
  ('juz', 22, 22, null, 422, 441),
  ('juz', 23, 23, null, 442, 461),
  ('juz', 24, 24, null, 462, 481),
  ('juz', 25, 25, null, 482, 501),
  ('juz', 26, 26, null, 502, 521),
  ('juz', 27, 27, null, 522, 541),
  ('juz', 28, 28, null, 542, 561),
  ('juz', 29, 29, null, 562, 581),
  ('juz', 30, 30, null, 582, 604),
  ('hizb', 1, null, null, 1, 10),
  ('hizb', 2, null, null, 11, 21),
  ('hizb', 3, null, null, 22, 31),
  ('hizb', 4, null, null, 32, 41),
  ('hizb', 5, null, null, 42, 50),
  ('hizb', 6, null, null, 51, 61),
  ('hizb', 7, null, null, 62, 71),
  ('hizb', 8, null, null, 72, 81),
  ('hizb', 9, null, null, 82, 91),
  ('hizb', 10, null, null, 92, 101),
  ('hizb', 11, null, null, 102, 111),
  ('hizb', 12, null, null, 112, 120),
  ('hizb', 13, null, null, 121, 131),
  ('hizb', 14, null, null, 132, 141),
  ('hizb', 15, null, null, 142, 150),
  ('hizb', 16, null, null, 151, 161),
  ('hizb', 17, null, null, 162, 172),
  ('hizb', 18, null, null, 173, 181),
  ('hizb', 19, null, null, 182, 191),
  ('hizb', 20, null, null, 192, 200),
  ('hizb', 21, null, null, 201, 211),
  ('hizb', 22, null, null, 212, 221),
  ('hizb', 23, null, null, 222, 230),
  ('hizb', 24, null, null, 231, 241),
  ('hizb', 25, null, null, 242, 251),
  ('hizb', 26, null, null, 252, 261),
  ('hizb', 27, null, null, 262, 271),
  ('hizb', 28, null, null, 272, 281),
  ('hizb', 29, null, null, 282, 291),
  ('hizb', 30, null, null, 292, 301),
  ('hizb', 31, null, null, 302, 311),
  ('hizb', 32, null, null, 312, 321),
  ('hizb', 33, null, null, 322, 331),
  ('hizb', 34, null, null, 332, 341),
  ('hizb', 35, null, null, 342, 351),
  ('hizb', 36, null, null, 352, 361),
  ('hizb', 37, null, null, 362, 370),
  ('hizb', 38, null, null, 371, 381),
  ('hizb', 39, null, null, 382, 391),
  ('hizb', 40, null, null, 392, 401),
  ('hizb', 41, null, null, 402, 412),
  ('hizb', 42, null, null, 413, 421),
  ('hizb', 43, null, null, 422, 430),
  ('hizb', 44, null, null, 431, 441),
  ('hizb', 45, null, null, 442, 450),
  ('hizb', 46, null, null, 451, 461),
  ('hizb', 47, null, null, 462, 471),
  ('hizb', 48, null, null, 472, 481),
  ('hizb', 49, null, null, 482, 490),
  ('hizb', 50, null, null, 491, 501),
  ('hizb', 51, null, null, 502, 512),
  ('hizb', 52, null, null, 513, 521),
  ('hizb', 53, null, null, 522, 530),
  ('hizb', 54, null, null, 531, 541),
  ('hizb', 55, null, null, 542, 552),
  ('hizb', 56, null, null, 553, 561),
  ('hizb', 57, null, null, 562, 571),
  ('hizb', 58, null, null, 572, 581),
  ('hizb', 59, null, null, 582, 590),
  ('hizb', 60, null, null, 591, 604),
  ('surah', 1, 1, 1, 1, 1),
  ('surah', 2, 1, 2, 2, 49),
  ('surah', 3, 3, 3, 50, 76),
  ('surah', 4, 4, 4, 77, 106),
  ('surah', 5, 6, 5, 106, 127),
  ('surah', 6, 7, 6, 128, 150),
  ('surah', 7, 8, 7, 151, 176),
  ('surah', 8, 9, 8, 177, 186),
  ('surah', 9, 10, 9, 187, 207),
  ('surah', 10, 11, 10, 208, 221),
  ('surah', 11, 11, 11, 221, 235),
  ('surah', 12, 12, 12, 235, 248),
  ('surah', 13, 13, 13, 249, 255),
  ('surah', 14, 13, 14, 255, 261),
  ('surah', 15, 14, 15, 262, 267),
  ('surah', 16, 14, 16, 267, 281),
  ('surah', 17, 15, 17, 282, 293),
  ('surah', 18, 15, 18, 293, 304),
  ('surah', 19, 16, 19, 305, 312),
  ('surah', 20, 16, 20, 312, 321),
  ('surah', 21, 17, 21, 322, 331),
  ('surah', 22, 17, 22, 332, 341),
  ('surah', 23, 18, 23, 342, 349),
  ('surah', 24, 18, 24, 350, 359),
  ('surah', 25, 18, 25, 359, 366),
  ('surah', 26, 19, 26, 367, 376),
  ('surah', 27, 19, 27, 377, 385),
  ('surah', 28, 20, 28, 385, 396),
  ('surah', 29, 20, 29, 396, 404),
  ('surah', 30, 21, 30, 404, 410),
  ('surah', 31, 21, 31, 411, 414),
  ('surah', 32, 21, 32, 415, 417),
  ('surah', 33, 21, 33, 418, 427),
  ('surah', 34, 22, 34, 428, 434),
  ('surah', 35, 22, 35, 434, 440),
  ('surah', 36, 22, 36, 440, 445),
  ('surah', 37, 23, 37, 446, 452),
  ('surah', 38, 23, 38, 453, 458),
  ('surah', 39, 23, 39, 458, 467),
  ('surah', 40, 24, 40, 467, 476),
  ('surah', 41, 24, 41, 477, 482),
  ('surah', 42, 25, 42, 483, 489),
  ('surah', 43, 25, 43, 489, 495),
  ('surah', 44, 25, 44, 496, 498),
  ('surah', 45, 25, 45, 499, 502),
  ('surah', 46, 26, 46, 502, 506),
  ('surah', 47, 26, 47, 507, 510),
  ('surah', 48, 26, 48, 511, 515),
  ('surah', 49, 26, 49, 515, 517),
  ('surah', 50, 26, 50, 518, 520),
  ('surah', 51, 26, 51, 520, 523),
  ('surah', 52, 27, 52, 523, 525),
  ('surah', 53, 27, 53, 526, 528),
  ('surah', 54, 27, 54, 528, 531),
  ('surah', 55, 27, 55, 531, 534),
  ('surah', 56, 27, 56, 534, 537),
  ('surah', 57, 27, 57, 537, 541),
  ('surah', 58, 28, 58, 542, 545),
  ('surah', 59, 28, 59, 545, 548),
  ('surah', 60, 28, 60, 549, 551),
  ('surah', 61, 28, 61, 551, 552),
  ('surah', 62, 28, 62, 553, 554),
  ('surah', 63, 28, 63, 554, 555),
  ('surah', 64, 28, 64, 556, 557),
  ('surah', 65, 28, 65, 558, 559),
  ('surah', 66, 28, 66, 560, 561),
  ('surah', 67, 29, 67, 562, 564),
  ('surah', 68, 29, 68, 564, 566),
  ('surah', 69, 29, 69, 566, 568),
  ('surah', 70, 29, 70, 568, 570),
  ('surah', 71, 29, 71, 570, 571),
  ('surah', 72, 29, 72, 572, 573),
  ('surah', 73, 29, 73, 574, 575),
  ('surah', 74, 29, 74, 575, 577),
  ('surah', 75, 29, 75, 577, 578),
  ('surah', 76, 29, 76, 578, 580),
  ('surah', 77, 29, 77, 580, 581),
  ('surah', 78, 30, 78, 582, 583),
  ('surah', 79, 30, 79, 583, 584),
  ('surah', 80, 30, 80, 585, 585),
  ('surah', 81, 30, 81, 586, 586),
  ('surah', 82, 30, 82, 587, 587),
  ('surah', 83, 30, 83, 587, 589),
  ('surah', 84, 30, 84, 589, 589),
  ('surah', 85, 30, 85, 590, 590),
  ('surah', 86, 30, 86, 591, 591),
  ('surah', 87, 30, 87, 591, 592),
  ('surah', 88, 30, 88, 592, 592),
  ('surah', 89, 30, 89, 593, 594),
  ('surah', 90, 30, 90, 594, 594),
  ('surah', 91, 30, 91, 595, 595),
  ('surah', 92, 30, 92, 595, 596),
  ('surah', 93, 30, 93, 596, 596),
  ('surah', 94, 30, 94, 596, 596),
  ('surah', 95, 30, 95, 597, 597),
  ('surah', 96, 30, 96, 597, 597),
  ('surah', 97, 30, 97, 598, 598),
  ('surah', 98, 30, 98, 598, 599),
  ('surah', 99, 30, 99, 599, 599),
  ('surah', 100, 30, 100, 599, 600),
  ('surah', 101, 30, 101, 600, 600),
  ('surah', 102, 30, 102, 600, 600),
  ('surah', 103, 30, 103, 601, 601),
  ('surah', 104, 30, 104, 601, 601),
  ('surah', 105, 30, 105, 601, 601),
  ('surah', 106, 30, 106, 602, 602),
  ('surah', 107, 30, 107, 602, 602),
  ('surah', 108, 30, 108, 602, 602),
  ('surah', 109, 30, 109, 603, 603),
  ('surah', 110, 30, 110, 603, 603),
  ('surah', 111, 30, 111, 603, 603),
  ('surah', 112, 30, 112, 604, 604),
  ('surah', 113, 30, 113, 604, 604),
  ('surah', 114, 30, 114, 604, 604)
on conflict (kind, idx) do update set
  juz_number = excluded.juz_number,
  surah_number = excluded.surah_number,
  start_page = excluded.start_page,
  end_page = excluded.end_page;
-- __QURAN_DIVISIONS_SEED_END__

-- ───────────────────────── 1. Internal helpers ─────────────────────────

create or replace function public._part_desc(p public.khatma_parts)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'partIndex', p.part_index,
    'kind', p.kind,
    'juzNumber', p.juz_number,
    'hizbNumber', p.hizb_number,
    'surahNumber', p.surah_number,
    'dayNumber', p.day_number,
    'startPage', p.start_page,
    'endPage', p.end_page
  );
$$;

create or replace function public._require_owner(p_khatma_id uuid, p_uid uuid)
returns public.khatmas
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_k public.khatmas;
  v_member boolean;
begin
  select * into v_k from public.khatmas where id = p_khatma_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_member := exists (
    select 1 from public.khatma_members where khatma_id = p_khatma_id and user_id = p_uid
  );
  if not v_member then
    if v_k.type = 'group' and v_k.visibility = 'public' then
      raise exception 'forbidden';
    end if;
    raise exception 'not_found';
  end if;
  if v_k.owner_id <> p_uid then
    raise exception 'forbidden';
  end if;
  return v_k;
end;
$$;

-- Returns the khatma when the caller may interact as a member, otherwise
-- raises the same codes as the local backend.
create or replace function public._require_member(p_khatma_id uuid, p_uid uuid)
returns public.khatmas
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_k public.khatmas;
  v_member boolean;
begin
  select * into v_k from public.khatmas where id = p_khatma_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_member := exists (
    select 1 from public.khatma_members where khatma_id = p_khatma_id and user_id = p_uid
  );
  if not v_member then
    if v_k.type = 'group' and v_k.visibility = 'public' then
      raise exception 'not_member';
    end if;
    raise exception 'not_found';
  end if;
  return v_k;
end;
$$;

create or replace function public._add_activity(
  p_khatma_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_type text,
  p_data jsonb
) returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.khatma_activity (khatma_id, actor_id, actor_name, type, data, created_at)
  values (p_khatma_id, p_actor_id, p_actor_name, p_type, coalesce(p_data, '{}'::jsonb), now());
$$;

create or replace function public._notify(
  p_user_id uuid,
  p_type text,
  p_data jsonb,
  p_link text
) returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.notifications (user_id, type, data, link, created_at)
  select p_user_id, p_type, coalesce(p_data, '{}'::jsonb), p_link, now()
  where p_user_id is not null;
$$;

create or replace function public._gen_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  i integer;
begin
  for attempt in 1..40 loop
    v_code := '';
    v_bytes := decode(md5(random()::text || clock_timestamp()::text || coalesce(auth.uid()::text, '')), 'hex');
    for i in 0..7 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    if not exists (select 1 from public.khatmas where invite_code = v_code) then
      return v_code;
    end if;
  end loop;
  raise exception 'unknown';
end;
$$;

-- ───────────────────────── 2. Khatma lifecycle ─────────────────────────

create or replace function public.create_khatma(
  p_title text,
  p_description text,
  p_type text,
  p_visibility text,
  p_duration_days integer,
  p_start_date date,
  p_division_mode text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_title text;
  v_description text;
  v_visibility text;
  v_id uuid;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  v_title := btrim(coalesce(p_title, ''));
  if char_length(v_title) < 1 or char_length(v_title) > 80 then
    raise exception 'invalid_title';
  end if;

  v_description := btrim(coalesce(p_description, ''));
  if char_length(v_description) > 500 then
    raise exception 'invalid_description';
  end if;

  if p_type is null or p_type not in ('personal', 'group') then
    raise exception 'invalid_type';
  end if;

  v_visibility := coalesce(p_visibility, 'private');
  if p_type = 'personal' then
    v_visibility := 'private';
  end if;
  if v_visibility not in ('private', 'public') then
    raise exception 'invalid_visibility';
  end if;

  if p_duration_days is null or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'invalid_duration';
  end if;

  if p_start_date is null or p_start_date < current_date - 366 or p_start_date > current_date + 366 then
    raise exception 'invalid_start_date';
  end if;

  if p_division_mode is null or p_division_mode not in ('daily', 'juz', 'hizb', 'surah') then
    raise exception 'invalid_division';
  end if;
  if p_type = 'group' and p_division_mode = 'daily' then
    raise exception 'invalid_division';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  insert into public.khatmas
    (owner_id, title, description, type, visibility, duration_days, start_date, division_mode, invite_code, created_at)
  values
    (v_uid, v_title, v_description, p_type, v_visibility, p_duration_days, p_start_date, p_division_mode,
     public._gen_invite_code(), v_now)
  returning id into v_id;

  insert into public.khatma_members (khatma_id, user_id, role, joined_at)
  values (v_id, v_uid, 'owner', v_now);

  if p_division_mode = 'daily' then
    insert into public.khatma_parts
      (khatma_id, part_index, kind, day_number, start_page, end_page)
    select
      v_id, i, 'daily', i,
      ((i - 1) * 604) / p_duration_days + 1,
      (i * 604) / p_duration_days
    from generate_series(1, p_duration_days) as i;
  elsif p_division_mode = 'juz' then
    insert into public.khatma_parts
      (khatma_id, part_index, kind, juz_number, start_page, end_page)
    select v_id, d.idx, 'juz', d.idx, d.start_page, d.end_page
    from public.quran_divisions d
    where d.kind = 'juz'
    order by d.idx;
  elsif p_division_mode = 'hizb' then
    insert into public.khatma_parts
      (khatma_id, part_index, kind, hizb_number, start_page, end_page)
    select v_id, d.idx, 'hizb', d.idx, d.start_page, d.end_page
    from public.quran_divisions d
    where d.kind = 'hizb'
    order by d.idx;
  else
    insert into public.khatma_parts
      (khatma_id, part_index, kind, juz_number, surah_number, start_page, end_page)
    select v_id, d.idx, 'surah', d.juz_number, d.surah_number, d.start_page, d.end_page
    from public.quran_divisions d
    where d.kind = 'surah'
    order by d.idx;
  end if;

  if not exists (select 1 from public.khatma_parts where khatma_id = v_id) then
    -- Missing quran_divisions seed data; abort instead of creating an empty khatma.
    raise exception 'unknown';
  end if;

  perform public._add_activity(
    v_id, v_uid, v_name, 'khatma_created',
    jsonb_build_object('type', p_type, 'divisionMode', p_division_mode, 'durationDays', p_duration_days)
  );

  return v_id;
end;
$$;

create or replace function public.update_khatma(
  p_khatma_id uuid,
  p_title text,
  p_description text,
  p_visibility text,
  p_start_date date
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_k public.khatmas;
  v_name text;
  v_title text;
  v_description text;
  v_visibility text;
  v_start date;
  v_changed boolean := false;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_k := public._require_owner(p_khatma_id, v_uid);

  if p_title is not null then
    v_title := btrim(p_title);
    if char_length(v_title) < 1 or char_length(v_title) > 80 then
      raise exception 'invalid_title';
    end if;
  end if;

  if p_description is not null then
    v_description := btrim(p_description);
    if char_length(v_description) > 500 then
      raise exception 'invalid_description';
    end if;
  end if;

  if p_visibility is not null and v_k.type = 'group' then
    if p_visibility not in ('private', 'public') then
      raise exception 'invalid_visibility';
    end if;
    v_visibility := p_visibility;
  end if;

  if p_start_date is not null then
    v_start := p_start_date;
  end if;

  if v_title is null and v_description is null and v_visibility is null and v_start is null then
    raise exception 'invalid_input';
  end if;

  update public.khatmas
  set title = coalesce(v_title, title),
      description = coalesce(v_description, description),
      visibility = coalesce(v_visibility, visibility),
      start_date = coalesce(v_start, start_date)
  where id = p_khatma_id;

  select name into v_name from public.profiles where id = v_uid;
  perform public._add_activity(p_khatma_id, v_uid, v_name, 'khatma_updated', '{}'::jsonb);
end;
$$;

create or replace function public.delete_khatma(p_khatma_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_k := public._require_owner(p_khatma_id, v_uid);

  insert into public.notifications (user_id, type, data, link, created_at)
  select m.user_id, 'khatma_deleted', jsonb_build_object('khatmaTitle', v_k.title), null, now()
  from public.khatma_members m
  where m.khatma_id = p_khatma_id and m.user_id <> v_uid;

  delete from public.khatmas where id = p_khatma_id;
end;
$$;

-- ───────────────────────── 3. Invites & membership ─────────────────────────

create or replace function public.get_invite_preview(p_code text) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_k public.khatmas;
  v_owner text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_code := regexp_replace(upper(btrim(coalesce(p_code, ''))), '\s+', '', 'g');
  select * into v_k from public.khatmas where invite_code = v_code and type = 'group';
  if not found then
    return null;
  end if;
  select name into v_owner from public.profiles where id = v_k.owner_id;

  return jsonb_build_object(
    'khatmaId', v_k.id,
    'title', v_k.title,
    'description', v_k.description,
    'type', v_k.type,
    'visibility', v_k.visibility,
    'ownerName', coalesce(v_owner, ''),
    'memberCount', (select count(*)::int from public.khatma_members m where m.khatma_id = v_k.id),
    'durationDays', v_k.duration_days,
    'startDate', to_char(v_k.start_date, 'YYYY-MM-DD'),
    'partsTotal', (select count(*)::int from public.khatma_parts p where p.khatma_id = v_k.id),
    'partsCompleted', (select count(*)::int from public.khatma_parts p where p.khatma_id = v_k.id and p.completed_at is not null),
    'isMember', exists (select 1 from public.khatma_members m where m.khatma_id = v_k.id and m.user_id = v_uid)
  );
end;
$$;

create or replace function public.join_khatma_by_code(p_code text) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_code text;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_code := regexp_replace(upper(btrim(coalesce(p_code, ''))), '\s+', '', 'g');
  if v_code !~ '^[A-Z0-9]{4,16}$' then
    raise exception 'invalid_code';
  end if;
  select * into v_k from public.khatmas where invite_code = v_code;
  if not found then
    raise exception 'invalid_code';
  end if;

  if exists (select 1 from public.khatma_members where khatma_id = v_k.id and user_id = v_uid) then
    return v_k.id;
  end if;
  if v_k.type <> 'group' then
    raise exception 'not_joinable';
  end if;
  if v_k.completed_at is not null then
    raise exception 'khatma_closed';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  insert into public.khatma_members (khatma_id, user_id, role, joined_at)
  values (v_k.id, v_uid, 'member', now())
  on conflict (khatma_id, user_id) do nothing;

  if found then
    perform public._add_activity(
      v_k.id, v_uid, v_name, 'member_joined',
      jsonb_build_object('memberName', v_name, 'via', 'code')
    );
    if v_k.owner_id <> v_uid then
      perform public._notify(
        v_k.owner_id, 'member_joined',
        jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'actorName', v_name),
        '/khatmas/' || v_k.id
      );
    end if;
  end if;

  return v_k.id;
end;
$$;

create or replace function public.join_public_khatma(p_khatma_id uuid) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_k from public.khatmas where id = p_khatma_id;
  if not found then
    raise exception 'not_found';
  end if;

  if exists (select 1 from public.khatma_members where khatma_id = v_k.id and user_id = v_uid) then
    return v_k.id;
  end if;

  if v_k.type <> 'group' or v_k.visibility <> 'public' then
    raise exception 'not_found';
  end if;
  if v_k.completed_at is not null then
    raise exception 'khatma_closed';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  insert into public.khatma_members (khatma_id, user_id, role, joined_at)
  values (v_k.id, v_uid, 'member', now())
  on conflict (khatma_id, user_id) do nothing;

  if found then
    perform public._add_activity(
      v_k.id, v_uid, v_name, 'member_joined',
      jsonb_build_object('memberName', v_name, 'via', 'public')
    );
    perform public._notify(
      v_k.owner_id, 'member_joined',
      jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'actorName', v_name),
      '/khatmas/' || v_k.id
    );
  end if;

  return v_k.id;
end;
$$;

create or replace function public.leave_khatma(p_khatma_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_k from public.khatmas where id = p_khatma_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.khatma_members where khatma_id = p_khatma_id and user_id = v_uid) then
    if v_k.type = 'group' and v_k.visibility = 'public' then
      raise exception 'not_member';
    end if;
    raise exception 'not_found';
  end if;
  if v_k.type <> 'group' then
    raise exception 'cannot_leave';
  end if;
  if v_k.owner_id = v_uid then
    raise exception 'owner_cannot_leave';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  update public.khatma_parts
  set assigned_to = null
  where khatma_id = p_khatma_id and assigned_to = v_uid and completed_at is null;

  delete from public.khatma_members where khatma_id = p_khatma_id and user_id = v_uid;

  perform public._add_activity(p_khatma_id, v_uid, v_name, 'member_left', jsonb_build_object('memberName', v_name));
  perform public._notify(
    v_k.owner_id, 'member_left',
    jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'actorName', v_name),
    '/khatmas/' || v_k.id
  );
end;
$$;

create or replace function public.remove_member(p_khatma_id uuid, p_user_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_target text;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_k := public._require_owner(p_khatma_id, v_uid);
  if p_user_id = v_k.owner_id then
    raise exception 'cannot_remove_owner';
  end if;
  if p_user_id is null or not exists (
    select 1 from public.khatma_members where khatma_id = p_khatma_id and user_id = p_user_id
  ) then
    raise exception 'not_found';
  end if;

  select name into v_actor from public.profiles where id = v_uid;
  select name into v_target from public.profiles where id = p_user_id;

  update public.khatma_parts
  set assigned_to = null
  where khatma_id = p_khatma_id and assigned_to = p_user_id and completed_at is null;

  delete from public.khatma_members where khatma_id = p_khatma_id and user_id = p_user_id;

  perform public._add_activity(
    p_khatma_id, v_uid, v_actor, 'member_removed',
    jsonb_build_object('memberName', coalesce(v_target, ''), 'memberId', p_user_id)
  );
  perform public._notify(
    p_user_id, 'removed_from_khatma',
    jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'actorName', coalesce(v_actor, '')),
    null
  );
end;
$$;

create or replace function public.transfer_ownership(p_khatma_id uuid, p_user_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_actor text;
  v_target text;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_k := public._require_owner(p_khatma_id, v_uid);
  if v_k.type <> 'group' then
    raise exception 'not_group';
  end if;
  if p_user_id is null or p_user_id = v_k.owner_id then
    raise exception 'invalid_input';
  end if;
  if not exists (select 1 from public.khatma_members where khatma_id = p_khatma_id and user_id = p_user_id) then
    raise exception 'not_member';
  end if;

  select name into v_actor from public.profiles where id = v_uid;
  select name into v_target from public.profiles where id = p_user_id;

  update public.khatmas set owner_id = p_user_id where id = p_khatma_id;
  update public.khatma_members set role = 'member' where khatma_id = p_khatma_id and user_id = v_uid;
  update public.khatma_members set role = 'owner' where khatma_id = p_khatma_id and user_id = p_user_id;

  perform public._add_activity(
    p_khatma_id, v_uid, v_actor, 'ownership_transferred',
    jsonb_build_object('newOwnerName', coalesce(v_target, ''), 'newOwnerId', p_user_id)
  );
  perform public._notify(
    p_user_id, 'ownership_transferred',
    jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'actorName', coalesce(v_actor, '')),
    '/khatmas/' || v_k.id
  );
end;
$$;

-- ───────────────────────── 4. Parts ─────────────────────────

create or replace function public.claim_part(p_part_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_part public.khatma_parts;
  v_k public.khatmas;
  v_rows integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_part from public.khatma_parts where id = p_part_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_k := public._require_member(v_part.khatma_id, v_uid);
  if v_k.type <> 'group' then
    raise exception 'not_group';
  end if;
  if v_part.completed_at is not null then
    return;
  end if;
  if v_part.assigned_to is not null and v_part.assigned_to <> v_uid then
    raise exception 'part_taken';
  end if;
  if v_part.assigned_to = v_uid then
    return;
  end if;
  if v_k.completed_at is not null then
    raise exception 'khatma_closed';
  end if;

  update public.khatma_parts
  set assigned_to = v_uid
  where id = p_part_id and assigned_to is null and completed_at is null;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'part_taken';
  end if;

  select name into v_name from public.profiles where id = v_uid;
  perform public._add_activity(
    v_k.id, v_uid, v_name, 'part_claimed',
    jsonb_build_object('part', public._part_desc(v_part))
  );
end;
$$;

create or replace function public.release_part(p_part_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_part public.khatma_parts;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_part from public.khatma_parts where id = p_part_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_k := public._require_member(v_part.khatma_id, v_uid);
  if v_k.type <> 'group' then
    raise exception 'not_group';
  end if;
  if v_part.completed_at is not null then
    raise exception 'part_completed';
  end if;
  if v_part.assigned_to is null then
    return;
  end if;
  if v_part.assigned_to <> v_uid then
    raise exception 'forbidden';
  end if;

  update public.khatma_parts set assigned_to = null where id = p_part_id;

  select name into v_name from public.profiles where id = v_uid;
  perform public._add_activity(
    v_k.id, v_uid, v_name, 'part_released',
    jsonb_build_object('part', public._part_desc(v_part))
  );
end;
$$;

create or replace function public.assign_part(p_part_id uuid, p_user_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_target_name text;
  v_part public.khatma_parts;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_part from public.khatma_parts where id = p_part_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_k := public._require_owner(v_part.khatma_id, v_uid);
  if v_k.type <> 'group' then
    raise exception 'not_group';
  end if;
  if v_part.completed_at is not null then
    raise exception 'part_completed';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  if p_user_id is null then
    if v_part.assigned_to is null then
      return;
    end if;
    update public.khatma_parts set assigned_to = null where id = p_part_id;
    perform public._add_activity(
      v_k.id, v_uid, v_name, 'part_unassigned',
      jsonb_build_object('part', public._part_desc(v_part))
    );
    return;
  end if;

  if not exists (select 1 from public.khatma_members where khatma_id = v_k.id and user_id = p_user_id) then
    raise exception 'not_member';
  end if;
  if v_part.assigned_to = p_user_id then
    return;
  end if;

  select name into v_target_name from public.profiles where id = p_user_id;

  update public.khatma_parts set assigned_to = p_user_id where id = p_part_id;

  perform public._add_activity(
    v_k.id, v_uid, v_name, 'part_assigned',
    jsonb_build_object('part', public._part_desc(v_part), 'assigneeName', coalesce(v_target_name, ''), 'assigneeId', p_user_id)
  );
  if p_user_id <> v_uid then
    perform public._notify(
      p_user_id, 'part_assigned',
      jsonb_build_object(
        'khatmaId', v_k.id, 'khatmaTitle', v_k.title,
        'part', public._part_desc(v_part), 'actorName', coalesce(v_name, '')
      ),
      '/khatmas/' || v_k.id
    );
  end if;
end;
$$;

create or replace function public.complete_part(p_part_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_part public.khatma_parts;
  v_k public.khatmas;
  v_now timestamptz := now();
  v_assignee uuid;
  v_desc jsonb;
  v_left integer;
  v_uid_member uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_part from public.khatma_parts where id = p_part_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_k := public._require_member(v_part.khatma_id, v_uid);
  if v_part.completed_at is not null then
    return;
  end if;
  if v_k.type = 'group' and v_part.assigned_to is not null and v_part.assigned_to <> v_uid and v_k.owner_id <> v_uid then
    raise exception 'forbidden';
  end if;

  select name into v_name from public.profiles where id = v_uid;
  v_assignee := coalesce(v_part.assigned_to, v_uid);
  v_desc := public._part_desc(v_part);

  update public.khatma_parts
  set assigned_to = v_assignee, completed_at = v_now, completed_by = v_uid
  where id = p_part_id;

  insert into public.reading_log
    (user_id, khatma_id, khatma_title, part_id, part_json, pages, kind, occurred_on, created_at)
  values
    (v_uid, v_k.id, v_k.title, p_part_id, v_desc, v_part.end_page - v_part.start_page + 1,
     'part_completed', current_date, v_now);

  perform public._add_activity(v_k.id, v_uid, v_name, 'part_completed', jsonb_build_object('part', v_desc));

  -- Notify the owner and the assignee (if different from the actor), once each.
  for v_uid_member in
    select distinct u.uid from (values (v_k.owner_id), (v_assignee)) as u(uid)
    where u.uid is not null and u.uid <> v_uid
  loop
    perform public._notify(
      v_uid_member, 'part_completed',
      jsonb_build_object(
        'khatmaId', v_k.id, 'khatmaTitle', v_k.title, 'part', v_desc, 'actorName', coalesce(v_name, '')
      ),
      '/khatmas/' || v_k.id
    );
  end loop;

  select count(*) into v_left from public.khatma_parts where khatma_id = v_k.id and completed_at is null;
  if v_left = 0 then
    update public.khatmas set completed_at = v_now where id = v_k.id;
    perform public._add_activity(v_k.id, null, null, 'khatma_completed', '{}'::jsonb);
    for v_uid_member in
      select user_id from public.khatma_members where khatma_id = v_k.id and user_id <> v_uid
    loop
      perform public._notify(
        v_uid_member, 'khatma_completed',
        jsonb_build_object('khatmaId', v_k.id, 'khatmaTitle', v_k.title),
        '/khatmas/' || v_k.id
      );
    end loop;
  end if;
end;
$$;

create or replace function public.uncomplete_part(p_part_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_part public.khatma_parts;
  v_k public.khatmas;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_part from public.khatma_parts where id = p_part_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_k := public._require_member(v_part.khatma_id, v_uid);
  if v_part.completed_at is null then
    return;
  end if;
  if v_k.type = 'group' and v_k.owner_id <> v_uid and v_part.completed_by is distinct from v_uid
     and v_part.assigned_to is distinct from v_uid then
    raise exception 'forbidden';
  end if;

  update public.khatma_parts set completed_at = null, completed_by = null where id = p_part_id;
  delete from public.reading_log
  where user_id = v_uid and part_id = p_part_id and kind = 'part_completed';

  select name into v_name from public.profiles where id = v_uid;
  perform public._add_activity(
    v_k.id, v_uid, v_name, 'part_uncompleted',
    jsonb_build_object('part', public._part_desc(v_part))
  );

  if v_k.completed_at is not null then
    update public.khatmas set completed_at = null where id = v_k.id;
  end if;
end;
$$;

-- ───────────────────────── 5. Announcements ─────────────────────────

create or replace function public.post_announcement(p_khatma_id uuid, p_body text)
returns setof public.announcements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_body text;
  v_k public.khatmas;
  v_row public.announcements;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  v_k := public._require_owner(p_khatma_id, v_uid);
  v_body := btrim(coalesce(p_body, ''));
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then
    raise exception 'invalid_body';
  end if;

  select name into v_name from public.profiles where id = v_uid;

  insert into public.announcements (khatma_id, author_id, author_name, body, created_at)
  values (p_khatma_id, v_uid, v_name, v_body, now())
  returning * into v_row;

  perform public._add_activity(
    p_khatma_id, v_uid, v_name, 'announcement_posted',
    jsonb_build_object('preview', left(v_body, 90))
  );

  insert into public.notifications (user_id, type, data, link, created_at)
  select m.user_id, 'announcement',
         jsonb_build_object('khatmaId', p_khatma_id, 'khatmaTitle', v_k.title, 'actorName', coalesce(v_name, ''), 'body', left(v_body, 140)),
         '/khatmas/' || p_khatma_id, now()
  from public.khatma_members m
  where m.khatma_id = p_khatma_id and m.user_id <> v_uid;

  return next v_row;
end;
$$;

create or replace function public.delete_announcement(p_announcement_id uuid) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_ann public.announcements;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_ann from public.announcements where id = p_announcement_id;
  if not found then
    raise exception 'not_found';
  end if;
  perform public._require_owner(v_ann.khatma_id, v_uid);
  delete from public.announcements where id = p_announcement_id;
end;
$$;

-- ───────────────────────── 6. Read RPCs ─────────────────────────

create or replace function public.get_khatma_members(p_khatma_id uuid)
returns table (
  user_id uuid,
  name text,
  email text,
  avatar_color text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_k public.khatmas;
  v_is_member boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_k from public.khatmas where id = p_khatma_id;
  if not found then
    raise exception 'not_found';
  end if;
  v_is_member := exists (select 1 from public.khatma_members m where m.khatma_id = p_khatma_id and m.user_id = v_uid);
  if not v_is_member and not (v_k.type = 'group' and v_k.visibility = 'public') then
    raise exception 'not_found';
  end if;

  return query
    select m.user_id, p.name,
           case when v_is_member then p.email else null end,
           p.avatar_color, m.role, m.joined_at
    from public.khatma_members m
    join public.profiles p on p.id = m.user_id
    where m.khatma_id = p_khatma_id
    order by case when m.role = 'owner' then 0 else 1 end, m.joined_at asc;
end;
$$;

create or replace function public.explore_khatmas()
returns table (
  id uuid,
  title text,
  description text,
  "ownerName" text,
  "startDate" text,
  "durationDays" integer,
  "divisionMode" text,
  "memberCount" integer,
  "partsTotal" integer,
  "partsCompleted" integer,
  "partsClaimable" integer,
  "completedAt" timestamptz,
  "isMember" boolean,
  "createdAt" timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  return query
    select
      k.id,
      k.title,
      k.description,
      coalesce(pr.name, '') as "ownerName",
      to_char(k.start_date, 'YYYY-MM-DD') as "startDate",
      k.duration_days as "durationDays",
      k.division_mode as "divisionMode",
      (select count(*)::int from public.khatma_members m where m.khatma_id = k.id) as "memberCount",
      (select count(*)::int from public.khatma_parts p where p.khatma_id = k.id) as "partsTotal",
      (select count(*)::int from public.khatma_parts p where p.khatma_id = k.id and p.completed_at is not null) as "partsCompleted",
      (select count(*)::int from public.khatma_parts p where p.khatma_id = k.id and p.completed_at is null and p.assigned_to is null) as "partsClaimable",
      k.completed_at as "completedAt",
      exists (select 1 from public.khatma_members m where m.khatma_id = k.id and m.user_id = auth.uid()) as "isMember",
      k.created_at as "createdAt"
    from public.khatmas k
    join public.profiles pr on pr.id = k.owner_id
    where k.type = 'group' and k.visibility = 'public'
    order by (k.completed_at is not null) asc, k.created_at desc
    limit 60;
end;
$$;

-- ───────────────────────── 7. Stats & achievements ─────────────────────────

create or replace function public.get_user_stats() returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := current_date;
  v_total_khatmas integer := 0;
  v_active_khatmas integer := 0;
  v_completed_khatmas integer := 0;
  v_personal_khatmas integer := 0;
  v_group_khatmas integer := 0;
  v_parts_completed integer := 0;
  v_parts_assigned integer := 0;
  v_parts_remaining integer := 0;
  v_pages_read integer := 0;
  v_completed_today integer := 0;
  v_pages_today integer := 0;
  v_day_streak integer := 0;
  v_best_streak integer := 0;
  v_dates date[];
  v_cursor date;
  v_prev date;
  v_d date;
  v_run integer := 0;
  v_weekly jsonb;
  v_achievements jsonb;
  v_unread integer := 0;
  v_rec record;
  v_ok boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select
    count(*),
    count(*) filter (where k.completed_at is null),
    count(*) filter (where k.completed_at is not null),
    count(*) filter (where k.type = 'personal'),
    count(*) filter (where k.type = 'group')
  into v_total_khatmas, v_active_khatmas, v_completed_khatmas, v_personal_khatmas, v_group_khatmas
  from public.khatma_members m
  join public.khatmas k on k.id = m.khatma_id
  where m.user_id = v_uid;

  select count(*) into v_parts_completed from public.khatma_parts where completed_by = v_uid;
  select count(*) into v_parts_assigned from public.khatma_parts where assigned_to = v_uid and completed_at is null;

  select coalesce(sum((
    select count(*) from public.khatma_parts p where p.khatma_id = k.id and p.completed_at is null
  )), 0)
  into v_parts_remaining
  from public.khatmas k
  where k.completed_at is null
    and exists (select 1 from public.khatma_members m where m.khatma_id = k.id and m.user_id = v_uid);

  select coalesce(sum(pages), 0), count(*)
  into v_pages_read, v_completed_today
  from public.reading_log where user_id = v_uid;

  select count(*), coalesce(sum(pages), 0)
  into v_completed_today, v_pages_today
  from public.reading_log where user_id = v_uid and occurred_on = v_today;

  -- Streaks over distinct reading-log days.
  select coalesce(array_agg(d order by d), '{}'::date[])
  into v_dates
  from (select distinct occurred_on as d from public.reading_log where user_id = v_uid) s;

  if v_today = any(v_dates) then
    v_cursor := v_today;
  else
    v_cursor := v_today - 1;
  end if;
  while v_cursor = any(v_dates) loop
    v_day_streak := v_day_streak + 1;
    v_cursor := v_cursor - 1;
  end loop;

  v_prev := null;
  v_run := 0;
  v_best_streak := 0;
  foreach v_d in array v_dates loop
    if v_prev is not null and v_d = v_prev + 1 then
      v_run := v_run + 1;
    else
      v_run := 1;
    end if;
    if v_run > v_best_streak then
      v_best_streak := v_run;
    end if;
    v_prev := v_d;
  end loop;

  -- Last 7 days (oldest first), local date strings.
  select jsonb_agg(
    jsonb_build_object(
      'date', to_char(v_today - (6 - i), 'YYYY-MM-DD'),
      'pages', coalesce((
        select sum(rl.pages) from public.reading_log rl
        where rl.user_id = v_uid and rl.occurred_on = v_today - (6 - i)
      ), 0)
    ) order by i
  )
  into v_weekly
  from generate_series(0, 6) as i;

  -- Unlock achievements (idempotent), in canonical order.
  for v_rec in
    select * from (values
      (1, 'first_khatma'),
      (2, 'group_founder'),
      (3, 'first_part'),
      (4, 'parts_10'),
      (5, 'parts_25'),
      (6, 'parts_50'),
      (7, 'parts_100'),
      (8, 'pages_100'),
      (9, 'pages_604'),
      (10, 'pages_2000'),
      (11, 'first_complete'),
      (12, 'khatmas_3'),
      (13, 'streak_3'),
      (14, 'streak_7'),
      (15, 'streak_30')
    ) as a(ord, code)
    order by a.ord
  loop
    v_ok := case v_rec.code
      when 'first_khatma' then v_total_khatmas >= 1
      when 'group_founder' then v_group_khatmas >= 1
      when 'first_part' then v_parts_completed >= 1
      when 'parts_10' then v_parts_completed >= 10
      when 'parts_25' then v_parts_completed >= 25
      when 'parts_50' then v_parts_completed >= 50
      when 'parts_100' then v_parts_completed >= 100
      when 'pages_100' then v_pages_read >= 100
      when 'pages_604' then v_pages_read >= 604
      when 'pages_2000' then v_pages_read >= 2000
      when 'first_complete' then v_completed_khatmas >= 1
      when 'khatmas_3' then v_completed_khatmas >= 3
      when 'streak_3' then v_best_streak >= 3
      when 'streak_7' then v_best_streak >= 7
      when 'streak_30' then v_best_streak >= 30
      else false
    end;
    if v_ok then
      insert into public.user_achievements (user_id, code, unlocked_at)
      values (v_uid, v_rec.code, now())
      on conflict (user_id, code) do nothing;
    end if;
  end loop;

  select jsonb_agg(
    jsonb_build_object(
      'code', a.code,
      'unlockedAt', (select ua.unlocked_at from public.user_achievements ua where ua.user_id = v_uid and ua.code = a.code)
    ) order by a.ord
  )
  into v_achievements
  from (values
    (1, 'first_khatma'), (2, 'group_founder'), (3, 'first_part'), (4, 'parts_10'), (5, 'parts_25'),
    (6, 'parts_50'), (7, 'parts_100'), (8, 'pages_100'), (9, 'pages_604'), (10, 'pages_2000'),
    (11, 'first_complete'), (12, 'khatmas_3'), (13, 'streak_3'), (14, 'streak_7'), (15, 'streak_30')
  ) as a(ord, code);

  select count(*) into v_unread from public.notifications where user_id = v_uid and read_at is null;

  return jsonb_build_object(
    'totalKhatmas', v_total_khatmas,
    'activeKhatmas', v_active_khatmas,
    'completedKhatmas', v_completed_khatmas,
    'personalKhatmas', v_personal_khatmas,
    'groupKhatmas', v_group_khatmas,
    'groupsJoined', v_group_khatmas,
    'partsCompleted', v_parts_completed,
    'partsAssigned', v_parts_assigned,
    'partsRemaining', v_parts_remaining,
    'pagesRead', v_pages_read,
    'dayStreak', v_day_streak,
    'bestStreak', v_best_streak,
    'completedToday', v_completed_today,
    'pagesToday', v_pages_today,
    'weekly', coalesce(v_weekly, '[]'::jsonb),
    'achievements', coalesce(v_achievements, '[]'::jsonb),
    'unreadNotifications', v_unread
  );
end;
$$;

-- ───────────────────────── 8. Daily reminder ─────────────────────────

create or replace function public.ensure_daily_reminder() returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_p public.profiles;
  v_row public.notifications;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_p from public.profiles where id = v_uid;
  if not found or not v_p.reminder_enabled then
    return null;
  end if;
  if to_char(now(), 'HH24:MI') < v_p.reminder_time then
    return null;
  end if;
  if exists (
    select 1 from public.notifications n
    where n.user_id = v_uid and n.type = 'daily_reminder' and n.created_at >= date_trunc('day', now())
  ) then
    return null;
  end if;

  insert into public.notifications (user_id, type, data, link, created_at)
  values (v_uid, 'daily_reminder', jsonb_build_object('name', v_p.name), '/dashboard', now())
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'user_id', v_row.user_id,
    'type', v_row.type,
    'data', v_row.data,
    'link', v_row.link,
    'read_at', v_row.read_at,
    'created_at', v_row.created_at
  );
end;
$$;

-- ───────────────────────── 9. Privileges ─────────────────────────
-- RPCs are only for signed-in users. Internal helpers stay private.

revoke all on function public._part_desc(public.khatma_parts) from public;
revoke all on function public._require_owner(uuid, uuid) from public;
revoke all on function public._require_member(uuid, uuid) from public;
revoke all on function public._add_activity(uuid, uuid, text, text, jsonb) from public;
revoke all on function public._notify(uuid, text, jsonb, text) from public;
revoke all on function public._gen_invite_code() from public;

do $grants$
declare
  fn text;
  fns text[] := array[
    'public.create_khatma(text, text, text, text, integer, date, text)',
    'public.update_khatma(uuid, text, text, text, date)',
    'public.delete_khatma(uuid)',
    'public.get_invite_preview(text)',
    'public.join_khatma_by_code(text)',
    'public.join_public_khatma(uuid)',
    'public.leave_khatma(uuid)',
    'public.remove_member(uuid, uuid)',
    'public.transfer_ownership(uuid, uuid)',
    'public.claim_part(uuid)',
    'public.release_part(uuid)',
    'public.assign_part(uuid, uuid)',
    'public.complete_part(uuid)',
    'public.uncomplete_part(uuid)',
    'public.post_announcement(uuid, text)',
    'public.delete_announcement(uuid)',
    'public.get_khatma_members(uuid)',
    'public.explore_khatmas()',
    'public.get_user_stats()',
    'public.ensure_daily_reminder()'
  ];
begin
  foreach fn in array fns loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end
$grants$;

revoke all on function public.handle_new_user() from public;
revoke all on function public.touch_updated_at() from public;
revoke all on function public.is_khatma_member(uuid) from anon;
revoke all on function public.can_view_khatma(uuid) from anon;
