// Library edits that are pure (no storage): the phone saves the result through imported_books.js.

const emptyStore = () => ({ version: 1, books: [], notes: [] });

/**
 * Rename an imported book. Its passages keep their text; their title and source line carry the new
 * name so Ask cites it. The book id (and so its saved reading place) does not change.
 * Returns { ok, store, reason }.
 */
export function renameBook(store, bookId, title) {
  const current = store || emptyStore();
  const name = String(title || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) return { ok: false, store: current, reason: "A name can't be empty." };
  const book = (current.books || []).find((b) => b.id === bookId);
  if (!book) return { ok: false, store: current, reason: "That book isn't on this phone any more." };
  if (book.title === name) return { ok: true, store: current, reason: "Same name. Nothing changed." };
  const old = book.title;
  const retitle = (text) => (String(text || "").startsWith(old) ? `${name}${String(text).slice(old.length)}` : text);
  return {
    ok: true,
    store: {
      ...current,
      books: current.books.map((b) => (b.id === bookId ? { ...b, title: name } : b)),
      notes: (current.notes || []).map((n) => (n.bookId === bookId ? { ...n, title: retitle(n.title), source: `Imported book: ${name}` } : n))
    },
    reason: `Renamed to ${name}.`
  };
}
