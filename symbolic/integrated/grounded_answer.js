// Yehsa's integrated answer: one message, built from what the phone has already indexed.
//
//   1. The core answer (field note, scripture match, document answer) is shown first and is never
//      changed. It is the "first useful answer" and costs nothing extra.
//   2. In the same message, Yehsa adds up to two short passages from *other* books on the phone that
//      say something about the same question, found with the word index (BM25 over the library) and,
//      for scripture, the meaning index (the bundled bge-small int8 vectors). Each passage is quoted
//      word for word and checked against the library text before it is shown.
//   3. Quotes and Yehsa's own words stay apart: passages are in quote marks with "Title, page N"; the
//      only words Yehsa adds are the fixed lead-in.
//
// No model generates text here. Pure and offline: no storage, no network, no clock. Never on
// getMappedAction's path; Ask calls it after the core answer is ready.
import { splitSentences } from "../web/answer_builder.js";
import { STOP, stem, terms } from "../reasoning/bm25.js";
import { indexOf, retrieve } from "../reasoning/doc_reasoner.js";
import { ASK_WORDS } from "../reasoning/question_parts.js";
import { cleanQuote } from "../reasoning/quote_clean.js";
import { scoreAll, topK } from "../meaning/int8_index.js";
import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { namedBook } from "../spiritual_quote.js";

export const GROUNDED_VERSION = "g1";

// Core answers that must stay exactly as they are: rules, numbers, safety, live services.
const SKIP_KINDS = new Set(["herbology", "calculator", "weather", "about", "capabilities", "compound", "trip", "medical", "emergency", "safety", "first-aid", "firstaid", "dose", "plant", "mushroom", "edibility", "section", "page", "library"]);
const URGENT = /\b(?:bleed\w*|not breathing|unconscious|overdose|poison\w*|seiz\w*|chok\w*|heart attack|stroke|anaphyla\w*|sos|911|112|suicid\w*|mg|dose|dosage)\b/i;
// Lines that are not prose: headings, colophons, page furniture.
const FURNITURE = /^(?:here endeth|chapter\b|book\b|part\b|section\b|contents|index|figure|table|page\b|\d+\s*$)|\b(?:project gutenberg|copyright|all rights reserved|isbn)\b/i;

export const LIMITS = Object.freeze({
  quotes: 2,           // passages added under the core answer
  quoteChars: 260,     // longest passage shown
  minQuoteChars: 50,
  minVectorScore: 0.66, // bge-small cosine for a scripture passage to count as on-topic
  minCoverage: 0.5,     // share of the question's subject words a passage must contain
  minSentenceScore: 0.71, // bge-small cosine between the question and a library sentence (R16: 0.70 let a 0.70x off-topic desert-radio line through)
  perSource: 4           // word-index sentences per book checked by meaning
});

// Which books an ordinary question may draw on, by what the core answer is about.
const FIELD_KINDS = new Set(["survival", "herbology", "dictionary", "hunting", "navigation", "weather-lore", "tools", "general"]);
export function sourceDomain(source) {
  const id = String(source?.id || "");
  if (id.startsWith("atp:")) return "field";
  if (id === "book:us-constitution") return "law";
  if (id.startsWith("doc:")) return "document";
  return "history";
}

/** The subject words of a question (stemmed), without ask words ("what does ... say about"). */
export function subjectWords(question) {
  const seen = new Set();
  const named = new Set();
  const q = String(question || "").toLowerCase();
  for (const entry of [...BUNDLED_BOOKS, ...MANUALS]) {
    for (const a of entry.aliases || []) if (q.includes(a)) for (const t of terms(a)) named.add(t);
  }
  const out = [];
  for (const t of terms(question)) {
    if (ASK_WORDS.has(t) || STOP.has(t) || seen.has(t) || named.has(t)) continue;
    if (/^(?:tell|say|says|said|mean|means|teach|teache|teaching|book|books|text|texts|scripture|library|phone|yehsa|need|want|best|good|way|use|build|make|start|find|stay|keep|get|create|put|take|without)$/.test(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function norm(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

/** True when `quote` appears word for word (spaces aside) in `text`. */
export function verbatimIn(quote, text) {
  const q = norm(quote);
  return q.length > 0 && norm(text).includes(q);
}

function prose(sentence) {
  const s = norm(sentence);
  if (s.length < LIMITS.minQuoteChars || s.length > LIMITS.quoteChars) return false;
  if (FURNITURE.test(s)) return false;
  if (/[{}<>|\\_*]/.test(s)) return false;
  const words = s.split(" ");
  if (words.length < 8) return false;
  const caps = words.filter((w) => /^[A-Z]{3,}/.test(w)).length;
  return caps / words.length < 0.25;
}

// A subject word counts when the passage has it or a form of it ("signal" ~ "signaling",
// "forgiveness" ~ "forgive"): same first six letters (or the whole word when shorter).
function root(term) {
  return term.length <= 6 ? term : term.slice(0, 6);
}

function coverage(text, wanted) {
  if (!wanted.length) return 0;
  const have = terms(text);
  return wanted.filter((t) => {
    const r = root(t);
    return have.some((w) => w === t || (r.length >= 4 && w.startsWith(r)));
  }).length / wanted.length;
}

/** The book a question names ("what does the tao say", "in the survival manual"), as a title test, or null. */
export function namedTitle(question) {
  const q = String(question || "").toLowerCase();
  const scripture = namedBook(q);
  for (const entry of [...BUNDLED_BOOKS, ...MANUALS]) {
    const alias = (entry.aliases || []).find((a) => new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(q));
    if (alias) {
      const word = entry.title.split(/[ (]/)[0].toLowerCase();
      return (title) => {
        const t = String(title || "").toLowerCase();
        return t === entry.title.toLowerCase() || (scripture ? scripture[1].test(title) : false) || t.startsWith(word) && word.length > 3;
      };
    }
  }
  if (scripture) return (title) => scripture[1].test(String(title || ""));
  return null;
}

function sameSource(a, b) {
  const x = String(a || "").toLowerCase();
  const y = String(b || "").toLowerCase();
  return Boolean(x && y && (x.includes(y) || y.includes(x)));
}

/** "find north without a compass": the things the person does not have ("compass"). */
export function withoutWords(question) {
  const out = [];
  for (const m of String(question || "").toLowerCase().matchAll(/\b(?:without|no|lost (?:my|the|a)|don't have (?:a|an|any)?|do not have (?:a|an|any)?)\s+(?:a |an |any |my |the )?([a-z]+)/g)) {
    out.push(...terms(m[1]));
  }
  return out;
}

// A passage about the very thing the person lacks ("line up the compass arrow") does not help.
function absentHit(text, absent) {
  if (!absent.length) return false;
  const have = new Set(terms(text));
  return absent.some((t) => have.has(t)) && !/\bwithout\b|\bno\b/i.test(text);
}

/** A manual's paragraph number ("6-38") that the sentence sits under, or null. */
export function paragraphNumber(chunkText, sentence) {
  const text = norm(chunkText);
  const at = text.indexOf(norm(sentence).slice(0, 40));
  if (at < 0) return null;
  const before = text.slice(0, at + 12);
  let last = null;
  for (const m of before.matchAll(/(?:^|\s)(\d{1,2}-\d{1,3})\.\s/g)) last = m[1];
  return last;
}

/** Whether the integrated layer adds library passages to this core answer. */
export function groundedEligible(question, core) {
  const q = String(question || "");
  if (!q.trim() || URGENT.test(q)) return { ok: false, reason: "urgent" };
  if (core?.emergency) return { ok: false, reason: "emergency" };
  const kind = String(core?.kind || "").toLowerCase();
  if (SKIP_KINDS.has(kind)) return { ok: false, reason: `kind:${kind}` };
  if (core?.settled && core?.answered && kind !== "survival" && kind !== "spiritual") return { ok: false, reason: "settled" };
  if (/contradicts that premise|last resort|do not rub|not drinking water/i.test(core?.text || "")) return { ok: false, reason: "safety-note" };
  if (subjectWords(q).length === 0) return { ok: false, reason: "no-subject" };
  return { ok: true };
}

/**
 * Best quotable sentence per library source for the question (word index), each verified against
 * the chunk it came from. sources: [{ id, title, pageKind, readerId, chunks }] (reasoning/sources.js).
 */
export function libraryCandidates(question, sources, { exclude = [], perSource = LIMITS.perSource, named = namedTitle(question), domains = null } = {}) {
  const absent = withoutWords(question);
  const wanted = subjectWords(question).filter((t) => !absent.includes(t));
  if (!wanted.length) return [];
  const out = [];
  for (const source of sources || []) {
    if (!source?.chunks?.length) continue;
    if (named ? !named(source.title) : exclude.some((x) => sameSource(source.title, x) || source.id === x)) continue;
    if (!named && domains && !domains.has(sourceDomain(source))) continue;
    const hits = retrieve(source, wanted, { k: 4 });
    const picked = [];
    for (const hit of hits) {
      for (const raw of splitSentences(hit.chunk.text)) {
        if (!prose(raw) || absentHit(raw, absent)) continue;
        const cov = coverage(raw, wanted);
        if (cov < LIMITS.minCoverage) continue;
        const text = cleanQuote(raw).replace(/^\d{1,2}-\d{1,3}\.\s+/, "");
        picked.push({ text, raw: norm(raw), cov, bm25: hit.score, page: hit.chunk.page, chunk: hit.chunk, source, para: paragraphNumber(hit.chunk.text, raw) });
      }
    }
    picked.sort((a, b) => b.cov - a.cov || b.bm25 - a.bm25 || Math.abs(a.text.length - 160) - Math.abs(b.text.length - 160));
    for (const p of picked.slice(0, perSource)) {
      if (!verbatimIn(p.raw, p.chunk.text)) continue;
      out.push({
        text: p.text,
        title: p.source.title,
        where: `${p.source.pageKind && p.source.pageKind !== "page" ? p.source.pageKind : "page"} ${p.page}${p.para ? `, para ${p.para}` : ""}`,
        readerId: p.source.readerId || null,
        page: p.page,
        score: p.cov + Math.min(p.bm25, 30) / 60,
        via: "word index",
        cov: p.cov,
        verified: true
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Best passage per scripture book by meaning (the bundled int8 index), one per book, verified
 * against the indexed passage text. scripture: { index, passages } as in meaning contexts.
 */
export function scriptureCandidates(question, scripture, queryVector, { exclude = [], books = 3, named = namedTitle(question) } = {}) {
  if (!scripture?.index || !Array.isArray(scripture.passages) || !queryVector) return [];
  if (scripture.index.rows !== scripture.passages.length) return [];
  const absent = withoutWords(question);
  const wanted = subjectWords(question).filter((t) => !absent.includes(t));
  const scores = scoreAll(scripture.index, queryVector, named ? (row) => named(scripture.passages[row]?.title) : null);
  const top = topK(scores, named ? 40 : 160)
    .map(({ row, score }) => ({ row, score: score + 0.05 * coverage(scripture.passages[row]?.text || "", wanted) }))
    .sort((a, b) => b.score - a.score);
  const best = new Map();
  for (const { row, score } of top) {
    if (score < (named ? LIMITS.minVectorScore - 0.06 : LIMITS.minVectorScore)) continue;
    const p = scripture.passages[row];
    if (!p?.text || !prose(p.text)) continue;
    if (named && !named(p.title)) continue;
    if (exclude.some((x) => x && (norm(p.text) === norm(x) || norm(x).includes(norm(p.text)) || (!named && sameSource(p.title, x))))) continue;
    // A meaning match must still share most subject words, so a near-miss verse is not quoted.
    if (wanted.length && coverage(p.text, wanted) < (named ? 1 : 0.5)) continue;
    if (absentHit(p.text, absent)) continue;
    const key = named ? `${p.title}#${best.size}` : p.title;
    if (!best.has(key)) best.set(key, { p, score });
    if (named && best.size >= 1) break;
  }
  return [...best.values()].slice(0, books).map(({ p, score }) => ({
    text: cleanQuote(p.text),
    title: p.title,
    where: p.ref,
    readerId: null,
    page: null,
    score,
    via: "meaning index",
    verified: verbatimIn(p.text, p.text)
  }));
}

function quoteLine(q) {
  return `• "${q.text}" (${q.title}, ${q.where})`;
}

/**
 * Step 1 (sync, a few ms): what the core answer is, whether to add anything, and the candidate
 * passages. The caller then embeds candidates[].text that need it (Ask already has the embedder
 * loaded for the question) and calls composeGrounded with passageVector.
 */
export function groundedCandidates(question, core, { sources = [], scripture = null, queryVector = null, limit = LIMITS.quotes } = {}) {
  const lead = core?.answered !== false && core?.text ? String(core.text) : null;
  const gate = groundedEligible(question, core);
  if (!gate.ok) return { lead, gate, candidates: [] };
  const exclude = [core?.source, ...(core?.hits || []).map((h) => h?.title), ...(core?.hits || []).map((h) => h?.text)].filter(Boolean);
  const kind = String(core?.kind || "");
  const spiritual = kind === "spiritual";
  const domains = !lead ? null : FIELD_KINDS.has(kind) ? new Set(["field", "document"]) : spiritual ? new Set(["document"]) : null;
  const candidates = [
    ...(spiritual ? scriptureCandidates(question, scripture, queryVector, { exclude, books: limit + 1 }) : []),
    ...libraryCandidates(question, sources, { exclude, domains })
  ];
  return { lead, gate, candidates };
}

/**
 * The integrated answer. core: Ask's result ({ text, kind, source, hits, ... }) or null.
 * passageVector(text) -> unit vector or null (from the meaning cache). Without it, word-index
 * passages need every subject word. Returns { text, quotes, lead, added, reason }: text is the
 * whole message, the core answer unchanged, then the library passages.
 */
export function composeGrounded(question, core, { sources = [], scripture = null, queryVector = null, passageVector = null, candidates = null, limit = LIMITS.quotes } = {}) {
  const step = candidates ? { lead: core?.answered !== false && core?.text ? String(core.text) : null, gate: groundedEligible(question, core), candidates } : groundedCandidates(question, core, { sources, scripture, queryVector, limit });
  const { lead, gate } = step;
  if (!gate.ok) return { text: lead, quotes: [], lead, added: 0, reason: gate.reason };
  const scored = [];
  for (const c of step.candidates) {
    if (c.via !== "word index") {
      scored.push(c);
      continue;
    }
    const v = queryVector && typeof passageVector === "function" ? passageVector(c.text) : null;
    if (v) {
      const cos = dotVec(queryVector, v);
      if (cos >= LIMITS.minSentenceScore) scored.push({ ...c, score: cos + 0.04 * c.cov, cos });
    } else if (c.cov >= 1) {
      scored.push({ ...c, score: 0.6 + 0.04 * c.cov });
    }
  }
  const named = namedTitle(question);
  const seen = new Set();
  const quotes = [];
  for (const q of scored.sort((a, b) => b.score - a.score)) {
    if (!q.verified || (seen.has(q.title) && !named)) continue;
    if (lead && norm(lead).includes(norm(q.text))) continue;
    if (quotes.some((x) => norm(x.text) === norm(q.text))) continue;
    seen.add(q.title);
    quotes.push(q);
    if (quotes.length >= limit) break;
  }
  if (!quotes.length) return { text: lead, quotes: [], lead, added: 0, reason: "nothing-on-topic" };
  const header = lead ? "Also in your library:" : "Not in my field notes, but your library has this (quoted as written):";
  const text = [lead, `${header}\n${quotes.map(quoteLine).join("\n")}`].filter(Boolean).join("\n\n");
  return { text, quotes, lead, added: quotes.length, reason: "ok" };
}

function dotVec(a, b) {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) sum += a[i] * b[i];
  return sum;
}

/** Every quote in a composed answer, checked against the given library (for tests and the bench). */
export function verifyQuotes(quotes, { sources = [], scripture = null } = {}) {
  return (quotes || []).map((q) => {
    if (q.via === "meaning index") {
      const ok = Boolean(scripture?.passages?.some((p) => p.title === q.title && p.ref === q.where && norm(cleanQuote(p.text)) === norm(q.text)));
      return { ...q, ok };
    }
    const source = sources.find((s) => s.title === q.title);
    const chunk = source?.chunks?.find((c) => c.page === q.page && verbatimIn(q.text, cleanQuote(c.text)));
    return { ...q, ok: Boolean(chunk) };
  });
}

export { stem };
