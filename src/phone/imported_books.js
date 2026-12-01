// Loads your imported books at start-up and builds their search index in the background.
// The Ask path reads the finished index from imported_registry.js; it never waits on this.
import { addBook, buildImportIndex, deleteBook, emptyImported, inspectImported, parseBook } from "../../symbolic/book_import.js";
import { importedBooksIndexStatus } from "../../symbolic/docs/index_status.js";
import { currentImported, registerImported } from "../../symbolic/imported_registry.js";
import { readImportedFile, writeImportedRaw } from "./book_store";

let booting = null;
let indexing = { done: 0, total: 0, running: false };
let jobSeq = 0;
let unreadable = false;
let unreadableReason = null;
const progressListeners = new Set();

function emitProgress() {
  for (const fn of progressListeners) fn({ ...indexing });
}

export function onIndexProgress(fn) {
  progressListeners.add(fn);
  fn({ ...indexing });
  return () => progressListeners.delete(fn);
}

export function importedUnreadableReason() {
  return unreadable ? (unreadableReason || "The imported-books file could not be read. It was left untouched.") : null;
}

/** Word (and meaning) status for Library / Settings. Meaning is unavailable for imports. */
export function importedIndexStatus() {
  const store = currentImported();
  return importedBooksIndexStatus({
    notes: store?.notes?.length || 0,
    books: store?.books?.length || 0,
    progress: indexing,
    unreadable
  });
}

async function reindex(store) {
  const job = ++jobSeq;
  registerImported(store, null);
  indexing = { done: 0, total: store.notes.length, running: store.notes.length > 0, kind: "word" };
  emitProgress();
  const index = await buildImportIndex(store, {
    onProgress: (done, total) => {
      if (job !== jobSeq) return;
      indexing = { done, total, running: done < total, kind: "word" };
      emitProgress();
    }
  });
  if (job !== jobSeq) return null;
  // Only register if nothing changed while indexing.
  if (currentImported() === store) registerImported(store, index);
  indexing = { done: store.notes.length, total: store.notes.length, running: false, kind: "word" };
  emitProgress();
  return index;
}

export function bootImportedBooks() {
  if (!booting) {
    booting = (async () => {
      const file = await readImportedFile();
      if (file.status === "error") {
        unreadable = true;
        unreadableReason = file.reason || "The imported-books file could not be read. It was left untouched.";
        registerImported(null, null);
        indexing = { done: 0, total: 0, running: false, kind: "word" };
        emitProgress();
        return emptyImported();
      }
      const inspected = inspectImported(file.raw);
      if (inspected.status === "unreadable") {
        unreadable = true;
        unreadableReason = inspected.reason;
        registerImported(null, null);
        indexing = { done: 0, total: 0, running: false, kind: "word" };
        emitProgress();
        return emptyImported();
      }
      unreadable = false;
      unreadableReason = null;
      const store = inspected.store || emptyImported();
      reindex(store);
      return store;
    })().catch(() => emptyImported());
  }
  return booting;
}

async function save(store) {
  if (unreadable) {
    return store;
  }
  await writeImportedRaw(JSON.stringify(store));
  await reindex(store);
  return store;
}

function blocked() {
  return {
    added: false,
    store: currentImported() || emptyImported(),
    reason: importedUnreadableReason()
  };
}

export async function importBookBytes(name, bytes) {
  const current = currentImported() || (await bootImportedBooks());
  if (unreadable) return blocked();
  const parsed = parseBook(name, bytes);
  const result = addBook(current, parsed);
  if (result.added) await save(result.store);
  return result;
}

export async function importParsed(parsed) {
  const current = currentImported() || (await bootImportedBooks());
  if (unreadable) return blocked();
  const result = addBook(current, parsed);
  if (result.added) await save(result.store);
  return result;
}

export async function removeBook(bookId) {
  const current = currentImported() || (await bootImportedBooks());
  if (unreadable) return current;
  return save(deleteBook(current, bookId));
}

/** R13: remove every imported book (the file shrinks to an empty store, the index empties). */
export async function removeAllImported() {
  await bootImportedBooks();
  if (unreadable) return emptyImported();
  return save(emptyImported());
}
