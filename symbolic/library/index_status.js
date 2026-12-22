// Settings/Library: the word index and the meaning index of one Library book, shown separately.
// Pure, no React Native, so node tests load it. The phone passes in what it knows right now:
//   docs:     the document service snapshot (catalog.docs + indexing jobs)
//   imported: the imported-books word index progress ({ done, total, running }) and whether the
//             finished index is registered
// The indexing workstream owns how indexes are built; this file only reads their state. When the
// phone has its status APIs (documents.indexStatus(id) and importedIndexStatus(), states ready /
// building / pending / unavailable / idle / unreadable), they are passed in as docStatus(id) and
// importedStatus and win over the fallback reading of the catalog and progress below.

// Built-in books whose passages are in the shipped meaning index (assets/meaning/scripture.i8, rows of
// symbolic_memory/spiritual_index.json). test_settings_nav.mjs checks this list against that file.
export const MEANING_BUILT_IN = new Set([
  "book:tao",
  "book:gita",
  "book:dhammapada",
  "book:kybalion",
  "book:kjv",
  "book:hermetica",
  "book:barddas"
]);

const state = (code, label) => ({ state: code, label });

// Labels for the indexing workstream's status objects ({ word: { state, done, total }, meaning: {...} }).
function fromWord(w, unit) {
  if (!w) return null;
  if (w.state === "building") return state("building", `Word index: building ${w.done || 0} of ${w.total || 0}${unit ? ` ${unit}` : ""}`);
  if (w.state === "ready") return state("ready", `Word index: ready${w.total ? ` (${w.total} ${unit || "sections"})` : ""}`);
  if (w.state === "unreadable") return state("none", "Word index: the imported-books file could not be read (left untouched)");
  if (w.state === "idle") return state("none", "Word index: nothing to index yet");
  return state("waiting", "Word index: waiting to build");
}
function fromMeaning(m) {
  if (!m) return null;
  if (m.state === "building") return state("building", `Meaning index: building ${m.done || 0} of ${m.total || 0}`);
  if (m.state === "ready") return state("ready", m.capped ? `Meaning index: ready (first ${m.total} of ${m.wordTotal} sections)` : "Meaning index: ready");
  if (m.state === "unreadable") return state("none", m.reason ? `Meaning index: ${m.reason}` : "Meaning index: the meaning-index file could not be read (left untouched)");
  if (m.state === "idle") return state("none", "Meaning index: nothing to index yet");
  if (m.state === "unavailable") return state("none", m.reason ? `Meaning index: none. ${m.reason}` : "Meaning index: not available on this phone (answers use words)");
  if (m.done > 0 && m.total > 0) return state("waiting", `Meaning index: paused at ${m.done} of ${m.total}; it resumes`);
  return state("waiting", "Meaning index: waiting to build (answers use words meanwhile)");
}

/** { word: { state, label }, meaning: { state, label } } for one libraryList() entry. */
export function libraryIndexStatus(entry, { docs = null, imported = null, docStatus = null, importedStatus = null } = {}) {
  const kind = entry?.kind;
  if (kind === "manual" || kind === "book") {
    return {
      word: state("built-in", "Word search: built in"),
      meaning: MEANING_BUILT_IN.has(entry.id)
        ? state("built-in", "Meaning index: built in")
        : state("none", "Meaning index: none (word search only)")
    };
  }
  if (kind === "document" && typeof docStatus === "function") {
    const st = docStatus(entry.docId);
    if (st?.word && st?.meaning) return { word: fromWord(st.word, "sections"), meaning: fromMeaning(st.meaning) };
  }
  if (kind === "imported" && importedStatus?.word && importedStatus?.meaning) {
    const word = fromWord(importedStatus.word, "passages");
    const bookId = String(entry.id || "").startsWith("imported:") ? entry.id.slice("imported:".length) : null;
    const book = (imported?.books || imported?.store?.books || []).find((item) => item.id === bookId);
    const perBook = book?.notes ?? (imported?.notes || imported?.store?.notes || []).filter((note) => note.bookId === bookId).length;
    if (word?.state === "ready" && Number.isFinite(perBook) && perBook > 0) {
      return { word: { state: "ready", label: `Word index: ready (${perBook} passages)` }, meaning: fromMeaning(importedStatus.meaning) };
    }
    return { word, meaning: fromMeaning(importedStatus.meaning) };
  }
  if (kind === "document") {
    const meta = (docs?.catalog?.docs || []).find((d) => d.id === entry.docId) || null;
    const job = docs?.indexing?.[entry.docId] || null;
    let word;
    if (job?.phase === "sections") word = state("building", "Word index: rebuilding…");
    else if (meta && Number(meta.sections) > 0) word = state("ready", `Word index: ready (${meta.sections} sections)`);
    else word = state("none", "Word index: not built. Re-index to build it");
    let meaning;
    if (job?.phase === "meaning") meaning = state("building", `Meaning index: building ${job.done} of ${job.total}`);
    else if (job?.phase === "sections") meaning = state("waiting", "Meaning index: waits for the word index");
    else if (meta?.indexedModel) meaning = state("ready", "Meaning index: ready");
    else meaning = state("none", "Meaning index: not built (answers use words)");
    return { word, meaning };
  }
  if (kind === "imported") {
    const p = imported?.progress || null;
    const word = p?.running
      ? state("building", `Word index: building ${p.done} of ${p.total} passages`)
      : imported?.ready === false
        ? state("none", "Word index: not built yet")
        : state("ready", "Word index: ready");
    return { word, meaning: state("waiting", "Meaning index: waiting to build (answers use words meanwhile)") };
  }
  return { word: state("none", "Word index: unknown"), meaning: state("none", "Meaning index: unknown") };
}

/** Counts for Storage: how many Library books have each index ready or building. */
export function indexSummary(entries, ctx) {
  const out = { total: 0, wordReady: 0, wordBuilding: 0, meaningReady: 0, meaningBuilding: 0 };
  for (const e of entries || []) {
    const s = libraryIndexStatus(e, ctx);
    out.total += 1;
    if (s.word.state === "ready" || s.word.state === "built-in") out.wordReady += 1;
    if (s.word.state === "building") out.wordBuilding += 1;
    if (s.meaning.state === "ready" || s.meaning.state === "built-in") out.meaningReady += 1;
    if (s.meaning.state === "building") out.meaningBuilding += 1;
  }
  return out;
}

/** What the Library may do with one entry. Built-in books and manuals are never renamed or deleted. */
export function libraryCapabilities(entry) {
  const own = entry?.kind === "document" || entry?.kind === "imported";
  return { read: true, find: true, rename: own, reindex: own, remove: own };
}
