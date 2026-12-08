// OBSERVE → INTERPRET → VERIFY → ASSOCIATE → STORE → RETRIEVE → REEVALUATE.
// A user statement stays user-provided or unresolved. It is not promoted to
// verified on its own. Revisions stay on the record so the owner can roll back.

import { contentTokens, overlap } from "./text.js";
import { limitsOf } from "./limits.js";

export const CATEGORIES = Object.freeze(["verified", "imported", "user", "preference", "hypothesis", "unresolved", "exercise", "example"]);
const ANSWERABLE = new Set(["verified", "imported", "user", "preference", "hypothesis", "unresolved"]);

export function emptyMemory() {
  return { records: [], index: {}, deleted: [] };
}

function nextId(state, prefix) {
  state.seq = (state.seq || 0) + 1;
  return `${prefix}-${state.seq}`;
}

export function indexAdd(index, id, words) {
  for (const word of new Set(words)) {
    if (!index[word]) index[word] = [];
    if (!index[word].includes(id)) index[word].push(id);
  }
}

export function indexDrop(index, id, words) {
  for (const word of new Set(words)) {
    if (!index[word]) continue;
    index[word] = index[word].filter((item) => item !== id);
    if (!index[word].length) delete index[word];
  }
}

export function learnCycle(state, input, limits = limitsOf()) {
  const stages = [];
  const observed = String(input?.text || "").trim();
  stages.push("observe");
  if (!observed) return { ok: false, reason: "nothing to observe", state, stages };
  const category = CATEGORIES.includes(input.category) ? input.category : "user";
  stages.push("interpret");
  let status = category;
  if (input.ownerVerified === true) status = "verified";
  else if (input.onDevice === true && input.provenance && input.evidence?.length) status = "verified";
  else if (status === "verified") status = "imported";
  stages.push("verify");
  const words = contentTokens(`${observed} ${input.concepts || ""}`);
  stages.push("associate");
  const record = {
    id: input.id || nextId(state, "r"),
    category: status,
    text: observed.slice(0, 600),
    concepts: words.slice(0, 12),
    confidence: status === "verified" ? 0.9 : status === "imported" ? 0.45 : status === "hypothesis" ? 0.35 : 0.5,
    provenance: input.provenance || { source: "user", locator: "conversation" },
    evidence: input.evidence || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    revisions: [],
    deleted: false
  };
  if (state.memory.records.length >= limits.maxRecords) {
    return { ok: false, reason: "record limit", state, record: null, stages };
  }
  state.memory.records.push(record);
  indexAdd(state.memory.index, record.id, record.concepts);
  stages.push("store");
  reevaluate(state, record);
  stages.push("reevaluate");
  return { ok: true, state, record, stages };
}

function normWord(word) {
  return String(word || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Revise a stored sentence when the correction shares a prefix or a place/object slot. */
export function spliceCorrection(original, meant) {
  const oWords = String(original || "").trim().split(/\s+/).filter(Boolean);
  const mWords = String(meant || "").trim().split(/\s+/).filter(Boolean);
  if (!oWords.length || !mWords.length) return null;
  let shared = 0;
  while (shared < oWords.length && shared < mWords.length && normWord(oWords[shared]) === normWord(mWords[shared])) shared += 1;
  if (shared >= 2 && /\b(is|are|was|were)\b/i.test(meant)) return meant.replace(/[.?!]+$/, "").trim();
  const slot = String(original).match(/\b(by|under|near|at|in|on)\s+the\s+([a-z0-9]+)\b/i);
  const replacement = String(meant).match(/^(?:the\s+)?([a-z0-9]+(?:\s+[a-z0-9]+){0,2})$/i);
  if (slot && replacement && normWord(slot[2]) !== normWord(replacement[1].split(/\s+/).pop())) {
    return String(original).replace(new RegExp(`\\b${slot[1]}\\s+the\\s+${slot[2]}\\b`, "i"), `${slot[1]} the ${replacement[1]}`);
  }
  let anchorAt = -1;
  for (let i = mWords.length - 1; i >= 0; i -= 1) {
    const token = normWord(mWords[i]);
    if (token.length < 3) continue;
    for (let j = oWords.length - 1; j >= 0; j -= 1) {
      if (normWord(oWords[j]) === token) { anchorAt = j; break; }
    }
    if (anchorAt >= 0) break;
  }
  if (anchorAt < 0) return null;
  const start = Math.max(0, anchorAt - (mWords.length - 1));
  const next = [...oWords.slice(0, start), ...mWords, ...oWords.slice(anchorAt + 1)];
  const text = next.join(" ");
  return text.toLowerCase() === oWords.join(" ").toLowerCase() ? null : text;
}

export function markVerified(state, id) {
  const record = state.memory.records.find((item) => item.id === id && !item.deleted);
  if (!record) return { ok: false, reason: "no such record" };
  record.revisions.push({ at: record.updatedAt, text: record.text, category: record.category, by: "owner", reason: "before owner verified" });
  record.category = "verified";
  record.ownerVerified = true;
  record.confidence = 0.9;
  record.updatedAt = new Date().toISOString();
  return { ok: true, record };
}

export function reevaluate(state, record) {
  const others = state.memory.records.filter((item) => item.id !== record.id && !item.deleted && ANSWERABLE.has(item.category));
  for (const other of others) {
    if (overlap(record.text, other.text) < 0.6) continue;
    const neg = /\b(not|never|no|n't)\b/i;
    if (neg.test(record.text) !== neg.test(other.text)) {
      other.category = other.category === "verified" ? "unresolved" : other.category;
      record.category = record.category === "verified" ? "unresolved" : record.category;
      other.contradicts = record.id;
      record.contradicts = other.id;
    }
  }
  return state;
}

export function retrieveMemory(state, query, limit = 4) {
  const words = contentTokens(query);
  const ids = new Set();
  for (const word of words) for (const id of state.memory.index[word] || []) ids.add(id);
  const pool = [...ids].map((id) => state.memory.records.find((item) => item.id === id)).filter((item) => item && !item.deleted && ANSWERABLE.has(item.category));
  return pool
    .map((item) => ({ item, score: overlap(query, item.text) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.item);
}

export function correctRecord(state, id, text, by = "owner") {
  const record = state.memory.records.find((item) => item.id === id && !item.deleted);
  if (!record) return { ok: false, reason: "no such record" };
  record.revisions.push({ at: record.updatedAt, text: record.text, category: record.category, by, reason: "before correction" });
  indexDrop(state.memory.index, record.id, record.concepts);
  record.text = String(text || "").slice(0, 600);
  record.concepts = contentTokens(record.text).slice(0, 12);
  record.updatedAt = new Date().toISOString();
  if (record.category === "verified") record.category = "user";
  indexAdd(state.memory.index, record.id, record.concepts);
  return { ok: true, record };
}

export function deleteRecord(state, id) {
  const index = state.memory.records.findIndex((item) => item.id === id && !item.deleted);
  if (index < 0) return { ok: false, reason: "no such record" };
  const [record] = state.memory.records.splice(index, 1);
  indexDrop(state.memory.index, record.id, record.concepts);
  record.deleted = true;
  record.updatedAt = new Date().toISOString();
  state.memory.deleted.push(record);
  return { ok: true, record };
}

export function rollbackRecord(state, id) {
  const record = state.memory.records.find((item) => item.id === id && !item.deleted)
    || state.memory.deleted.find((item) => item.id === id);
  if (!record) return { ok: false, reason: "no such record" };
  const previous = record.revisions.pop();
  if (!previous) return { ok: false, reason: "no revision to restore" };
  indexDrop(state.memory.index, record.id, record.concepts);
  record.revisions.push({ at: record.updatedAt, text: record.text, category: record.category, by: "rollback", reason: "replaced by rollback" });
  record.text = previous.text;
  record.category = previous.category;
  record.concepts = contentTokens(record.text).slice(0, 12);
  record.updatedAt = new Date().toISOString();
  record.deleted = false;
  if (!state.memory.records.includes(record)) state.memory.records.push(record);
  state.memory.deleted = state.memory.deleted.filter((item) => item.id !== record.id);
  indexAdd(state.memory.index, record.id, record.concepts);
  return { ok: true, record };
}

export function inductiveHints(state, minCount) {
  const min = minCount || 3;
  const counts = new Map();
  for (const record of state.memory.records) {
    if (record.deleted || record.category === "exercise" || record.category === "example") continue;
    const words = record.concepts || [];
    for (let i = 0; i < words.length; i += 1) {
      for (let j = i + 1; j < words.length; j += 1) {
        const key = [words[i], words[j]].sort().join("|");
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  const hints = [];
  for (const [key, count] of counts) {
    if (count >= min) hints.push({ pair: key.split("|"), count, status: "hypothesis" });
  }
  return hints.sort((a, b) => b.count - a.count).slice(0, 8);
}
