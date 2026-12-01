// The reader page a quote sits on, found in the reader book's own pages (letters and digits only, so
// line breaks and punctuation spacing do not matter). Pure.
function key(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const keyed = new WeakMap();

/** 1-based page of `quote` in book.pages, or null when the book does not contain it. */
export function locatePage(book, quote) {
  if (!book?.pages?.length) return null;
  let pages = keyed.get(book);
  if (!pages) {
    pages = book.pages.map(key);
    keyed.set(book, pages);
  }
  const q = key(quote);
  if (q.length < 12) return null;
  const probe = q.slice(0, Math.min(60, q.length));
  for (let i = 0; i < pages.length; i += 1) if (pages[i].includes(probe)) return i + 1;
  // A quote that runs over a page break: its start on one page, its end on the next.
  const head = q.slice(0, 30);
  for (let i = 0; i < pages.length - 1; i += 1) if ((pages[i] + pages[i + 1]).includes(probe) && pages[i].includes(head.slice(0, 15))) return i + 1;
  return null;
}
