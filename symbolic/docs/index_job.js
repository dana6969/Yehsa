// Shared helpers for meaning indexing of downloaded documents and imported books.
// Not imported by getMappedAction. Vectors stay int8. Jobs yield between batches.

import { fnv1a } from "../meaning/hash.js";

export const MEANING_DIMS = 384;
export const MIN_BATCH = 8;
export const MAX_BATCH = 32;
export const START_BATCH = 8;
export const TARGET_BATCH_MS = 250;

/** FNV-1a of the text a section or note is embedded from. Used to skip unchanged rows. */
export function sectionContentHash(section) {
  return fnv1a(`${section?.heading || ""}\n${section?.text || ""}`);
}

export function noteContentHash(note) {
  return fnv1a(`${note?.title || ""}\n${note?.context || ""}`);
}

/**
 * Pick the next embed batch size from the last batch's wall time.
 * On this box, smaller batches were often faster because ONNX pads every row to the
 * longest in the batch; length packing (packByLength) is the main speedup, and this
 * only nudges the size toward TARGET_BATCH_MS without jumping more than 2x.
 */
export function nextBatchSize(lastSize, lastMs, { min = MIN_BATCH, max = MAX_BATCH, targetMs = TARGET_BATCH_MS } = {}) {
  const size = lastSize || START_BATCH;
  if (!(lastMs > 0) || !(lastSize > 0)) return size;
  const guess = Math.round((targetMs * lastSize) / lastMs);
  const limited = Math.max(min, Math.min(max, guess, size * 2));
  return Math.max(min, limited);
}

/** Group items of similar text length so a batch is not padded out to one long row. */
export function packByLength(items, textOf, batchSize) {
  const step = Math.max(1, batchSize || START_BATCH);
  const rows = (items || []).map((item) => ({ item, len: String(textOf(item) || "").length }));
  rows.sort((a, b) => a.len - b.len);
  const batches = [];
  for (let i = 0; i < rows.length; i += step) {
    batches.push(rows.slice(i, i + step).map((row) => row.item));
  }
  return batches;
}

/** Preferred ids first, then the rest, no duplicates. */
export function preferIds(items, idOf, preferred) {
  if (!preferred || !preferred.size) return items.slice();
  const first = [];
  const rest = [];
  for (const item of items) {
    if (preferred.has(idOf(item))) first.push(item);
    else rest.push(item);
  }
  return first.concat(rest);
}

export function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Cosine-like score of a normalized float query against a stored int8 row (values in [-127,127]). */
export function int8Similarity(queryVector, int8) {
  if (!queryVector || !int8 || queryVector.length !== int8.length) return null;
  let dot = 0;
  for (let i = 0; i < int8.length; i += 1) dot += int8[i] * queryVector[i];
  return dot / 127;
}

/** Bytes of stored int8 vectors: 384 per row. */
export function int8RawBytes(count, dims = MEANING_DIMS) {
  return (count || 0) * dims;
}

