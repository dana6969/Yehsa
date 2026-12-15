// One-time move of saved reader places after the Project Gutenberg trademark pages were
// removed. Each of those six books lost one front page, so an old page number opens one
// page too far. The place is rewritten as a chapter plus the character offset of that page,
// the original page is kept on `backup`, and a second run leaves it alone.
import { locateReaderPage, pageFromChapterOffset } from "./reader_prefs.js";

export const READER_MIGRATION = "pg-strip-v1";

// Front pages removed from the bundled copy. Measured against the books before the strip:
// the edition page was page 1, and every later book page moved back by one.
export const STRIPPED_FRONT_PAGES = {
  "book:tao": 1,
  "book:kybalion": 1,
  "book:gita": 1,
  "book:dhammapada": 1,
  "book:kjv": 1,
  "book:great-war-5": 1
};

export function shiftedReaderPage(bookId, oldPage, pageCount = 0) {
  const drop = STRIPPED_FRONT_PAGES[bookId] || 0;
  const shifted = Math.max(1, (oldPage | 0) - drop);
  if (!pageCount) return shifted;
  return Math.min(pageCount, shifted);
}

/** One saved place. Already-migrated places are returned unchanged. */
export function migratePlace(bookId, place, book = null) {
  if (!place || !STRIPPED_FRONT_PAGES[bookId]) return place;
  if (place.migrated === READER_MIGRATION) return place.backup ? place : { ...place, backup: { page: place.page, at: Number(place.at) || 0 } };
  // The flag can be missing after an older save. A backup means the shift already happened.
  if (place.backup && Number.isInteger(place.backup.page)) return { ...place, migrated: READER_MIGRATION };
  // Do not move a saved page, and do not mark it migrated, until the book text is actually open.
  if (!book?.pages?.length) return place;
  const backup = place.backup && Number.isInteger(place.backup.page)
    ? { page: place.backup.page, at: Number(place.backup.at) || 0 }
    : { page: place.page, at: Number(place.at) || 0 };
  const pageCount = book?.pages?.length || 0;
  const page = shiftedReaderPage(bookId, backup.page, pageCount);
  const located = book?.pages && book?.chapters ? locateReaderPage(book, page) : null;
  const next = {
    page: located?.page || page,
    at: Number(place.at) || backup.at,
    backup,
    migrated: READER_MIGRATION
  };
  if (located) {
    next.chapter = located.chapter;
    next.offset = located.offset;
  }
  return next;
}

export function migrateReaderPrefs(prefs, books = {}) {
  if (!prefs?.places) return prefs;
  let changed = false;
  const places = { ...prefs.places };
  for (const [id, place] of Object.entries(places)) {
    const next = migratePlace(id, place, books[id]);
    if (next !== place) {
      places[id] = next;
      changed = true;
    }
  }
  return changed ? { ...prefs, places } : prefs;
}

/** Load any not-yet-migrated bundled book, then migrate. Idempotent. */
export async function migrateStoredReaderPrefs(prefs, loadBook) {
  const books = {};
  if (typeof loadBook === "function" && prefs?.places) {
    for (const [id, place] of Object.entries(prefs.places)) {
      if (!STRIPPED_FRONT_PAGES[id] || place?.migrated === READER_MIGRATION) continue;
      try {
        books[id] = await loadBook(id);
      } catch {
        books[id] = null;
      }
    }
  }
  return migrateReaderPrefs(prefs, books);
}

export function landedPage(book, place) {
  if (book && Number.isInteger(place?.chapter) && Number.isInteger(place?.offset)) {
    return pageFromChapterOffset(book, place.chapter, place.offset);
  }
  return place?.page || 1;
}
