-- ═══════════════════════════════════════════════════════════════════════════
-- KHATMA (ختمة) — Supabase / PostgreSQL schema
-- Migration 0003: guest accounts (Supabase anonymous sign-in) + OAuth profile names
--
-- Apply after 0001_schema.sql and 0002_rpc.sql.
-- ═══════════════════════════════════════════════════════════════════════════

-- Guest profiles are created by Supabase Anonymous Sign-ins (or marked by the client).
alter table public.profiles
  add column if not exists is_guest boolean not null default false;

-- Re-create the sign-up trigger so it:
--   * flags guest/anonymous profiles from `raw_user_meta_data.is_guest`
--   * also reads `full_name` (sent by some OAuth providers such as Google)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_lang text;
  v_guest boolean;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user@khatma'), '@', 1)
  );
  v_name := left(coalesce(nullif(v_name, ''), 'User'), 60);
  v_lang := coalesce(new.raw_user_meta_data ->> 'language', 'ar');
  if v_lang not in ('ar', 'fr', 'en') then
    v_lang := 'ar';
  end if;
  v_guest := lower(coalesce(new.raw_user_meta_data ->> 'is_guest', 'false')) in ('true', 't', '1');
  insert into public.profiles (id, email, name, avatar_color, language, is_guest)
  values (new.id, coalesce(new.email, ''), v_name, 'emerald', v_lang, v_guest)
  on conflict (id) do nothing;
  return new;
end;
$$;
