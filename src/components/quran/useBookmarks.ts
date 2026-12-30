import { useCallback, useEffect, useState } from 'react';
import { backend } from '../../lib/backendIndex';
import type { Bookmark, BookmarkInput, BookmarkKind } from '../../lib/types';
import { useAuth } from '../../context/AuthContext';

export type { BookmarkInput };

/** Older API responses may not include `kind`; derive it from the ayah reference. */
export function bookmarkKind(b: Pick<Bookmark, 'ayahNumber'> & { kind?: BookmarkKind }): BookmarkKind {
  if (b.kind === 'page' || b.kind === 'surah' || b.kind === 'verse') return b.kind;
  return b.ayahNumber === null ? 'surah' : 'verse';
}

/** Loads the user's bookmarks and offers a toggle helper for ayahs, Surahs and Mushaf pages. */
export function useBookmarks() {
  const { user } = useAuth();
  const [items, setItems] = useState<Bookmark[] | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await backend.reading.listBookmarks();
      setItems(list);
    } catch {
      setItems((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    backend.reading
      .listBookmarks()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const find = useCallback(
    (surahNumber: number, ayahNumber: number | null) => {
      const kind: BookmarkKind = ayahNumber === null ? 'surah' : 'verse';
      return (items || []).find((b) => bookmarkKind(b) === kind && b.surahNumber === surahNumber && b.ayahNumber === ayahNumber);
    },
    [items]
  );

  const findPage = useCallback(
    (pageNumber: number) => (items || []).find((b) => bookmarkKind(b) === 'page' && b.pageNumber === pageNumber),
    [items]
  );

  /** Adds the bookmark if absent, removes it otherwise. Resolves to true when now bookmarked. */
  const toggle = useCallback(
    async (input: BookmarkInput): Promise<boolean> => {
      const kind: BookmarkKind = input.kind ?? (input.ayahNumber === null ? 'surah' : 'verse');
      const existing = kind === 'page' ? findPage(input.pageNumber) : find(input.surahNumber, input.ayahNumber);
      if (existing) {
        await backend.reading.removeBookmark(existing.id);
        setItems((list) => (list || []).filter((b) => b.id !== existing.id));
        return false;
      }
      const created = await backend.reading.addBookmark({ ...input, kind });
      setItems((list) => {
        const rest = (list || []).filter((b) => b.id !== created.id);
        return [created, ...rest];
      });
      return true;
    },
    [find, findPage]
  );

  return { items: items || [], loaded: items !== null, find, findPage, toggle, reload };
}
