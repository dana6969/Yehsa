// Word-index and meaning-index status for Library and Settings.
// Pure helpers: no storage, no network. The document service and the imported-books
// layer fill these in from the catalog, in-flight jobs and (when loaded) document bodies.
//
// States: ready, building, pending (including a paused/resumable meaning index),
// unavailable, idle, unreadable.

export const MAX_VECTOR_SECTIONS = 1500;

/** One document's word and meaning index, shown separately. */
export function documentIndexStatus(meta, { job = null, body = null, embedAvailable = true, maxVectors = MAX_VECTOR_SECTIONS } = {}) {
  const sectionCount = (Array.isArray(body?.sections) && body.sections.length) || meta?.sections || 0;
  const wordBuilding = job?.phase === "sections";
  const word = {
    kind: "word",
    state: wordBuilding ? "building" : sectionCount > 0 ? "ready" : "pending",
    done: wordBuilding ? (job.done || 0) : sectionCount,
    total: wordBuilding ? (job.total || sectionCount) : sectionCount
  };

  const meaningTotal = Math.min(sectionCount, maxVectors);
  const capped = sectionCount > maxVectors;
  const vectorCount = body?.vectors && typeof body.vectors === "object"
    ? Object.keys(body.vectors).length
    : (typeof meta?.meaningDone === "number" ? meta.meaningDone : 0);
  const model = meta?.indexedModel || body?.model || null;
  const meaningBuilding = job?.phase === "meaning";

  let meaningState;
  if (meaningBuilding) meaningState = "building";
  else if (model && meaningTotal > 0 && vectorCount >= meaningTotal) meaningState = "ready";
  else if (!embedAvailable) meaningState = "unavailable";
  else if (!sectionCount) meaningState = "pending";
  else meaningState = "pending";

  const done = meaningBuilding
    ? Math.min(job.done || vectorCount, meaningTotal)
    : (meaningState === "ready" ? meaningTotal : Math.min(vectorCount, meaningTotal));

  return {
    id: meta?.id || null,
    title: meta?.title || "",
    kind: "document",
    word,
    meaning: {
      kind: "meaning",
      state: meaningState,
      done,
      total: meaningTotal,
      model: model || null,
      capped,
      wordTotal: sectionCount
    }
  };
}

export function formatDocumentIndexStatus(status) {
  if (!status) return "";
  const wordBit = status.word.state === "building"
    ? `word index ${status.word.done}/${status.word.total}`
    : status.word.state === "ready"
      ? "word index ready"
      : "word index pending";
  let meaningBit;
  if (status.meaning.state === "building") {
    meaningBit = `meaning index ${status.meaning.done}/${status.meaning.total}`;
  } else if (status.meaning.state === "ready") {
    meaningBit = status.meaning.capped
      ? `meaning index ready (first ${status.meaning.total} of ${status.meaning.wordTotal} sections)`
      : "meaning index ready";
  } else if (status.meaning.state === "unavailable") {
    meaningBit = "meaning index unavailable";
  } else if (status.meaning.done > 0 && status.meaning.total > 0) {
    meaningBit = `meaning index paused ${status.meaning.done}/${status.meaning.total}`;
  } else {
    meaningBit = "meaning index pending";
  }
  return `${wordBit} · ${meaningBit}`;
}

/** Imported EPUB/TXT books: a word (token) index only. */
export function importedBooksIndexStatus({ notes = 0, books = 0, progress = null, unreadable = false } = {}) {
  if (unreadable) {
    return {
      kind: "imported-books",
      books: 0,
      word: { kind: "word", state: "unreadable", done: 0, total: 0, notes: 0, books: 0 },
      meaning: {
        kind: "meaning",
        state: "unavailable",
        done: 0,
        total: 0,
        reason: "Imported books use the word index only."
      }
    };
  }
  const running = !!(progress && progress.running);
  const total = running ? (progress.total || notes) : notes;
  const done = running ? (progress.done || 0) : notes;
  const wordState = running ? "building" : (notes > 0 ? "ready" : "idle");
  return {
    kind: "imported-books",
    books,
    word: { kind: "word", state: wordState, done, total, notes, books },
    meaning: {
      kind: "meaning",
      state: "unavailable",
      done: 0,
      total: 0,
      reason: "Imported books use the word index only."
    }
  };
}

export function formatImportedBooksIndexStatus(status) {
  if (!status) return "";
  if (status.word.state === "unreadable") {
    return "The imported-books file could not be read. It was left untouched.";
  }
  if (status.word.state === "building") {
    return `Word index: ${status.word.done} of ${status.word.total} passages.`;
  }
  if (status.word.state === "ready") {
    const n = status.word.books;
    const bookWord = n === 1 ? "book" : "books";
    return `Word index ready: ${status.word.notes} passages in ${n} ${bookWord}.`;
  }
  return "No imported books yet.";
}
