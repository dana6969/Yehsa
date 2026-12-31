// Loads your imported books at start-up and builds their search index in the background.
// The Ask path reads the finished word index from imported_registry.js; it never waits on this.
// Meaning vectors live in a side file (imported-meaning.json), not in imported.json.
import { addBook, buildImportIndex, deleteBook, emptyImported, inspectImported, parseBook } from "../../symbolic/book_import.js";
import { importedBooksIndexStatus } from "../../symbolic/docs/index_status.js";
import { buildImportedMeaning, emptyImportedMeaning, inspectImportedMeaning } from "../../symbolic/imported_meaning.js";
import { currentImported, registerImported, registerImportedMeaning } from "../../symbolic/imported_registry.js";
import { readImportedFile, readImportedMeaningFile, writeImportedMeaningRaw, writeImportedRaw } from "./book_store";
import { embedForIndex, meaningSupported } from "./meaning_provider";
import { indexGate } from "./index_gate.js";

const GATE_KEY = "imported";

let booting = null;
let wordProgress = { done: 0, total: 0, running: false, kind: "word" };
let meaningProgress = { done: 0, total: 0, running: false, kind: "meaning", model: null };
let jobSeq = 0;
let meaningSeq = 0;
let unreadable = false;
let unreadableReason = null;
let meaningUnreadable = false;
let preferredNotes = new Set();
const progressListeners = new Set();

function progressSnapshot() {
  const running = !!(wordProgress.running || meaningProgress.running);
  const active = wordProgress.running ? wordProgress : meaningProgress;
  return {
    done: active.done || 0,
    total: active.total || 0,
    running,
    kind: wordProgress.running ? "word" : (meaningProgress.running ? "meaning" : "word"),
    word: { ...wordProgress },
    meaning: { ...meaningProgress }
  };
}

function emitProgress() {
  const snap = progressSnapshot();
  for (const fn of progressListeners) fn(snap);
}

export function onIndexProgress(fn) {
  progressListeners.add(fn);
  fn(progressSnapshot());
  return () => progressListeners.delete(fn);
}

export function importedUnreadableReason() {
  return unreadable ? (unreadableReason || "The imported-books file could not be read. It was left untouched.") : null;
}

function embedAvailable() {
  try {
    return typeof meaningSupported === "function" ? meaningSupported() : typeof embedForIndex === "function";
  } catch {
    return typeof embedForIndex === "function";
  }
}

/** Word and meaning status for Library / Settings. */
export function importedIndexStatus() {
  const store = currentImported();
  return importedBooksIndexStatus({
    notes: store?.notes?.length || 0,
    books: store?.books?.length || 0,
    progress: progressSnapshot(),
    unreadable,
    embedAvailable: embedAvailable() && !meaningUnreadable,
    meaningModel: meaningProgress.model
  });
}

/** The person asked for imported meaning now (opened a book, imported, Build, Re-index). Paced. */
export function buildImportedMeaningNow() {
  indexGate.demand(GATE_KEY);
  return { ok: true };
}

export function prioritizeImported({ noteIds = [], bookId = null } = {}) {
  for (const id of noteIds || []) if (id) preferredNotes.add(id);
  if (bookId) {
    const store = currentImported();
    for (const note of store?.notes || []) {
      if (note.bookId === bookId) preferredNotes.add(note.id);
    }
  }
  if (bookId || (noteIds || []).length) indexGate.demand(GATE_KEY);
  return { ok: true, preferred: preferredNotes.size };
}

async function loadMeaningFile() {
  const file = await readImportedMeaningFile();
  if (file.status === "error") {
    meaningUnreadable = true;
    return null;
  }
  const inspected = inspectImportedMeaning(file.raw);
  if (inspected.status === "unreadable") {
    meaningUnreadable = true;
    return null;
  }
  meaningUnreadable = false;
  return inspected.meaning || emptyImportedMeaning();
}

async function persistMeaning(meaning) {
  if (meaningUnreadable || unreadable) return;
  await writeImportedMeaningRaw(JSON.stringify(meaning));
}

async function indexMeaning(store, job) {
  const notes = store?.notes || [];
  const stale = () => job !== meaningSeq;
  if (!notes.length) {
    meaningProgress = { done: 0, total: 0, running: false, kind: "meaning", model: null };
    emitProgress();
    if (!meaningUnreadable) {
      const before = await readImportedMeaningFile().catch(() => ({ status: "error" }));
      // Only write the empty side file when there is something to clear (not at every launch).
      if (before.status === "ok" && before.raw && before.raw !== JSON.stringify(emptyImportedMeaning())) await persistMeaning(emptyImportedMeaning());
    }
    registerImportedMeaning(emptyImportedMeaning());
    indexGate.finish(GATE_KEY);
    return emptyImportedMeaning();
  }
  // R16.1: nothing here runs during launch. Opening the meaning index that is already built waits
  // until the person is idle; building the rest waits for the gate (charger / asked for / idle
  // policy), paced, and never while the phone is being used.
  await indexGate.whenIdle();
  if (stale()) return null;
  const previous = (await loadMeaningFile()) || emptyImportedMeaning();
  if (stale()) return null;
  if (meaningUnreadable) {
    meaningProgress = { done: 0, total: notes.length, running: false, kind: "meaning", model: null };
    emitProgress();
    return null;
  }
  // Ask can use every vector already built, now, while the rest waits for its turn.
  registerImportedMeaning(previous);
  const already = notes.filter((note) => previous.notes?.[note.id]?.vector).length;
  meaningProgress = { done: already, total: notes.length, running: false, kind: "meaning", model: previous.model || null };
  emitProgress();
  const result = await buildImportedMeaning(store, previous, {
    embed: embedAvailable() ? (texts) => embedForIndex(texts) : null,
    preferred: preferredNotes,
    persist: persistMeaning,
    gate: {
      wait: () => indexGate.wait({ key: GATE_KEY, cancelled: stale }),
      rest: (ms) => indexGate.rest(ms),
      allowed: () => indexGate.allowed({ key: GATE_KEY })
    },
    cancelled: stale,
    onProgress: (done, total) => {
      if (stale()) return;
      meaningProgress = { done, total, running: done < total, kind: "meaning", model: meaningProgress.model };
      emitProgress();
    }
  });
  if (stale()) return null;
  indexGate.finish(GATE_KEY);
  if (result.unavailable && result.embedded === 0 && result.skipped < notes.length) {
    registerImportedMeaning(result.meaning);
    meaningProgress = { done: result.meaning ? Object.keys(result.meaning.notes).length : 0, total: notes.length, running: false, kind: "meaning", model: result.meaning?.model || null };
    emitProgress();
    return result.meaning;
  }
  registerImportedMeaning(result.meaning);
  meaningProgress = {
    done: notes.length,
    total: notes.length,
    running: false,
    kind: "meaning",
    model: result.meaning?.model || null
  };
  emitProgress();
  return result.meaning;
}

async function reindex(store) {
  const job = ++jobSeq;
  const meaningJob = ++meaningSeq;
  registerImported(store, null);
  wordProgress = { done: 0, total: store.notes.length, running: store.notes.length > 0, kind: "word" };
  emitProgress();
  const index = await buildImportIndex(store, {
    onProgress: (done, total) => {
      if (job !== jobSeq) return;
      wordProgress = { done, total, running: done < total, kind: "word" };
      emitProgress();
    }
  });
  if (job !== jobSeq) return null;
  if (currentImported() === store) registerImported(store, index);
  wordProgress = { done: store.notes.length, total: store.notes.length, running: false, kind: "word" };
  emitProgress();
  indexMeaning(store, meaningJob).catch(() => null);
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
        wordProgress = { done: 0, total: 0, running: false, kind: "word" };
        emitProgress();
        return emptyImported();
      }
      const inspected = inspectImported(file.raw);
      if (inspected.status === "unreadable") {
        unreadable = true;
        unreadableReason = inspected.reason;
        registerImported(null, null);
        wordProgress = { done: 0, total: 0, running: false, kind: "word" };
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
  // Imported, renamed, removed or Re-index: asked for, so the meaning index may catch up (paced).
  indexGate.demand(GATE_KEY);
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

/** Library: save an edited store (a renamed book, or the same store to re-index) and rebuild its word index. */
export async function saveEditedImported(store) {
  await bootImportedBooks();
  return save(store);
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
