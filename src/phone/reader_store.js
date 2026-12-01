// Who has the reader open: Ask ("open the Kybalion", "Open in reader at page 12"), the Library
// screen, and Me, Learned, Documents all open the same full-screen reader.
import { useEffect, useState } from "react";

let state = null; // { bookId, page, find }
const listeners = new Set();
const libraryListeners = new Set();

function emit() {
  for (const fn of listeners) fn(state);
}

/** Open a book, at a page if given, with a Find query already run if given. */
export function openReader(bookId, page = null, find = null) {
  state = { bookId, page, find: find || null, at: Date.now() };
  emit();
}

/**
 * The Library lives in Field now (one Library, not a second list inside the reader). Asking for it
 * closes the reader and tells the shell, which opens Field > Library.
 */
export function openLibrary() {
  state = null;
  emit();
  for (const fn of libraryListeners) fn();
}

/** The shell listens here to open Field > Library. Returns the unsubscribe. */
export function onLibraryRequest(fn) {
  libraryListeners.add(fn);
  return () => libraryListeners.delete(fn);
}

/** R13: the book the reader shows now, or null. */
export function readerBookId() {
  return state?.bookId || null;
}

export function closeReader() {
  state = null;
  emit();
}

export function useReaderState() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    return () => listeners.delete(setS);
  }, []);
  return s;
}
