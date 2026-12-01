// Native reasoning, step 2: evidence for each intent from each requested source.
//   * An exact place ("Tao Te Ching 59:2") is read from the book's structure (exact_ref.js) and never
//     ranked or guessed. A place that is not in the book is reported with the book's real range.
//   * Otherwise: the word index (BM25 per source, focus words widened with dictionary synonyms and the
//     strongest concept-graph neighbours) and, when the embedder is available, the meaning index
//     (scripture rows have precomputed bge-small vectors; other sentences are embedded in one batch by
//     the caller and passed in through passageVector).
// Every evidence item keeps its source, place, chunk id and character offsets, and is checked to
// still sit at those offsets in the library text. Pure: no storage, no network.
import { cachedIndex, search } from "../reasoning/bm25.js";
import { exactAnswer } from "../library/exact_ref.js";
import { scoreAll, topK } from "../meaning/int8_index.js";
import { contentStems, readClaim } from "./claims.js";
import { docFreq, neighbours, synonyms } from "./graph.js";
import { bibleBookSource } from "./sources.js";
import { display, norm, unitSpans, verifySpan } from "./sentences.js";

export const EVIDENCE = Object.freeze({
  perSource: 3,      // evidence sentences kept per (intent, source)
  synonymCos: 0.5,   // meaning floor when the sentence names the idea only by a dictionary synonym
  perSourceConflict: 5, // more when one source is asked whether it contradicts itself
  candidates: 8,     // candidates per (intent, source) passed on for meaning scores
  libraryBest: 5,    // sources kept for a whole-library question
  minCos: 0.6,       // bge-small cosine below which a sentence does not count as on topic by meaning
  strongCos: 0.78    // a sentence this close in meaning counts even with only related words
});

/** Which sources the plan reads, and which named ones are not on this phone. lib: { verses: Map, plain: [source] }. */
export function resolveTargets(plan, lib) {
  const targets = [];
  const missing = [];
  const verses = lib?.verses || new Map();
  const plain = lib?.plain || [];
  if (plan.scope === "library") {
    for (const s of verses.values()) targets.push({ source: s, catalog: null, ref: null });
    for (const s of plain) targets.push({ source: s, catalog: null, ref: null });
    return { targets, missing };
  }
  for (const c of plan.sources) {
    let s = verses.get(c.id) || null;
    if (!s && String(c.id).startsWith("scripture:")) s = bibleBookSource(verses.get("book:kjv"), c);
    if (!s) s = plain.find((p) => p.id === c.id || (c.docId && (p.docId === c.docId || p.id === `doc:${c.docId}`))) || null;
    if (s) targets.push({ source: s, catalog: c, ref: plan.refs?.[c.id] || null });
    else missing.push({ catalog: c, reason: "not-on-phone" });
  }
  return { targets, missing };
}

/** A word without its common endings ("killing" -> "kill", "suffering" -> "suffer", "humility" -> "humil"). */
export function baseOf(w) {
  const x = String(w || "");
  const m = /^(.{4,}?)(?:ings?|ed|ness|ities|ity|tions?|ful|ly|ments?|ers?|es|s)$/.exec(x);
  return m ? m[1] : x;
}

/** One word family: "kill"/"killing", "suffer"/"suffering", "arrogance"/"arrogancy". */
export function sameFamily(w, t) {
  if (w === t) return true;
  const b = baseOf(t);
  const c = baseOf(w);
  if (c === b) return true;
  if (Math.min(b.length, c.length) >= 6 && (c.startsWith(b) || b.startsWith(c)) && Math.abs(c.length - b.length) <= 2) return true;
  let k = 0;
  while (k < w.length && k < t.length && w[k] === t[k]) k += 1;
  return k >= 7 && Math.abs(w.length - t.length) <= 2;
}

export function hasStem(stems, t) {
  return stems.some((w) => sameFamily(w, t));
}

/** Focus words as groups (a word with its dictionary synonyms) plus weighted related words from the graph. */
export function expandFocus(focus) {
  const groups = [];
  const weights = new Map();
  const related = new Set();
  for (const t of focus) {
    // The dictionary's synonyms that this library actually uses most, a few only.
    const syn = (synonyms(t).length ? synonyms(t) : synonyms(baseOf(t))).filter((s) => docFreq(s) >= 3).sort((a, b) => docFreq(b) - docFreq(a) || (a < b ? -1 : 1)).slice(0, 6);
    groups.push([t, ...syn]);
    weights.set(t, 1);
    for (const s of syn) if (!weights.has(s)) weights.set(s, 0.7);
    for (const [n] of neighbours(t, { min: 3, k: 3 })) {
      if (!weights.has(n)) weights.set(n, 0.3);
      related.add(n);
    }
  }
  return { groups, weights, related };
}

// Share of the asked ideas a sentence names: the word itself counts 1, only a dictionary synonym 0.6.
function coverage(stems, groups) {
  if (!groups.length) return 0;
  let got = 0;
  for (const g of groups) got += hasStem(stems, g[0]) ? 1 : g.slice(1).some((t) => hasStem(stems, t)) ? 0.6 : 0;
  return got / groups.length;
}

const rowMaps = new WeakMap();
function rowMap(source) {
  let m = rowMaps.get(source);
  if (!m) {
    m = new Map();
    for (const c of source.chunks) if (Number.isInteger(c.row)) m.set(c.row, c);
    rowMaps.set(source, m);
  }
  return m;
}

function whereOf(source, chunk, raw) {
  if (chunk.ref) return chunk.ref;
  const kind = source.pageKind && source.pageKind !== "page" ? source.pageKind : "page";
  const at = norm(chunk.text).indexOf(norm(raw).slice(0, 40));
  let para = null;
  if (at >= 0) for (const m of norm(chunk.text).slice(0, at + 12).matchAll(/(?:^|\s)(\d{1,2}-\d{1,3})\.\s/g)) para = m[1];
  return `${kind} ${chunk.page}${para ? `, para ${para}` : ""}`;
}

function item(source, chunk, span, extra) {
  return {
    id: `${source.id}|${chunk.id}|${span.start}`,
    sourceId: source.id,
    title: source.subTitle ? `${source.title}, ${source.subTitle}` : source.title,
    citeTitle: source.title,
    domain: source.domain,
    where: whereOf(source, chunk, span.raw),
    readerId: source.readerId || null,
    page: Number.isInteger(chunk.page) ? chunk.page : null,
    chunkId: chunk.id,
    start: span.start,
    end: span.end,
    raw: span.raw,
    text: display(span.raw),
    verified: verifySpan(chunk.text, span.start, span.end, span.raw),
    ...extra
  };
}

/** The exact place named for a source, read from its structure. { evidence } or { missing }. */
function exactEvidence(target) {
  const { source, catalog, ref } = target;
  if (source.kind !== "verses") return { missing: { catalog: catalog || source, reason: "no-exact-structure", ref } };
  const alias = (catalog?.aliases || [])[0] || source.bookTitle || source.title;
  const pool = source.allChunks || source.chunks;
  const passages = pool.map((c) => ({ title: source.title, ref: c.ref, text: c.text, _chunk: c }));
  const got = exactAnswer(`${alias} ${ref}`, passages);
  const hit = got?.hits?.[0];
  if (!hit) return { missing: { catalog: catalog || source, reason: got?.exact?.missing ? "no-such-place" : "no-exact-structure", ref, note: got?.text || null } };
  const chunk = pool.find((c) => c.ref === (hit.symbol || hit.ref) && norm(c.text) === norm(hit.text)) || pool.find((c) => norm(c.text) === norm(hit.text)) || pool.find((c) => c.ref === (hit.symbol || hit.ref));
  if (!chunk) return { missing: { catalog: catalog || source, reason: "no-such-place", ref } };
  const span = { start: 0, end: chunk.text.length, raw: chunk.text };
  return { evidence: [item(source, chunk, span, { exact: true, cov: 1, cos: null, score: 2, claim: readClaim(chunk.text) })] };
}

const familyMemo = new Map();
function familyIn(index, key, w) {
  const k = `${key}|${w}`;
  if (familyMemo.has(k)) return familyMemo.get(k);
  const out = [];
  for (const term of index.df.keys()) if (term !== w && term[0] === w[0] && sameFamily(term, w)) out.push(term);
  if (familyMemo.size > 5000) familyMemo.clear();
  familyMemo.set(k, out);
  return out;
}

/** Candidates for one (intent, source): word index plus, for scripture rows, the meaning index. */
export function candidatesFor(source, focus, { queryVector = null, scripture = null, k = EVIDENCE.candidates } = {}) {
  if (!focus.length || !source?.chunks?.length) return [];
  const { groups, weights, related } = expandFocus(focus);
  const index = cachedIndex(`reason:${source.id}`, source.version || String(source.chunks.length), () => source.chunks);
  // The index's own spellings of each word family ("arrogancy" for "arrogance", "killing" for "kill").
  for (const [w, wt] of [...weights.entries()]) {
    if (w.length < 4) continue;
    for (const term of familyIn(index, `${source.id}|${source.version || source.chunks.length}`, w)) if (!weights.has(term)) weights.set(term, wt * 0.9);
  }
  const found = new Map();
  const verse = source.kind === "verses";
  for (const hit of search(index, [...weights.keys()], { k: 24, weights })) {
    for (const span of unitSpans(hit.chunk, { verse })) {
      const stems = contentStems(span.raw);
      const cov = coverage(stems, groups);
      const rel = [...related].filter((t) => hasStem(stems, t)).length;
      if (!cov && !rel) continue;
      const key = `${hit.chunk.id}@${span.start}`;
      if (!found.has(key)) found.set(key, { chunk: hit.chunk, span, cov, rel, bm25: hit.score, cos: null });
    }
  }
  // Meaning: the nearest verses of this book by the precomputed scripture vectors.
  if (verse && queryVector && scripture?.index) {
    const rows = rowMap(source);
    const scores = scoreAll(scripture.index, queryVector, (r) => rows.has(r));
    for (const { row, score } of topK(scores, 12)) {
      const chunk = rows.get(row);
      if (!chunk) continue;
      for (const span of unitSpans(chunk, { verse: true })) {
        const key = `${chunk.id}@${span.start}`;
        const stems = contentStems(span.raw);
        const prev = found.get(key);
        if (prev) prev.cos = score;
        else found.set(key, { chunk, span, cov: coverage(stems, groups), rel: [...related].filter((t) => hasStem(stems, t)).length, bm25: 0, cos: score });
      }
    }
  }
  const list = [...found.values()].map((c) => ({ ...c, pre: c.cov + 0.15 * Math.min(1, c.rel) + Math.min(1, c.bm25 / 15) * 0.4 + (c.cos != null ? c.cos : 0) }));
  list.sort((a, b) => b.pre - a.pre || a.span.raw.length - b.span.raw.length);
  return list.slice(0, k).map((c) => item(source, c.chunk, c.span, { cov: c.cov, rel: c.rel, bm25: c.bm25, cos: c.cos, exact: false }));
}

/** Final score with meaning when available; null when the sentence is not on topic. */
export function scoreCandidate(c, passageVector, queryVector) {
  let cos = c.cos;
  if (cos == null && queryVector && typeof passageVector === "function") {
    const v = passageVector(c.text);
    if (v) {
      let s = 0;
      for (let i = 0; i < Math.min(v.length, queryVector.length); i += 1) s += v[i] * queryVector[i];
      cos = s;
    }
  }
  const lex = c.cov;
  if (cos != null) {
    // Every asked idea named (a dictionary synonym at least): a lower meaning floor; otherwise minCos.
    if (cos < (lex >= 0.6 ? EVIDENCE.synonymCos : EVIDENCE.minCos) && lex < 1) return null;
    if (!lex && !(c.rel && cos >= EVIDENCE.strongCos)) return null;
    return { cos, score: 0.5 * lex + 0.15 * Math.min(1, (c.bm25 || 0) / 15) + 0.35 * Math.max(0, Math.min(1, (cos - 0.5) / 0.3)) };
  }
  if (lex < 0.5) return null;
  return { cos: null, score: 0.75 * lex + 0.25 * Math.min(1, (c.bm25 || 0) / 15) };
}

/**
 * Phase 1: candidates for every (intent, target). Returns { slots, missing, needVectors: [text] }.
 * slots: [{ intent, target, candidates }].
 */
export function gatherCandidates(plan, lib, { queryVector = null } = {}) {
  const { targets, missing } = resolveTargets(plan, lib);
  const slots = [];
  const exactDone = new Set();
  plan.intents.forEach((intent, ii) => {
    for (const target of targets) {
      if (plan.scope === "named" && !intent.sources.includes(target.catalog?.id)) continue;
      if (target.ref) {
        if (exactDone.has(target.source.id)) continue;
        exactDone.add(target.source.id);
        const got = exactEvidence(target);
        if (got.missing) missing.push(got.missing);
        else slots.push({ intent: ii, target, candidates: got.evidence, exact: true });
        continue;
      }
      const deep = (intent.kind === "conflict" || intent.kind === "agree") && plan.sources.length <= 1;
      const candidates = candidatesFor(target.source, intent.focus, { queryVector, scripture: lib?.scripture, k: deep ? 14 : EVIDENCE.candidates });
      slots.push({ intent: ii, target, candidates, exact: false, side: "both", deep });
      // Two ideas: each one on its own too, so a link through a third idea can be found in what is read.
      if (intent.pair) {
        for (const [side, focus] of [["a", intent.pair[0]], ["b", intent.pair[1]]]) {
          const own = candidatesFor(target.source, focus, { queryVector, scripture: lib?.scripture, k: 5 });
          slots.push({ intent: ii, target, candidates: own, exact: false, side });
        }
      }
    }
  });
  const needVectors = [...new Set(slots.flatMap((s) => s.candidates.filter((c) => c.cos == null && !c.exact).map((c) => c.text)))];
  return { slots, missing, needVectors };
}

/** Phase 2: the evidence kept per slot after meaning scores, best first, each verified. */
export function selectEvidence(gathered, { queryVector = null, passageVector = null, plan } = {}) {
  const kept = [];
  for (const slot of gathered.slots) {
    if (slot.exact) {
      kept.push({ ...slot, evidence: slot.candidates.filter((c) => c.verified) });
      continue;
    }
    const scored = [];
    for (const c of slot.candidates) {
      if (!c.verified) continue;
      const pair = plan?.intents?.[slot.intent]?.pair;
      if (pair && c.cov < 1) continue; // two ideas: "both" sentences name both, each side names its own
      const s = scoreCandidate(c, passageVector, queryVector);
      if (!s) continue;
      scored.push({ ...c, ...s, claim: readClaim(c.raw) });
    }
    scored.sort((a, b) => b.score - a.score);
    // One source asked whether it contradicts itself: read across kinds of statement (a command, a
    // prohibition, a plain statement, a negated one) instead of the five most similar sentences.
    if (slot.deep && scored.length > 2) {
      const sig = (c) => `${c.claim.modality}|${c.claim.neg ? 1 : 0}`;
      const seen = new Set();
      const ordered = [];
      for (const c of scored) if (!seen.has(sig(c)) && c.score >= scored[0].score * 0.6) { seen.add(sig(c)); ordered.push(c); }
      for (const c of scored) if (!ordered.includes(c)) ordered.push(c);
      scored.splice(0, scored.length, ...ordered);
    }
    const chosen = [];
    for (const c of scored) {
      if (chosen.some((x) => x.chunkId === c.chunkId && Math.abs(x.start - c.start) < 40)) continue;
      if (chosen.some((x) => norm(x.text) === norm(c.text))) continue;
      chosen.push(c);
      if (chosen.length >= (slot.deep ? EVIDENCE.perSourceConflict : slot.side && slot.side !== "both" ? 2 : EVIDENCE.perSource)) break;
    }
    kept.push({ ...slot, evidence: chosen });
  }
  // A whole-library question keeps the few sources with the strongest evidence, across domains.
  if (plan?.scope === "library") {
    const byIntent = new Map();
    for (const s of kept) {
      const key = `${s.intent}|${s.side || "both"}`;
      if (!byIntent.has(key)) byIntent.set(key, []);
      byIntent.get(key).push(s);
    }
    const out = [];
    for (const list of byIntent.values()) {
      const ranked = list.filter((s) => s.evidence.length).sort((a, b) => b.evidence[0].score - a.evidence[0].score);
      const picked = [];
      const domains = new Set();
      for (const s of ranked) if (picked.length < EVIDENCE.libraryBest && !domains.has(s.target.source.domain)) { picked.push(s); domains.add(s.target.source.domain); }
      for (const s of ranked) if (picked.length < EVIDENCE.libraryBest && !picked.includes(s)) picked.push(s);
      out.push(...picked.map((s) => ({ ...s, evidence: s.evidence.slice(0, 2) })));
    }
    return out;
  }
  return kept;
}
