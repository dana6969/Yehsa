// The reader remembers your place in each book and your text size, on this phone only.
// Pure: the caller passes the storage (AsyncStorage on the phone).
export const READER_KEY = "yehsa.reader.v1";
export const TEXT_SIZES = [14, 16, 18, 21, 24, 28];
export const DEFAULT_SIZE = 18;
const MAX_BOOKS = 200;

export function emptyReaderPrefs() {
  return { size: DEFAULT_SIZE, places: {} };
}

export function readReaderPrefs(raw) {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return emptyReaderPrefs();
    const size = TEXT_SIZES.includes(v.size) ? v.size : DEFAULT_SIZE;
    const places = {};
    for (const [id, p] of Object.entries(v.places || {})) {
      if (typeof id !== "string" || !Number.isInteger(p?.page) || p.page < 1) continue;
      const place = { page: p.page, at: Number(p.at) || 0 };
      if (Number.isInteger(p.chapter) && p.chapter >= 0) place.chapter = p.chapter;
      if (Number.isInteger(p.offset) && p.offset >= 0) place.offset = p.offset;
      if (typeof p.migrated === "string" && p.migrated) place.migrated = p.migrated;
      if (p.backup && Number.isInteger(p.backup.page) && p.backup.page >= 1) {
        place.backup = { page: p.backup.page, at: Number(p.backup.at) || 0 };
      }
      places[id] = place;
    }
    return { size, places };
  } catch {
    return emptyReaderPrefs();
  }
}

/** Where a page sits in its chapter: chapter index and characters from the chapter start. */
export function locateReaderPage(book, page) {
  const count = book?.pages?.length || 1;
  const safe = Math.max(1, Math.min(count, page | 0));
  const chapter = Math.max(0, chapterAt(book?.chapters, safe));
  const start = book?.chapters?.[chapter]?.page || 1;
  let offset = 0;
  for (let p = start; p < safe; p += 1) offset += (book.pages[p - 1]?.length || 0) + 1;
  return { chapter, offset, page: safe };
}

/** The page that holds a chapter-and-offset place. */
export function pageFromChapterOffset(book, chapter, offset) {
  const ch = book?.chapters?.[chapter];
  if (!ch) return 1;
  const next = book.chapters[chapter + 1];
  const end = next ? next.page : (book.pages?.length || 0) + 1;
  let remain = Math.max(0, offset | 0);
  for (let p = ch.page; p < end; p += 1) {
    const len = (book.pages[p - 1]?.length || 0) + 1;
    if (remain < len) return p;
    remain -= len;
  }
  return Math.max(ch.page, end - 1);
}

export function pageFromPlace(book, place) {
  if (!place) return 1;
  if (book && Number.isInteger(place.chapter) && Number.isInteger(place.offset)) {
    return pageFromChapterOffset(book, place.chapter, place.offset);
  }
  const n = place.page | 0;
  if (!book?.pages?.length) return Math.max(1, n || 1);
  return Math.max(1, Math.min(book.pages.length, n || 1));
}

export function withPlace(prefs, bookId, page, now = Date.now(), book = null) {
  const prev = prefs.places?.[bookId] || {};
  const next = { ...prev, page, at: now };
  if (book?.pages && book?.chapters) {
    const located = locateReaderPage(book, page);
    next.chapter = located.chapter;
    next.offset = located.offset;
    next.page = located.page;
  } else if (prev.page !== page) {
    delete next.chapter;
    delete next.offset;
  }
  // A later page turn must keep the one-time migration, or the next launch shifts the page again.
  if (prev.migrated) next.migrated = prev.migrated;
  if (prev.backup) next.backup = prev.backup;
  const places = { ...prefs.places, [bookId]: next };
  const ids = Object.keys(places);
  if (ids.length > MAX_BOOKS) {
    ids.sort((a, b) => places[a].at - places[b].at).slice(0, ids.length - MAX_BOOKS).forEach((id) => delete places[id]);
  }
  return { ...prefs, places };
}

/** R13: forget the saved page for a removed book. */
export function withoutPlace(prefs, bookId) {
  if (!prefs?.places || !(bookId in prefs.places)) return prefs;
  const places = { ...prefs.places };
  delete places[bookId];
  return { ...prefs, places };
}

export function withSize(prefs, step) {
  const i = Math.max(0, TEXT_SIZES.indexOf(prefs.size));
  const next = TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, i + step))];
  return { ...prefs, size: next };
}

function foldFind(text) {
  return String(text || "").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-");
}

/** Pages containing the words, in order from `from` (1-based), wrapping. Case-insensitive.
 *  The query is kept whole (hyphens, colons, slashes in a case number stay put). */
export function findPages(pages, query, from = 1) {
  const q = foldFind(query).trim();
  if (q.length < 2) return [];
  const hits = [];
  for (let k = 0; k < pages.length; k += 1) {
    const i = (from - 1 + k) % pages.length;
    if (foldFind(pages[i]).includes(q)) hits.push(i + 1);
  }
  return hits;
}

/** The chapter a page is in (index into chapters), or -1. */
export function chapterAt(chapters, page) {
  let at = -1;
  (chapters || []).forEach((c, i) => {
    if (c.page <= page) at = i;
  });
  return at;
}

export async function loadReaderPrefs(storage) {
  try {
    return readReaderPrefs(await storage.getItem(READER_KEY));
  } catch {
    return emptyReaderPrefs();
  }
}

export async function saveReaderPrefs(storage, prefs) {
  try {
    await storage.setItem(READER_KEY, JSON.stringify(prefs));
  } catch {
    // Not saved this time.
  }
}
