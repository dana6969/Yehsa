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
import { exactAnswer, resolveExactRef } from "../library/exact_ref.js";
import { findSection } from "../docs/section_ref.js";
import { stem as bmStem } from "../reasoning/bm25.js";
import { scoreAll, topK } from "../meaning/int8_index.js";
import { contentStems, readClaim } from "./claims.js";
import { stanceOn, wordIs } from "./stance.js";
import { docFreq, neighbours, synonyms } from "./graph.js";
import { bibleBookSource } from "./sources.js";
import { display, norm, sentenceSpans, unitSpans, verifySpan } from "./sentences.js";

// v5: does the sentence name the asked subject: the word or its family, a fixed old-translation
// word (ARCHAIC), or a dictionary synonym the meaning model also reads as on topic? A synonym in
// another sense ("calamity" for "storm", "bear" the animal for "bear arms") does not count.
export function namesSubject(text, focus, cos = null) {
  const want = (focus || []).filter((t) => t && t.length >= 3);
  if (!want.length) return true;
  const words = String(text || "").split(/[^A-Za-z']+/).filter((w) => w.length >= 3);
  return want.some((t) => words.some((w) => wordIs(w, t, { syn: false })
    || archaicOf(t).some((a) => wordIs(w, a, { syn: false }))
    || (cos != null && cos >= EVIDENCE.subjectSynCos && (wordIs(w, t) || synonyms(t).concat(synonyms(baseOf(t))).some((y) => wordIs(w, y, { syn: false }))))));
}

function archaicOf(t) {
  const out = [...(ARCHAIC[t] || ARCHAIC[baseOf(t)] || [])];
  for (const b of derivBases(t)) out.push(...(ARCHAIC[b] || ARCHAIC[baseOf(b)] || []), b);
  return [...new Set(out)];
}

export const EVIDENCE = Object.freeze({
  subjectSynCos: 0.515, // v5: a quote naming the subject only by a dictionary synonym needs this much meaning
                        // (synonyms in another sense, "calamity"/"violence" for "storm", measured 0.50-0.51;
                        // same-sense ones, "boastful" for "pride", 0.52 and up). Tuned on sets 1-5: a thin margin.
  perSource: 3,      // evidence sentences kept per (intent, source)
  synonymCos: 0.5,   // meaning floor when the sentence names the idea only by a dictionary synonym
  perSourceConflict: 5, // more when one source is asked whether it contradicts itself
  candidates: 8,     // candidates per (intent, source) passed on for meaning scores
  libraryBest: 5,    // sources kept for a whole-library question
  minCos: 0.6,       // bge-small cosine below which a sentence does not count as on topic by meaning
  fallbackCos: 0.76,  // a book asked by name with no sentence on every word: its nearest sentence this close still counts
  strongCos: 0.78,   // a sentence this close in meaning counts even with only related words
  denseCos: 0.72     // v5: a sentence this close to the part's own subject counts with no shared word
});

const lineNorm = (t) => String(t || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const normCache = new WeakMap();
function normChunks(source) {
  let m = normCache.get(source);
  if (!m) {
    m = source.chunks.map((c) => ` ${lineNorm(c.text)} `);
    normCache.set(source, m);
  }
  return m;
}

/** The book a quoted line comes from, found by reading the text: { source, chunk } or null. */
export function findLine(line, lib) {
  const want = lineNorm(line);
  if (want.split(" ").length < 3) return null;
  const all = [...(lib?.verses?.values?.() || []), ...(lib?.plain || [])];
  for (const source of all) {
    const texts = normChunks(source);
    for (let i = 0; i < texts.length; i += 1) if (texts[i].includes(` ${want} `) || texts[i].includes(want)) return { source, chunk: source.chunks[i] };
  }
  // Not word for word: the passage holding most of the line's words, in order of rarity (a misremembered line).
  const words = [...new Set(want.split(" ").filter((w) => w.length >= 3))];
  if (words.length < 3) return null;
  let best = null;
  for (const source of all) {
    const texts = normChunks(source);
    for (let i = 0; i < texts.length; i += 1) {
      let got = 0;
      for (const w of words) if (texts[i].includes(` ${w} `)) got += 1;
      if (got / words.length >= 0.8 && (!best || got > best.got)) best = { source, chunk: source.chunks[i], got };
    }
  }
  return best;
}

/** Whether a name is used in a source's text often enough to be someone or something in it. */
function nameIn(source, name) {
  const words = String(name || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && !/^(?:the|and|of)$/.test(w));
  if (!words.length || !source?.chunks?.length) return 0;
  const index = cachedIndex(`reason:${source.id}`, source.version || String(source.chunks.length), () => source.chunks);
  return Math.min(...words.map((w) => index.df.get(bmStem(w)) || 0));
}

/** Which sources the plan reads, and which named ones are not on this phone. lib: { verses: Map, plain: [source] }. */
export function resolveTargets(plan, lib) {
  if (plan._targets && plan._targets.lib === lib) return { targets: plan._targets.targets, missing: plan._targets.missing.slice() };
  const targets = [];
  const missing = [];
  const verses = lib?.verses || new Map();
  const plain = lib?.plain || [];
  // Works and people the library does not hold. A name only guessed from its shape ("what does X say")
  // counts as missing only when no book on the phone uses it.
  for (const a of plan.absent || []) {
    if (a.kind === "unknown") {
      const all = [...verses.values(), ...plain];
      const home = all.map((s) => ({ s, n: nameIn(s, a.name) })).sort((x, y) => y.n - x.n)[0];
      if (home && home.n >= 2) continue;
    }
    missing.push({ catalog: { id: `absent:${a.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title: a.name }, reason: "not-in-library", name: a.name });
  }
  if (plan.scope === "library") {
    for (const s of verses.values()) targets.push({ source: s, catalog: null, ref: null });
    for (const s of plain) targets.push({ source: s, catalog: null, ref: null });
    plan._targets = { lib, targets, missing };
    return { targets, missing: missing.slice() };
  }
  for (const c of plan.sources) {
    if (c.kind === "quote") {
      const got = findLine(c.line, lib);
      if (got) targets.push({ source: got.source, catalog: c, ref: null, lineChunk: got.chunk });
      else missing.push({ catalog: c, reason: "line-not-found", line: c.line });
      continue;
    }
    let s = verses.get(c.id) || null;
    if (!s && String(c.id).startsWith("scripture:")) s = bibleBookSource(verses.get("book:kjv"), c);
    if (!s) s = plain.find((p) => p.id === c.id || (c.docId && (p.docId === c.docId || p.id === `doc:${c.docId}`))) || null;
    if (s) targets.push({ source: s, catalog: c, ref: null });
    else missing.push({ catalog: c, reason: "not-on-phone" });
  }
  plan._targets = { lib, targets, missing };
  return { targets, missing: missing.slice() };
}

/** A word without its common endings ("killing" -> "kill", "suffering" -> "suffer", "humility" -> "humil"). */
export function baseOf(w) {
  // "creation" / "created" / "creator": one word (creat-)
  const x = String(w || "").replace(/^(.{3,})ations?$/, "$1at").replace(/^(.{3,}at)ors?$/, "$1");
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
  while (k < c.length && k < b.length && c[k] === b[k]) k += 1;
  // "arrogance" / "arrogancy" / "arrogantly" share all but their last letters; "Alexander" / "Alexandria" do not.
  return k >= 7 && k >= Math.max(c.length, b.length) - 2;
}

export function hasStem(stems, t) {
  return stems.some((w) => sameFamily(w, t));
}

/** Focus words as groups (a word with its dictionary synonyms) plus weighted related words from the graph. */
// v5: modern words the old translations in the library say otherwise (KJV "morrow", "charity", "take
// thought"; Legge, Muller, Arnold), as extra synonyms of the asked word. Small and fixed.
const ARCHAIC = {
  tomorrow: ["morrow"], worry: ["thought", "careful"], worrying: ["thought", "careful"], worri: ["thought", "careful"],
  anxious: ["careful", "thought"], anxieti: ["careful", "thought"], love: ["charity"], loving: ["charity"],
  old: ["age", "year"], age: ["year", "old"], forgiv: ["forgive"], forgive: ["forgiveth"], money: ["silver", "riches", "mammon"],
  you: ["thou", "thee", "ye"], your: ["thy", "thine"], yourself: ["thyself"], neighbor: ["neighbour"], honor: ["honour"],
  // v6: more of the old wording (KJV, Muller, Legge) for everyday words.
  lazi: ["sluggard", "slothful", "sloth", "idle", "idleness"], lazy: ["sluggard", "slothful", "sloth", "idle"],
  fleet: ["vanity", "vapour", "bubble", "shadow", "passeth"], transient: ["vanity", "vapour", "bubble", "passeth"], temporari: ["vanity", "vapour", "passeth"],
  speak: ["speech", "tongue", "lips", "mouth", "words"], speech: ["tongue", "lips", "mouth", "words"], silenc: ["peace", "refraineth", "still", "speech"], silence: ["peace", "refraineth", "still", "speech"], silent: ["peace", "still"],
  content: ["contentedness", "contented", "enough"], contentment: ["contentedness", "contented", "enough"], wealth: ["riches", "treasure"], rich: ["riches"],
  kill: ["slay", "slain", "slew", "slayeth"], killed: ["slain", "slay"], die: ["perish", "death"], condemn: ["abomination", "woe"],
  patienc: ["longsuffering", "patient"], patience: ["longsuffering", "patient"], greed: ["covetousness", "covet", "covetous", "greedy"], greedi: ["covetousness", "covet", "covetous"],
  // v7: everyday wording of a stated theme ("not to force outcomes") to the books' words ("results").
  outcome: ["result", "results", "effect", "consequence"], outcomes: ["result", "results", "effect", "consequence"]
};
// v6: the base word of a derived noun or verb form ("laziness" -> "lazy", "speaking" -> "speak",
// "contentment" -> "content"): its dictionary synonyms and old wording count for the asked word.
export function derivBases(t) {
  const w = String(t || "");
  const out = new Set();
  for (const [rx, to] of [[/iness$/, "y"], [/ness$/, ""], [/ing$/, ""], [/ment$/, ""], [/ful$/, ""], [/ity$/, "e"], [/ity$/, ""], [/i$/, "y"], [/ship$/, ""], [/s$/, ""]]) {
    if (rx.test(w)) { const b = w.replace(rx, to); if (b.length >= 3 && b !== w) out.add(b); }
  }
  return [...out];
}
export function expandFocus(focus) {
  const groups = [];
  const weights = new Map();
  const related = new Set();
  for (const t of focus) {
    // The dictionary's synonyms that this library actually uses most, a few only.
    const bases = derivBases(t);
    const own = synonyms(t).length ? synonyms(t) : synonyms(baseOf(t));
    const dict = [...new Set([...own, ...(own.length ? [] : bases.flatMap((b) => synonyms(b)))])].filter((s) => docFreq(s) >= 3).sort((a, b) => docFreq(b) - docFreq(a) || (a < b ? -1 : 1)).slice(0, 6);
    const syn = [...new Set([...archaicOf(t), ...dict])].filter((x) => x !== t);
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

function rankWithin(chunks, focus, { verse = true, k = 3 } = {}) {
  const groups = focus.length ? expandFocus(focus).groups : [];
  const out = [];
  for (const chunk of chunks) {
    for (const span of unitSpans(chunk, { verse })) {
      const stems = contentStems(span.raw);
      out.push({ chunk, span, cov: groups.length ? coverage(stems, groups) : 0 });
    }
  }
  const order = new Map(chunks.map((c, i) => [c, i]));
  const hits = out.filter((x) => x.cov > 0).sort((a, b) => b.cov - a.cov || order.get(a.chunk) - order.get(b.chunk));
  const picked = (hits.length ? hits : out).slice(0, k);
  return picked.sort((a, b) => order.get(a.chunk) - order.get(b.chunk) || a.span.start - b.span.start);
}

const ROMAN_N = (n) => {
  const table = [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  let x = n;
  for (const [v, r] of table) while (x >= v) { out += r; x -= v; }
  return out;
};

/** The chunks of one chapter of a verse source ("Romans 13", "Tao Te Ching chapter 8"). */
function chapterChunks(source, ref, kjvTitle) {
  const pool = source.allChunks || source.chunks;
  if (ref.book === "kjv") {
    const head = `${kjvTitle} ${ref.chapter}:`;
    return pool.filter((c) => String(c.ref || "").startsWith(head));
  }
  if (ref.book === "tao") return pool.filter((c) => String(c.ref || "").startsWith(`Ch. ${ref.chapter}.`));
  const head = `Chapter ${ROMAN_N(ref.chapter)},`;
  return pool.filter((c) => String(c.ref || "").startsWith(head));
}

/** One exact place for a source, read from its structure: { evidence } or { missing }. */
export function exactRefEvidence(target, ref, focus, lib) {
  const { source, catalog } = target;
  const label = ref.section ? ref.section.label : null;
  if (ref.section) {
    const found = source.pages ? findSection(source.pages, ref.section) : null;
    if (!found) return { missing: { catalog: catalog || source, reason: "no-such-place", ref: label } };
    const body = norm(found.text).toLowerCase();
    const chunks = source.chunks.filter((c) => Math.abs((c.page || 0) - found.page) <= 1);
    const spans = [];
    for (const chunk of chunks) for (const span of sentenceSpans(chunk.text, { min: 15, max: 900 })) if (body.includes(norm(span.raw).toLowerCase())) spans.push({ chunk, span });
    if (!spans.length) return { missing: { catalog: catalog || source, reason: "no-such-place", ref: label } };
    const groups = focus.length ? expandFocus(focus).groups : [];
    const scored = spans.map((x, i) => ({ ...x, i, cov: groups.length ? coverage(contentStems(x.span.raw), groups) : 0 }));
    const keep = (scored.some((x) => x.cov > 0) ? scored.filter((x) => x.cov > 0).sort((a, b) => b.cov - a.cov) : scored).slice(0, 3).sort((a, b) => a.i - b.i);
    return { evidence: keep.map((x) => item(source, x.chunk, x.span, { exact: true, cov: Math.max(1, x.cov), cos: null, score: 2, place: label, claim: readClaim(x.span.raw) })).map((e) => ({ ...e, where: `${label}, ${e.where}` })) };
  }
  if (source.kind !== "verses") return { missing: { catalog: catalog || source, reason: "no-exact-structure", ref: refLabel(ref) } };
  const passages = lib?.scripture?.passages || lib?.passages || null;
  const pool = source.allChunks || source.chunks;
  const asPassages = passages && passages.length ? passages : pool.map((c) => ({ title: source.title, ref: c.ref, text: c.text }));
  const got = resolveExactRef(ref, asPassages);
  if (!got.found) return { missing: { catalog: catalog || source, reason: got.noVerses ? "no-exact-structure" : "no-such-place", ref: refLabel(ref), note: got.note || null } };
  const byRef = new Map();
  for (const c of pool) {
    const base = String(c.ref || "").replace(/ part \d+$/, "");
    if (!byRef.has(base)) byRef.set(base, []);
    byRef.get(base).push(c);
    if (base !== c.ref && !byRef.has(c.ref)) byRef.set(c.ref, [c]);
  }
  let chunks = [];
  if (got.whole && ref.n == null) {
    // A whole chapter with a subject: the verses of that chapter on the subject, in order.
    const kjvTitle = ref.book === "kjv" ? String(got.quotes[0]?.ref || "").replace(/\s+\d+:\d+(?:\s+part\s+\d+)?$/, "") : null;
    const all = chapterChunks(source, ref, kjvTitle);
    const picked = rankWithin(all, focus, { verse: true, k: 3 });
    return { evidence: picked.map((x) => item(source, x.chunk, x.span, { exact: true, cov: Math.max(0.5, x.cov), cos: null, score: 2, claim: readClaim(x.span.raw) })) };
  }
  for (const q of got.quotes) {
    const list = byRef.get(q.ref) || pool.filter((c) => norm(c.text) === norm(q.text));
    for (const c of list) if (!chunks.includes(c)) chunks.push(c);
  }
  // A long range: its first and last verse (so the whole place asked for is shown) and the verses
  // between most on the subject.
  // With a subject asked, a long range ("the Ten Commandments ... about killing") gives only its verses
  // on that subject when it has any.
  const onSubject = chunks.length > 4 && focus.length ? rankWithin(chunks, focus, { verse: true, k: 3 }).filter((x) => x.cov > 0).map((x) => x.chunk) : [];
  if (onSubject.length) chunks = chunks.filter((c) => onSubject.includes(c));
  else if (chunks.length > 4) {
    const mid = chunks.slice(1, -1);
    const ranked = focus.length ? rankWithin(mid, focus, { verse: true, k: 2 }).map((x) => x.chunk) : mid.slice(0, 2);
    const keep = new Set([chunks[0], ...ranked, chunks[chunks.length - 1]]);
    chunks = chunks.filter((c) => keep.has(c));
  }
  if (!chunks.length) return { missing: { catalog: catalog || source, reason: "no-such-place", ref: refLabel(ref) } };
  return { evidence: chunks.map((c) => item(source, c, { start: 0, end: c.text.length, raw: c.text }, { exact: true, cov: 1, cos: null, score: 2, claim: readClaim(c.text) })) };
}

export function refLabel(ref) {
  if (!ref) return "";
  if (ref.section) return ref.section.label;
  if (ref.n == null) return `chapter ${ref.chapter}`;
  if (ref.chapter == null) return `verse ${ref.n}`;
  return `${ref.chapter}:${ref.n}${ref.to ? `-${ref.to}` : ""}`;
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
const labelCache = new WeakMap();
/** Who is speaking in each passage of a dialogue ("Arjuna.", "Krishna." at the start of a speech), carried forward. */
export function speakerLabels(source) {
  let m = labelCache.get(source);
  if (m) return m;
  m = new Map();
  if (source?.kind === "verses" && source.chunks.length < 5000) {
    const counts = new Map();
    const at = source.chunks.map((c) => /^\s*([A-Z][a-z]{2,15})\s*[.:]\s/.exec(c.text)?.[1] || null);
    for (const w of at) if (w) counts.set(w, (counts.get(w) || 0) + 1);
    let cur = null;
    source.chunks.forEach((c, i) => {
      if (at[i] && counts.get(at[i]) >= 5) cur = at[i];
      if (cur) m.set(c.id, cur);
    });
  }
  labelCache.set(source, m);
  return m;
}

const APPARATUS = /\b(?:cf\.|ibid\.?|op\. cit|footnote|translator'?s note|editor'?s note|transcriber|e-?text|ebook|project gutenberg|release date|produced by|prepared by)\b|§|\bp\.\s*\d|\bvol\.\s*[ivx\d]/i;

// Not the book's own words: an editor's commentary or introduction ("This treatise has no precise
// title ... found in all the MSS."), a title page, or a passage not in English (Welsh originals beside
// the translation, garbled Greek). Read at retrieval, so none is ever quoted as the book's text.
const FRONT = /\b(?:commentary|commentaky|introduction|preface|prolegomena|contents|index|title page|opening)\b/i;
const EDITOR = /\b(?:treatise|MSS?\.|Reitzenstein|Parthey|M[eé]nard|Patrizzi|Flussas|Trismegistic literature|Hermetic literature|the Corpus|presum-?\s?ably|we have (?:already )?seen|the play is on|our (?:sermon|treatise|text|author|writer|document)|the (?:writer|author|editor|translator)|literally|i\.\s?e\.|sc\.|lit\.|ab Ithel|edited by|printed (?:for|by)|published (?:for|by)|all rights reserved|Welsh MSS|transcrib\w*)\b/i;
const MEAD = /\b(?:Hellenistic|theolog\w*|theosoph\w*|aeonolog\w*|Gnostics|Gnostic (?:theosophy|systems?|schools?|tradition)|Christian|followers of the Doctrine|the Doctrine of Thrice|I have (?:accordingly|throughout|added|translated|rendered|ventured)|may be seen|it is evident|the reader|we (?:may|find|shall see)|scholars?|Plutarch|Philo|Iamblichus|Porphyry|Platonic|Neoplatonic|Stobaeus|Lactantius|Cyril|Augustine|Codex|Excerpts? from|Fragments? (?:of|from)|the (?:Greek|Coptic|Latin) (?:text|version|original)|Old Old Path|Archaic Wisdom|par excellence|that is to say|heart of a Jew|this dire event|is the doctrine|as they call it|Therapeut\w*|Alexandria|Sophiamythus|Egyptian modes|derived (?:its|from)|was a common|in my (?:opinion|view|translation)|I (?:have (?:given|shown|tried|already|said)|believe|think|would|am inclined|suppose|venture))\b|^It was an? \w+|\b(?:Reason|Fullness|Mind|Word|Light|Life|Good|Monad|Aeon|Æon|Cosmos) or (?:Logos|Pleroma|Nous|Verbum|Agathon|Aion)\b/i;
const ENGLISH = /^(?:the|and|of|to|is|in|that|it|he|his|a|an|be|not|for|with|which|as|are|was|by|all|this|from|unto|they|thou|thy|i|my|shall|have|him|them|but|or|who|what|will|through|on|at|no|so|if|its|their|there|when|one|we|you|me|her|she|do|has|had|were)$/i;
export function isPrimary(source, chunk, raw) {
  const id = String(source?.id || "");
  if (!/^(?:book:hermetica|book:barddas|book:kybalion|book:gita|book:dhammapada|book:tao)$/.test(id)) return true;
  if (FRONT.test(String(chunk?.ref || "").replace(/,? part \d+.*$/, ""))) return false;
  // The editors' voice is read in the two books printed with long editorial matter.
  if (/^(?:book:hermetica|book:barddas)$/.test(id) && EDITOR.test(raw)) return false;
  // v5: Mead's footnotes ("2 The idea of the Logos was ...": a note number, no full stop) and his own
  // essays around the sermons (scholars, schools, "may be seen", "I have added").
  if (id === "book:hermetica" && (/^\s*\d{1,2}\s+[A-Z]/.test(String(raw || "")) || MEAD.test(raw))) return false;
  const words = String(raw || "").split(/[^A-Za-z']+/).filter(Boolean);
  if (words.length >= 16 && words.filter((w) => ENGLISH.test(w)).length / words.length < 0.12) return false;
  return true;
}

export function candidatesFor(source, focus, { queryVector = null, scripture = null, k = EVIDENCE.candidates, speakers = null } = {}) {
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
  // Speaker: passages where the person asked about speaks or is named come first; another speaker's go down.
  const labels = speakers?.length ? speakerLabels(source) : null;
  const said = (c) => {
    if (!labels) return 0;
    const lab = labels.get(c.chunk.id);
    const names = speakers.map((x) => x.name.toLowerCase());
    if (names.some((n) => c.span.raw.toLowerCase().includes(n))) return 0.35;
    if (lab && names.includes(lab.toLowerCase())) return 0.35;
    if (lab && labels.size) return -0.15;
    return 0;
  };
  for (const [key, c] of found) if (APPARATUS.test(c.span.raw) || !isPrimary(source, c.chunk, c.span.raw)) found.delete(key);
  const list = [...found.values()].map((c) => ({ ...c, spk: said(c), pre: c.cov + 0.15 * Math.min(1, c.rel) + Math.min(1, c.bm25 / 15) * 0.4 + (c.cos != null ? c.cos : 0) + said(c) }));
  list.sort((a, b) => b.pre - a.pre || a.span.raw.length - b.span.raw.length);
  // v5: the passages nearest in meaning always reach scoring, even when many share a word and they
  // share none ("the result of what we have thought" for "the mind as the source of what we are").
  const top = list.slice(0, k);
  const dense = list.filter((c) => c.cos != null && !top.includes(c)).sort((a, b) => b.cos - a.cos).slice(0, 3);
  return [...top, ...dense].map((c) => item(source, c.chunk, c.span, { cov: c.cov, rel: c.rel, bm25: c.bm25, cos: c.cos, exact: false, spk: c.spk || 0, speaker: labels?.get(c.chunk.id) || null }));
}

/** Final score with meaning when available; null when the sentence is not on topic. */
export function scoreCandidate(c, passageVector, queryVector, { dense = true } = {}) {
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
    // v5: a passage that answers in other words ("a soft answer turneth away wrath", "no thought for the
    // morrow") is taken on meaning alone when it is this close to the part's own subject.
    if (!lex && !(c.rel && cos >= EVIDENCE.strongCos) && !(dense && cos >= EVIDENCE.denseCos)) return null;
    // v5: meaning weighs more than shared words, so a verse that only shares a word ranks below the
    // one that answers.
    return { cos, score: 0.35 * lex + 0.1 * Math.min(1, (c.bm25 || 0) / 15) + 0.55 * Math.max(0, Math.min(1, (cos - 0.5) / 0.35)) };
  }
  if (lex < 0.5) return null;
  return { cos: null, score: 0.75 * lex + 0.25 * Math.min(1, (c.bm25 || 0) / 15) };
}

/**
 * Phase 1: candidates for every (intent, target). Returns { slots, missing, needVectors: [text] }.
 * slots: [{ intent, target, candidates }]. intentVectors[i]: the meaning vector of that clause (or null).
 */
export function gatherCandidates(plan, lib, { queryVector = null, intentVectors = null, themeVectors = null } = {}) {
  const { targets, missing } = resolveTargets(plan, lib);
  const slots = [];
  const exactDone = new Map();
  const seenMissing = new Set(missing.map((m) => `${m.catalog?.id}|${m.ref || ""}`));
  const addMissing = (m) => {
    const k = `${m.catalog?.id}|${m.ref || ""}`;
    if (!seenMissing.has(k)) { seenMissing.add(k); missing.push(m); }
  };
  plan.intents.forEach((intent, ii) => {
    const qvFor = (cid) => themeVectors?.[ii]?.[cid] || intentVectors?.[ii] || queryVector;
    const qv = intentVectors?.[ii] || queryVector;
    for (const target of targets) {
      const cid = target.catalog?.id;
      if (plan.scope === "named" && !intent.sources.includes(cid)) continue;
      const focus = (intent.focusBy && cid && intent.focusBy[cid]) || intent.focus;
      const myRefs = (intent.refs || []).filter((r) => r.sourceId === cid);
      if (myRefs.length) {
        const ev = [];
        for (const r of myRefs) {
          const key = `${cid}|${JSON.stringify(r.ref)}`;
          let got = exactDone.get(key);
          if (!got) { got = exactRefEvidence(target, r.ref, focus, lib); exactDone.set(key, got); }
          if (got.missing) addMissing(got.missing);
          else for (const e of got.evidence) if (!ev.some((x) => x.id === e.id)) ev.push(e);
        }
        if (ev.length) slots.push({ intent: ii, target, candidates: ev, exact: true });
        else slots.push({ intent: ii, target, candidates: [], exact: true });
        continue;
      }
      // The book a quoted line was found in: that very passage first.
      if (target.lineChunk && target.catalog?.kind === "quote") {
        const chunk = target.lineChunk;
        const want = String(target.catalog.line).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const spans = unitSpans(chunk, { verse: target.source.kind === "verses" });
        const span = spans.find((x) => x.raw.toLowerCase().replace(/[^a-z0-9]+/g, " ").includes(want.split(" ").slice(0, 4).join(" "))) || spans[0] || { start: 0, end: chunk.text.length, raw: chunk.text };
        const lineItem = item(target.source, chunk, span, { exact: true, cov: 1, cos: null, score: 2, claim: readClaim(span.raw), line: true });
        const more = candidatesFor(target.source, focus, { queryVector: qvFor(cid), scripture: lib?.scripture, k: 4, speakers: intent.speakers }).filter((c) => c.id !== lineItem.id);
        slots.push({ intent: ii, target, candidates: [lineItem], exact: true });
        if (more.length && intent.lines?.length === 0) slots.push({ intent: ii, target, candidates: more, exact: false, side: "both" });
        continue;
      }
      const deep = ((intent.kind === "conflict" || intent.kind === "agree") && plan.sources.length <= 1) || intent.against != null;
      const candidates = candidatesFor(target.source, focus, { queryVector: qvFor(cid), scripture: lib?.scripture, k: deep ? 14 : EVIDENCE.candidates, speakers: intent.speakers });
      slots.push({ intent: ii, target, candidates, exact: false, side: "both", deep });
      // Two ideas: each one on its own too, so a link through a third idea can be found in what is read.
      if (intent.pair) {
        for (const [side, f] of [["a", intent.pair[0]], ["b", intent.pair[1]]]) {
          const own = candidatesFor(target.source, f, { queryVector: qvFor(cid), scripture: lib?.scripture, k: 5 });
          slots.push({ intent: ii, target, candidates: own, exact: false, side });
        }
      }
    }
  });
  const needVectors = [...new Set(slots.flatMap((s) => s.candidates.filter((c) => c.cos == null && !c.exact).map((c) => c.text)))];
  return { slots, missing, needVectors, intentVectors, themeVectors };
}

const OLD_RULE = /\b(?:ye have heard|it hath been said|it was said|said by them of old|of old time|in times past|formerly)\b/i;
const NEW_RULE = /^\s*(?:but|and)\s+(?:i say unto you|i tell you|now)\b|^\s*(?:nevertheless|however|but now|but verily)\b/i;
const indexCache = new WeakMap();
function neighbourOf(source, c) {
  let m = indexCache.get(source);
  if (!m) { m = new Map(source.chunks.map((x, i) => [x.id, i])); indexCache.set(source, m); }
  const i = m.get(c.chunkId);
  if (i == null) return null;
  let other = null;
  if (OLD_RULE.test(c.text) && source.chunks[i + 1] && NEW_RULE.test(source.chunks[i + 1].text)) other = source.chunks[i + 1];
  else if (NEW_RULE.test(c.text) && source.chunks[i - 1] && OLD_RULE.test(source.chunks[i - 1].text)) other = source.chunks[i - 1];
  if (!other) return null;
  const span = { start: 0, end: other.text.length, raw: other.text };
  return item(source, other, span, { cov: c.cov, cos: c.cos, score: c.score * 0.95, exact: false, context: true, claim: readClaim(other.text) });
}

// Word pairs of the question ("overcoming evil", "evil with good" -> overcom|evil, evil|good): a
// sentence that keeps the question's own wording in order is preferred among equally covering ones.
const crude = (w) => w.replace(/(?:ing|ed|eth|es|s|e)$/, "");
function pairsOf(text) {
  const st = contentStems(String(text || "")).map(crude);
  const out = new Set();
  for (let i = 0; i + 1 < st.length; i += 1) out.add(`${st[i]}|${st[i + 1]}`);
  return out;
}

/** Phase 2: the evidence kept per slot after meaning scores, best first, each verified. */
export function selectEvidence(gathered, { queryVector = null, passageVector = null, plan } = {}) {
  const kept = [];
  const qPairs = pairsOf(plan?.question);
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
      // Meaning alone admits a passage only in a source the question names, never across the library.
      const s = scoreCandidate(c, passageVector, gathered.themeVectors?.[slot.intent]?.[slot.target.catalog?.id] || gathered.intentVectors?.[slot.intent] || queryVector, { dense: plan?.scope !== "library" });
      if (s && c.spk) s.score += c.spk * 0.5;
      if (!s) continue;
      if (qPairs.size) {
        let hit = 0;
        for (const p of pairsOf(c.raw)) if (qPairs.has(p)) hit += 1;
        s.score += Math.min(0.3, 0.12 * hit);
      }
      // A question asking whether sources agree: a sentence that plainly takes a side on the subject helps.
      const it = plan?.intents?.[slot.intent];
      if (it && /^(?:agree|conflict|compare)$/.test(it.kind) && (it.focusBy?.[slot.target.source.id] || it.focus || []).some((t) => stanceOn(c.raw, t).pol)) s.score += 0.1;
      scored.push({ ...c, ...s, claim: readClaim(c.raw) });
    }
    // v5: a passage clearly closer in meaning to the part's subject than every passage that only
    // shares its words is the one that answers it: it goes first.
    const lexCos = Math.max(-1, ...scored.filter((c) => c.cov > 0 && c.cos != null).map((c) => c.cos));
    if (lexCos > -1) for (const c of scored) if (c.cos != null && c.cos >= lexCos + 0.06) c.score += 0.25;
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
    // A rule and its reversal sit in neighbouring verses ("Ye have heard that it hath been said ..." /
    // "But I say unto you ..."): when one is chosen, the other comes with it, so both can be read.
    const intent = plan?.intents?.[slot.intent];
    if (slot.target.source.kind === "verses" && intent && (intent.against != null || /^(?:conflict|agree|compare)$/.test(intent.kind) || plan.intents.some((x) => x.against === slot.intent))) {
      for (const c of [...chosen]) {
        const near = neighbourOf(slot.target.source, c);
        if (near && !chosen.some((x) => x.chunkId === near.chunkId)) chosen.push(near);
      }
    }
    // Nothing on every asked word together in a book the question names: look again for each word on
    // its own, the first (main) word first, before the book is reported as having nothing.
    const focusHere = (intent?.focusBy?.[slot.target.catalog?.id] || intent?.focus || []);
    // Only where the book is weighed against another, and not for one name said in several words
    // ("stock market investing" is not "stock"); a sentence the meaning model reads as off topic is not kept.
    const q = String(plan?.question || "").toLowerCase();
    const compound = focusHere.some((a, i) => focusHere.some((b, j) => i !== j && !/(?:ed|en)$/.test(b) && new RegExp(`\\b${crude(a)}[a-z']*\\s+${crude(b)}`).test(q)));
    const weighed = (intent?.sources || []).length >= 2 || (plan?.intents || []).length >= 2;
    // v6: also for one book asked about two or more words ("is laziness condemned"): the book is searched
    // for each word before a "couldn't find" line is written for it.
    if (!chosen.length && plan?.scope !== "library" && focusHere.length >= 2 && !compound && (weighed || (plan?.sources || []).length === 1) && (!slot.side || slot.side === "both")) {
      for (const t of focusHere) {
        const again = candidatesFor(slot.target.source, [t], { k: 4 }).filter((c) => c.verified && (c.cov >= 1 || namesSubject(c.raw, [t], null)));
        const sided = intent && /^(?:agree|conflict|compare)$/.test(intent.kind);
        const best = again.map((c) => ({ c, s: scoreCandidate(c, passageVector, gathered.themeVectors?.[slot.intent]?.[slot.target.catalog?.id] || gathered.intentVectors?.[slot.intent] || queryVector) })).filter((x) => x.s)
          .filter((x) => x.s.cos == null || x.s.cos >= EVIDENCE.minCos)
          .map((x) => (sided && stanceOn(x.c.raw, t).pol ? { ...x, s: { ...x.s, score: x.s.score + 0.1 } } : x)).sort((a, b) => b.s.score - a.s.score)[0];
        if (best) { chosen.push({ ...best.c, ...best.s, cov: 0.5, score: best.s.score * 0.8, loose: true, claim: readClaim(best.c.raw) }); break; }
      }
    }
    // Still nothing in a book the question names: the sentence of that book nearest in meaning, when
    // the meaning model reads it as clearly on topic, is quoted (marked as loosely on topic) instead.
    if (!chosen.length && plan?.scope !== "library" && (!slot.side || slot.side === "both")) {
      // v5: and it names the subject (the word, its family or a dictionary synonym): a sentence that is
      // only near in meaning ("calamity" for "storms") is filler, so the book gets a "couldn't find" line.
      const near = slot.candidates.filter((c) => c.verified && c.cos != null && c.cos >= EVIDENCE.fallbackCos && namesSubject(c.raw, focusHere, c.cos)).sort((a, b) => b.cos - a.cos)[0];
      if (near) chosen.push({ ...near, cos: near.cos, score: 0.35 * near.cos, loose: true, claim: readClaim(near.raw) });
    }
    // v5 relevance floor: in a book the question names, a quote that does not name the subject and
    // that the meaning model does not read as clearly on topic is filler; it is dropped, and a book
    // left with nothing gets the "couldn't find" line.
    // At library scope (no book named), one passing shared word is not enough ("train" for "how
    // vaccines train the immune system"): a quote must cover half the asked words or be close in meaning.
    if (plan?.scope === "library" && focusHere.length >= 3) {
      for (let i = chosen.length - 1; i >= 0; i--) {
        const c = chosen[i];
        if (c.exact || c.byRef || (c.cov ?? 1) >= 0.5 || (c.cos != null && c.cos >= EVIDENCE.denseCos)) continue;
        chosen.splice(i, 1);
      }
    }
    // v6: per source, a passage that names the subject outranks one that reaches it only by a
    // dictionary synonym or by meaning: when the source has one, the others (not asked places, not
    // clearly on topic by meaning) are left out, so a side verse or filler is not quoted beside it.
    if (plan?.scope !== "library" && focusHere.length && !(intent?.lines?.length)) {
      const strict = (c) => namesSubject(c.raw, focusHere, null);
      if (chosen.some((c) => !c.exact && strict(c))) {
        for (let i = chosen.length - 1; i >= 0; i--) {
          const c = chosen[i];
          if (c.exact || c.byRef || strict(c) || (c.cos != null && c.cos >= EVIDENCE.denseCos)) continue;
          chosen.splice(i, 1);
        }
      }
    }
    if (plan?.scope !== "library" && focusHere.length && !(intent?.lines?.length)) {
      for (let i = chosen.length - 1; i >= 0; i--) {
        const c = chosen[i];
        if (c.exact || c.byRef) continue;
        if (namesSubject(c.raw, focusHere, c.cos) || (c.cos != null && c.cos >= EVIDENCE.denseCos)) continue;
        chosen.splice(i, 1);
      }
    }
    // v7: a book whose teaching was stated in the user's words ("not to force outcomes") may
    // word it differently ("doing nothing"). When nothing names the theme's words, the nearest
    // passage in meaning of that stated theme is quoted if it is clearly on topic.
    const themeKey = intent?.themeOf && (slot.target.catalog?.id || slot.target.source?.id);
    if (!chosen.length && themeKey && intent.themeOf[themeKey] && (!slot.side || slot.side === "both")) {
      const tv = gathered.themeVectors?.[slot.intent]?.[themeKey] || gathered.intentVectors?.[slot.intent] || queryVector;
      const ranked = slot.candidates.filter((c) => c.verified && c.cos != null && c.cos >= 0.60).map((c) => {
        const s = scoreCandidate(c, passageVector, tv, { dense: true });
        return s ? { c, s } : null;
      }).filter(Boolean).sort((a, b) => b.s.score - a.s.score);
      const best = ranked[0];
      if (best) chosen.push({ ...best.c, ...best.s, claim: readClaim(best.c.raw) });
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
