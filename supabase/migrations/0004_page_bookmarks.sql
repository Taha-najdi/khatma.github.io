-- Bookmark kinds: verse bookmarks, Surah favourites and Mushaf page bookmarks.
-- Existing rows keep their meaning: null ayah_number → surah favourite, otherwise verse.

alter table public.bookmarks add column if not exists kind text not null default 'verse';

update public.bookmarks set kind = 'surah' where ayah_number is null and kind = 'verse';

alter table public.bookmarks drop constraint if exists bookmarks_kind_check;
alter table public.bookmarks
  add constraint bookmarks_kind_check check (kind in ('verse', 'surah', 'page'));

-- Page bookmarks store the first ayah's Surah for reference, but are unique per page.
drop index if exists public.idx_bookmarks_unique_ayah;
drop index if exists public.idx_bookmarks_unique_surah;

create unique index if not exists idx_bookmarks_unique_ayah
  on public.bookmarks (user_id, surah_number, ayah_number) where kind = 'verse';
create unique index if not exists idx_bookmarks_unique_surah
  on public.bookmarks (user_id, surah_number) where kind = 'surah';
create unique index if not exists idx_bookmarks_unique_page
  on public.bookmarks (user_id, page_number) where kind = 'page';
