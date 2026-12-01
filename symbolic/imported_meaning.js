// Meaning index for imported EPUB/TXT books, stored in a side file (not imported.json).
// Format is additive and optional: a missing or unreadable side file leaves the books
// and their word index alone. Vectors are int8, keyed by note id and content hash.

import { fromB64, mergeSectionVectors } from "./docs/doc_store.js";
import {
  MEANING_DIMS, START_BATCH, int8RawBytes, int8Similarity, nextBatchSize, noteContentHash,
  packByLength, yieldToUi
} from "./docs/index_job.js";
import { CHECKPOINT_MS } from "./docs/index_gate.js";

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
  startBatch = START_BATCH,
  // R16.1: optional pacing (src/phone/index_gate.js). wait() resolves when a batch may run (false =
  // cancelled), rest(ms) paces after a batch, allowed() says whether wait() would pass right now.
  gate = null,
  checkpointMs = CHECKPOINT_MS,
  cancelled = null,
  now = () => (typeof performance !== "undefined" ? performance.now() : Date.now())
} = {}) {
  const notes = store?.notes || [];
  const meaning = {
    v: IMPORTED_MEANING_VERSION,
    model: previous?.model || null,
    notes: { ...(previous?.notes || {}) }
  };
  const liveIds = new Set(notes.map((note) => note.id));
  for (const id of Object.keys(meaning.notes)) {
    if (!liveIds.has(id)) delete meaning.notes[id];
  }

  let changed = Object.keys(previous?.notes || {}).length !== Object.keys(meaning.notes).length;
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
      changed = true;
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
  const textOf = (row) => `${row.note.title || ""} ${row.note.context || ""}`;
  // The order is worked out once, not once per batch: what the person asked for first, then the
  // rest, each part grouped by length so a batch isn't padded out to one long row.
  const lengthOrder = (list) => packByLength(list, textOf, list.length || 1).flat();
  const queued = [
    ...lengthOrder(unique.filter((row) => preferredHashes.has(row.hash))),
    ...lengthOrder(unique.filter((row) => !preferredHashes.has(row.hash)))
  ];

  const total = notes.length;
  const doneAtStart = total - [...groups.values()].reduce((n, group) => n + group.length, 0);
  let done = doneAtStart;
  onProgress?.(doneAtStart, total, { phase: "meaning", skipped: doneAtStart });
  if (!queued.length) {
    // Nothing to embed: the side file is rewritten only if a note was dropped or re-pointed, not
    // at every launch.
    if (persist && (changed || !previous?.notes)) await persist(meaning);
    return { meaning, embedded: 0, skipped: doneAtStart, reused: doneAtStart };
  }
  if (typeof embed !== "function") {
    return { meaning, embedded: 0, skipped: doneAtStart, reused: doneAtStart, unavailable: true };
  }

  let batchSize = startBatch;
  let embedded = 0;
  let qpos = 0;
  let dirty = false;
  let saved = false;
  let lastSave = now();
  const checkpoint = async () => {
    if (persist) await persist(meaning);
    dirty = false;
    saved = true;
    lastSave = now();
  };
  let firstBatch = true;
  while (qpos < queued.length) {
    const batch = [];
    while (batch.length < batchSize && qpos < queued.length) {
      const row = queued[qpos];
      qpos += 1;
      if (!known.has(row.hash)) batch.push(row);
    }
    if (!batch.length) break;
    if (gate) {
      // About to wait (paused, in use, charger): save what is done first, so nothing waits unsaved.
      if (!firstBatch && dirty && gate.allowed && !gate.allowed()) await checkpoint();
      // eslint-disable-next-line no-await-in-loop
      const go = await gate.wait();
      if (go === false || cancelled?.()) {
        if (dirty) await checkpoint();
        return { meaning, embedded, skipped: doneAtStart, cancelled: true };
      }
    } else if (cancelled?.()) {
      if (dirty) await checkpoint();
      return { meaning, embedded, skipped: doneAtStart, cancelled: true };
    }
    firstBatch = false;
    const t0 = now();
    const got = await embed(batch.map((row) => `${row.note.title || ""}. ${row.note.context || ""}`.slice(0, 1200)));
    const took = now() - t0;
    if (!got?.vectors) {
      await checkpoint();
      return { meaning, embedded, skipped: doneAtStart, unavailable: true };
    }
    meaning.model = got.model || meaning.model;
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
        if (!meaning.notes[sibling.note.id]?.vector) done += 1;
        meaning.notes[sibling.note.id] = { hash: row.hash, vector };
      }
    }
    embedded += batch.length;
    dirty = true;
    onProgress?.(Math.min(done, total), total, { phase: "meaning" });
    // The side file is rewritten at checkpoints (the first batch, then every few seconds), not after
    // every batch: a whole-file JSON write per batch made indexing a book cost hundreds of MB of writes.
    if (!saved || now() - lastSave >= checkpointMs) await checkpoint();
    if (qpos < queued.length) { // queued is one row per hash, so every row after qpos still needs one
      if (gate) await gate.rest(took);
      else if (yieldFn) await yieldFn();
    }
    batchSize = nextBatchSize(batch.length, took);
  }
  if (dirty || !saved) await checkpoint();
  return { meaning, embedded, skipped: doneAtStart, reused: total - embedded };
}

// Decoded int8 rows, per meaning store and note: an Ask question that falls back to meaning no
// longer base64-decodes every imported note again (thousands per question on a big library).
const decoded = new WeakMap();

export function importedNoteVector(meaning, noteId) {
  const row = meaning?.notes?.[noteId];
  if (!row?.vector) return null;
  let cache = decoded.get(meaning);
  if (!cache) {
    cache = new Map();
    decoded.set(meaning, cache);
  }
  const hit = cache.get(noteId);
  if (hit && hit.text === row.vector) return hit.row;
  try {
    const out = fromB64(row.vector);
    cache.set(noteId, { text: row.vector, row: out });
    return out;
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

