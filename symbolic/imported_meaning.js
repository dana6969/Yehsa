// Meaning index for imported EPUB/TXT books, stored in a side file (not imported.json).
// Format is additive and optional: a missing or unreadable side file leaves the books
// and their word index alone. Vectors are int8, keyed by note id and content hash.

import { fromB64, mergeSectionVectors } from "./docs/doc_store.js";
import {
  MEANING_DIMS, START_BATCH, int8RawBytes, int8Similarity, nextBatchSize, noteContentHash,
  packByLength, preferIds, yieldToUi
} from "./docs/index_job.js";

export const IMPORTED_MEANING_VERSION = 1;

export function emptyImportedMeaning() {
  return { v: IMPORTED_MEANING_VERSION, model: null, notes: {} };
}

/**
 * status: "empty" | "ok" | "unreadable". On unreadable, store is null so a save can refuse
 * to replace the side file.
 */
export function inspectImportedMeaning(raw) {
  if (raw == null || raw === "") return { status: "empty", meaning: emptyImportedMeaning() };
  let data;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return { status: "unreadable", reason: "The imported meaning-index file could not be read. It was left untouched.", meaning: null };
  }
  if (!data || typeof data !== "object" || data.v !== IMPORTED_MEANING_VERSION || typeof data.notes !== "object" || data.notes == null) {
    return { status: "unreadable", reason: "The imported meaning-index file is not a valid index. It was left untouched.", meaning: null };
  }
  const notes = {};
  for (const [id, row] of Object.entries(data.notes)) {
    if (row && typeof row.hash === "string" && typeof row.vector === "string") notes[id] = { hash: row.hash, vector: row.vector };
  }
  return { status: "ok", meaning: { v: IMPORTED_MEANING_VERSION, model: data.model || null, notes } };
}

export function openImportedMeaning(raw) {
  const got = inspectImportedMeaning(raw);
  return got.meaning || emptyImportedMeaning();
}

export function importedMeaningBytes(meaning) {
  const count = meaning?.notes ? Object.keys(meaning.notes).length : 0;
  return {
    notes: count,
    int8RawBytes: int8RawBytes(count),
    jsonBytes: Buffer.byteLength ? Buffer.byteLength(JSON.stringify(meaning || emptyImportedMeaning())) : JSON.stringify(meaning || emptyImportedMeaning()).length
  };
}

function hashMap(meaning) {
  const map = new Map();
  for (const row of Object.values(meaning.notes || {})) {
    if (row?.hash && row?.vector && !map.has(row.hash)) map.set(row.hash, row.vector);
  }
  return map;
}

/**
 * Build or resume a meaning index for an imported-books store.
 * previous: last side-file contents (may be empty). Unchanged hashes are kept.
 * embed(texts) -> { model, vectors } | null, same contract as the document service.
 * persist(meaning) is called after each batch so a kill loses at most one batch.
 * preferred: Set of note ids to embed first (near what the person is reading or asking).
 */
export async function buildImportedMeaning(store, previous, {
  embed,
  onProgress = null,
  persist = null,
  yieldFn = yieldToUi,
  preferred = null,
  startBatch = START_BATCH
} = {}) {
  const notes = store?.notes || [];
  let meaning = {
    v: IMPORTED_MEANING_VERSION,
    model: previous?.model || null,
    notes: { ...(previous?.notes || {}) }
  };
  const liveIds = new Set(notes.map((note) => note.id));
  for (const id of Object.keys(meaning.notes)) {
    if (!liveIds.has(id)) delete meaning.notes[id];
  }

  const known = hashMap(meaning);
  const groups = new Map(); // hash -> [{ note, hash }] still needing a vector
  for (const note of notes) {
    const hash = noteContentHash(note);
    const row = meaning.notes[note.id];
    if (row?.hash === hash && row.vector) {
      if (!known.has(hash)) known.set(hash, row.vector);
      continue;
    }
    if (known.has(hash)) {
      meaning.notes[note.id] = { hash, vector: known.get(hash) };
      continue;
    }
    if (!groups.has(hash)) groups.set(hash, []);
    groups.get(hash).push({ note, hash });
  }

  const unique = [...groups.values()].map((group) => group[0]);
  const preferredHashes = new Set();
  if (preferred && preferred.size) {
    for (const group of groups.values()) {
      if (group.some((row) => preferred.has(row.note.id))) preferredHashes.add(group[0].hash);
    }
  }
  const queued = preferIds(unique, (row) => row.hash, preferredHashes);

  const total = notes.length;
  const doneAtStart = total - [...groups.values()].reduce((n, group) => n + group.length, 0);
  onProgress?.(doneAtStart, total, { phase: "meaning", skipped: doneAtStart });
  if (!queued.length) {
    if (persist) await persist(meaning);
    return { meaning, embedded: 0, skipped: doneAtStart, reused: doneAtStart };
  }
  if (typeof embed !== "function") {
    return { meaning, embedded: 0, skipped: doneAtStart, reused: doneAtStart, unavailable: true };
  }

  let batchSize = startBatch;
  let embedded = 0;
  while (true) {
    const remaining = queued.filter((row) => !known.has(row.hash));
    if (!remaining.length) break;
    const packed = packByLength(remaining, (row) => `${row.note.title || ""} ${row.note.context || ""}`, batchSize);
    const batch = packed[0] || remaining.slice(0, batchSize);
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const got = await embed(batch.map((row) => `${row.note.title || ""}. ${row.note.context || ""}`.slice(0, 1200)));
    const took = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    if (!got?.vectors) {
      if (persist) await persist(meaning);
      return { meaning, embedded, skipped: doneAtStart, unavailable: true };
    }
    meaning = {
      ...meaning,
      model: got.model || meaning.model,
      notes: { ...meaning.notes }
    };
    const encoded = mergeSectionVectors(
      { sections: batch.map((row) => ({ id: row.note.id })), vectors: {} },
      batch.map((row) => row.note.id),
      got.vectors,
      got.model
    );
    for (const row of batch) {
      const vector = encoded.vectors[row.note.id];
      if (!vector) continue;
      known.set(row.hash, vector);
      for (const sibling of groups.get(row.hash) || [row]) {
        meaning.notes[sibling.note.id] = { hash: row.hash, vector };
      }
    }
    embedded += batch.length;
    const done = Object.keys(meaning.notes).filter((id) => liveIds.has(id)).length;
    onProgress?.(Math.min(done, total), total, { phase: "meaning" });
    if (persist) await persist(meaning);
    if (queued.some((row) => !known.has(row.hash)) && yieldFn) await yieldFn();
    batchSize = nextBatchSize(batch.length, took);
  }
  return { meaning, embedded, skipped: doneAtStart, reused: total - embedded };
}

export function importedNoteVector(meaning, noteId) {
  const row = meaning?.notes?.[noteId];
  if (!row?.vector) return null;
  try {
    return fromB64(row.vector);
  } catch {
    return null;
  }
}

/**
 * Best imported note by stored meaning, or null. Danger-filtered by the caller.
 * queryVector is a normalized 384-d float question vector.
 */
export function bestImportedByMeaning(questionVector, store, meaning, { minSim = 0.62, limit = 3 } = {}) {
  if (!questionVector || questionVector.length !== MEANING_DIMS || !store?.notes?.length || !meaning?.notes) return [];
  const hits = [];
  for (const note of store.notes) {
    const row = importedNoteVector(meaning, note.id);
    if (!row || row.length !== MEANING_DIMS) continue;
    const sim = int8Similarity(questionVector, row);
    if (sim != null && sim >= minSim) hits.push({ note, sim });
  }
  hits.sort((a, b) => b.sim - a.sim);
  return hits.slice(0, limit);
}

