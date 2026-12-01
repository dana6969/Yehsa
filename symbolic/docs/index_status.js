// Word-index and meaning-index status for Library and Settings.
// Pure helpers: no storage, no network. The document service and the imported-books
// layer fill these in from the catalog, in-flight jobs and (when loaded) document bodies.
//
// States: ready, building, pending (including a paused/resumable meaning index),
// unavailable, idle, unreadable.
//
// There is no meaning-section cap: every section or imported note is meaning-indexed.
// MAX_VECTOR_SECTIONS is Infinity so older callers that still slice with it do not truncate.

export const MAX_VECTOR_SECTIONS = Infinity;

function finiteCap(maxVectors) {
  return Number.isFinite(maxVectors) ? maxVectors : null;
}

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

  const cap = finiteCap(maxVectors);
  const meaningTotal = cap == null ? sectionCount : Math.min(sectionCount, cap);
  const capped = cap != null && sectionCount > cap;
  const vectorCount = body?.vectors && typeof body.vectors === "object"
    ? Object.keys(body.vectors).length
    : (typeof meta?.meaningDone === "number" ? meta.meaningDone : 0);
  const model = meta?.indexedModel || body?.model || null;
  // A job waiting its turn at the index gate (R16.1) is paused, not building.
  const meaningBuilding = job?.phase === "meaning" && !job.waiting;
  const meaningWaitingDone = job?.phase === "meaning" && job.waiting ? job.done || 0 : null;

  let meaningState;
  if (meaningBuilding) meaningState = "building";
  else if (model && meaningTotal > 0 && vectorCount >= meaningTotal) meaningState = "ready";
  else if (!embedAvailable) meaningState = "unavailable";
  else if (!sectionCount) meaningState = "pending";
  else meaningState = "pending";

  const done = meaningBuilding
    ? Math.min(job.done || vectorCount, meaningTotal)
    : (meaningState === "ready" ? meaningTotal : Math.min(meaningWaitingDone ?? vectorCount, meaningTotal));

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

function asProgress(progress, kind) {
  if (!progress) return null;
  if (progress[kind] && typeof progress[kind] === "object") return progress[kind];
  if (progress.kind === kind || (!progress.kind && kind === "word")) return progress;
  return null;
}

/** Imported EPUB/TXT books: word token index plus an optional meaning index in a side file. */
export function importedBooksIndexStatus({
  notes = 0, books = 0, progress = null, unreadable = false, embedAvailable = true, meaningModel = null
} = {}) {
  if (unreadable) {
    return {
      kind: "imported-books",
      books: 0,
      word: { kind: "word", state: "unreadable", done: 0, total: 0, notes: 0, books: 0 },
      meaning: {
        kind: "meaning",
        state: "unreadable",
        done: 0,
        total: 0,
        reason: "The imported meaning-index file could not be read. It was left untouched."
      }
    };
  }
  const wordProg = asProgress(progress, "word");
  const meaningProg = asProgress(progress, "meaning");
  const wordRunning = !!(wordProg && wordProg.running);
  const wordTotal = wordRunning ? (wordProg.total || notes) : notes;
  const wordDone = wordRunning ? (wordProg.done || 0) : notes;
  const wordState = wordRunning ? "building" : (notes > 0 ? "ready" : "idle");

  const meaningRunning = !!(meaningProg && meaningProg.running);
  const meaningTotal = meaningProg?.total ?? notes;
  const meaningDone = meaningProg?.done ?? 0;
  const model = meaningProg?.model || meaningModel || null;
  let meaningState;
  if (meaningRunning) meaningState = "building";
  else if (model && notes > 0 && meaningDone >= notes) meaningState = "ready";
  else if (!embedAvailable && meaningDone < notes) meaningState = "unavailable";
  else if (notes > 0 && meaningDone > 0 && meaningDone < notes) meaningState = "pending";
  else if (notes > 0) meaningState = embedAvailable ? "pending" : "unavailable";
  else meaningState = "idle";

  return {
    kind: "imported-books",
    books,
    word: { kind: "word", state: wordState, done: wordDone, total: wordTotal, notes, books },
    meaning: {
      kind: "meaning",
      state: meaningState,
      done: meaningState === "ready" ? notes : meaningDone,
      total: meaningTotal,
      model,
      reason: meaningState === "unavailable" ? "The on-device meaning model is not available." : null
    }
  };
}

export function formatImportedBooksIndexStatus(status) {
  if (!status) return "";
  if (status.word.state === "unreadable") {
    return "The imported-books file could not be read. It was left untouched.";
  }
  const n = status.word.books;
  const bookWord = n === 1 ? "book" : "books";
  const wordReady = status.word.state === "ready"
    ? `Word index ready: ${status.word.notes} passages in ${n} ${bookWord}.`
    : status.word.state === "building"
      ? `Word index: ${status.word.done} of ${status.word.total} passages.`
      : "No imported books yet.";
  if (status.word.state === "idle") return wordReady;
  if (status.meaning.state === "building") {
    return `${status.word.state === "ready" ? wordReady + " " : ""}Meaning index: ${status.meaning.done} of ${status.meaning.total} passages.`.trim();
  }
  if (status.word.state === "building") return wordReady;
  if (status.meaning.state === "ready") return `${wordReady} Meaning index ready.`;
  if (status.meaning.state === "pending" && status.meaning.done > 0) {
    return `${wordReady} Meaning index paused ${status.meaning.done}/${status.meaning.total}.`;
  }
  return wordReady;
}
