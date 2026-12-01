// Multi-book comparison and conversation-context policy for Ask.
// When a question names or implies several sources ("compare the Tao Te Ching and the Gita
// on virtue"), each source is retrieved on its own. A quoted passage is returned for each
// one that is on this phone, or the reply says which source could not be retrieved.
// Quotations (with citation) are kept apart from Yehsa's interpretation.
// Exact chapter / verse / paragraph lookup stays with exactVerse in spiritual_quote.js;
// this module only narrows the passages or document chunks and, when there is no exact
// reference for that source, asks the existing quote path for the topic.
// Never on getMappedAction's path. Offline only.
import { queryTokens } from "../book_search.js";
import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { BOOK_TITLE_WORDS, scriptureContext } from "../scripture_guard.js";
import { exactVerse, quoteSpiritual } from "../spiritual_quote.js";
import { findQuotes } from "./doc_reasoner.js";
import { quoted } from "./quote_clean.js";
import { wordIs } from "../reason/stance.js";
import { contentStems } from "../reason/claims.js";

const COMPARE_CUE = /\b(?:compar(?:e|ing|ison|ed)|contrast(?:ed|ing)?|versus|\bvs\.?\b|side by side|both (?:texts?|books?|sources?)|each (?:text|book|source))\b/i;
const SAY_ABOUT = /\bwhat (?:do|does|did)\b[\s\S]{0,100}\b(?:say|teach|tell|write|mention|cover)\b[\s\S]{0,50}\b(?:about|on|regarding)\b/i;
const AND_ON = /\b(?:and|or|vs\.?|versus)\b[\s\S]{0,60}\b(?:on|about|regarding|concerning)\b/i;
const FOLLOW_GLUE = /^(?:and|also|what about|how about|for|about)\b/i;
const EXACT_REF = /\b(?:chapter|chapters|verse|verses|stanza|stanzas|paragraph|paragraphs|page)\s+\d|\b\d{1,3}:\d{1,3}\b/i;
const FRAME = new Set(("compare comparing comparison contrast contrasted contrasting versus vs side both each text texts book books source sources what does do did say says teach tell write mention cover about on regarding concerning the a an and or of from with between please yehsa quote quotes quoted passage passages line lines that this them it").split(" "));

// Bible books whose names are ordinary words too. Only counted as a source when the
// question is plainly comparing texts, or already has scripture context.
const BIBLE_BOOKS = [
  ["genesis", "Genesis", ["genesis"]],
  ["exodus", "Exodus", ["exodus"]],
  ["psalm", "Psalms", ["psalms", "psalm"]],
  ["matthew", "Matthew", ["matthew"]],
  ["mark", "Mark", ["gospel of mark"]],
  ["luke", "Luke", ["luke"]],
  ["john", "John", ["gospel of john"]],
  ["isaiah", "Isaiah", ["isaiah"]],
  ["proverbs", "Proverbs", ["proverbs"]],
  ["romans", "Romans", ["to the romans", "romans"]],
  ["acts", "Acts", ["acts of the apostles"]],
  ["corinthians", "Corinthians", ["corinthians"]],
  ["galatians", "Galatians", ["galatians"]],
  ["ephesians", "Ephesians", ["ephesians"]],
  ["hebrews", "Hebrews", ["hebrews"]],
  ["revelation", "Revelation", ["revelation"]]
];

const SPIRITUAL_IDS = new Set([
  "book:tao", "book:gita", "book:dhammapada", "book:kybalion", "book:hermetica",
  "book:barddas", "book:kjv"
]);

function escapeRe(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uniqueNames(list) {
  const out = [];
  const seen = new Set();
  for (const n of list) {
    const k = String(n || "").trim();
    if (!k) continue;
    const id = k.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(k);
  }
  return out;
}

function patternOf(aliases) {
  const parts = uniqueNames(aliases).sort((a, b) => b.length - a.length).map(escapeRe);
  return parts.length ? new RegExp(`(?:${parts.join("|")})`, "i") : /$^/;
}

function fromEntry(entry, { ambiguous = false, spiritual = false } = {}) {
  if (!entry?.id || !entry.title) return null;
  const aliases = uniqueNames([entry.title, ...(entry.aliases || [])]);
  if (!aliases.length) return null;
  return {
    id: entry.id,
    title: entry.title,
    aliases,
    kind: entry.kind || "book",
    docId: entry.docId || null,
    readerId: entry.id,
    pattern: patternOf(aliases),
    ambiguous,
    spiritual: spiritual || SPIRITUAL_IDS.has(entry.id) || String(entry.id).startsWith("scripture:")
  };
}

/** The catalog of sources a question can name: bundled books, manuals, saved entries, Bible books. */
export function sourceCatalog({ entries = [] } = {}) {
  const out = [];
  const seen = new Set();
  const add = (src) => {
    if (!src || seen.has(src.id)) return;
    seen.add(src.id);
    out.push(src);
  };
  for (const b of BUNDLED_BOOKS) add(fromEntry({ ...b, kind: "book" }, { spiritual: SPIRITUAL_IDS.has(b.id) }));
  for (const m of MANUALS) add(fromEntry({ ...m, kind: "manual" }));
  for (const e of entries || []) add(fromEntry(e));
  for (const [id, title, aliases] of BIBLE_BOOKS) {
    add(fromEntry({ id: `scripture:${id}`, title, aliases, kind: "scripture" }, { ambiguous: BOOK_TITLE_WORDS.has(id) || BOOK_TITLE_WORDS.has(title.toLowerCase()), spiritual: true }));
  }
  return out;
}

/** Sources named in the text, longest alias first, no overlapping matches. */
export function namedSources(text, { entries = [], includeAmbiguous = false } = {}) {
  const catalog = sourceCatalog({ entries });
  let remain = String(text || "");
  const found = [];
  const used = new Set();
  const aliases = [];
  for (const src of catalog) {
    for (const alias of src.aliases) aliases.push({ src, alias, len: alias.length });
  }
  aliases.sort((a, b) => b.len - a.len || a.alias.localeCompare(b.alias));
  for (const { src, alias } of aliases) {
    if (used.has(src.id)) continue;
    if (src.ambiguous && !includeAmbiguous) continue;
    const re = new RegExp(`\\b${escapeRe(alias)}\\b`, "i");
    if (!re.test(remain)) continue;
    found.push(src);
    used.add(src.id);
    remain = remain.replace(re, " ");
  }
  return found;
}

function stripSources(text, sources) {
  let t = String(text || "");
  const aliases = [];
  for (const s of sources || []) for (const a of s.aliases) aliases.push(a);
  aliases.sort((a, b) => b.length - a.length);
  for (const a of aliases) t = t.replace(new RegExp(`\\b${escapeRe(a)}\\b`, "ig"), " ");
  return t;
}

/** The subject being compared, once source names and question-frame words are removed. */
export function topicOf(text, sources = null) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const list = sources || namedSources(raw, { includeAmbiguous: true });
  const about = /\b(?:about|on|regarding|concerning)\s+(.+)$/i.exec(stripSources(raw, list));
  const chunk = about ? about[1] : stripSources(raw, list);
  const words = String(chunk || "")
    .replace(/[?!.]+$/g, "")
    .replace(/^(?:and|also|what about|how about|for|about)\s+/i, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !FRAME.has(w));
  return words.join(" ").trim();
}

function hasCompareCue(text) {
  const q = String(text || "");
  return COMPARE_CUE.test(q) || SAY_ABOUT.test(q) || AND_ON.test(q);
}

function resolveSources(text, { entries = [] } = {}) {
  const context = scriptureContext(text) || hasCompareCue(text);
  const named = namedSources(text, { entries, includeAmbiguous: context });
  if (!context) return named.filter((s) => !s.ambiguous);
  return named;
}

/**
 * { sources, topic } when the question names two or more sources to compare, else null.
 * A lone book question ("what does the Gita say about duty") is not a comparison.
 */
export function compareQuestion(text, { entries = [] } = {}) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (raw.length < 10) return null;
  const sources = resolveSources(raw, { entries });
  if (sources.length < 2) return null;
  if (!hasCompareCue(raw)) return null;
  return { sources, topic: topicOf(raw, sources) };
}

function matchesSource(passage, source) {
  const hay = `${passage?.title || ""} ${passage?.ref || ""} ${passage?.source || ""}`;
  return source.pattern.test(hay);
}

// The exact place written next to one source name ("Tao Te Ching 59:2", "chapter 2 of the Gita").
// R16: since exact refs are strict (#55), a place must belong to its own source. A ref written after
// one source is not lent to the other source in "Compare Tao 59:2 and the Gita on moderation".
function nearMatch(raw, source, others) {
  const names = source.aliases.slice().sort((a, b) => b.length - a.length);
  const otherNames = others.flatMap((o) => o.aliases || []);
  const clean = (between) => !otherNames.some((n) => new RegExp(`\\b${escapeRe(n)}\\b`, "i").test(between));
  for (const alias of names) {
    const m = new RegExp(`\\b${escapeRe(alias)}\\b(.{0,40})`, "i").exec(raw);
    if (m && EXACT_REF.test(m[1]) && clean(m[1].slice(0, m[1].search(EXACT_REF)))) return { ref: m[1].trim(), after: true };
  }
  for (const alias of names) {
    const pre = new RegExp(`(.{0,40})\\b${escapeRe(alias)}\\b`, "i").exec(raw);
    if (pre && EXACT_REF.test(pre[1])) {
      const at = pre[1].search(EXACT_REF);
      if (clean(pre[1].slice(at))) return { ref: pre[1].trim(), after: false };
    }
  }
  return null;
}

function refNearSource(question, source, others = []) {
  const raw = String(question || "");
  const mine = nearMatch(raw, source, others);
  if (mine?.after) return mine.ref;
  // A ref written after another source name belongs to that source.
  const claimed = others.some((o) => nearMatch(raw, o, [source, ...others.filter((x) => x !== o)])?.after);
  if (mine && !claimed) return mine.ref;
  if (claimed || others.length) return "";
  const all = raw.match(/\b(?:chapter\s+\d{1,3}(?:\s*,?\s*(?:paragraph|stanza|verse)\s+\d{1,3})?|\d{1,3}:\d{1,3})\b/ig);
  if (all && all.length === 1) return all[0];
  return "";
}

// v5: a quote stands as a source's words on the topic only when it names the topic (the word, its
// family or a dictionary synonym). Otherwise the source gets a "couldn't find" line, never filler.
export function onTopic(text, topic) {
  const want = contentStems(String(topic || "")).filter((t) => t.length >= 3);
  if (!want.length) return true;
  const words = String(text || "").split(/[^A-Za-z']+/).filter((w) => w.length >= 3);
  return want.some((t) => words.some((w) => wordIs(w, t)));
}

function quoteFromPassages(question, passages, source, topic, others = []) {
  const only = (passages || []).filter((p) => matchesSource(p, source));
  if (!only.length) return { status: "missing", source, reason: "not-on-phone" };
  const ref = refNearSource(question, source, others);
  const query = ref
    ? `${source.title} ${ref}${topic ? ` ${topic}` : ""}`
    : (topic ? `What does the ${source.title} say about ${topic}?` : `What does the ${source.title} say?`);
  if (ref) {
    const exact = exactVerse(query, only) || exactVerse(`${source.aliases[0] || source.title} ${ref}`, only);
    if (exact) {
      // exact_ref.js hits carry the verified place as `symbol` (older passages used `ref`).
      const exactRef = exact.ref || exact.symbol || ref;
      return {
        status: "quoted",
        source,
        title: exact.title,
        ref: exactRef,
        text: exact.text,
        citation: `${exact.title}, ${exactRef}`,
        origin: "spiritual"
      };
    }
  }
  // v5: passages are already limited to this source, so rank on the topic alone; the title's words
  // ("King James Version") would otherwise outweigh it.
  const got = quoteSpiritual(!ref && topic ? topic : query, only);
  const hits = (got?.hits || []).filter((h) => h?.text && (!topic || onTopic(h.text, topic)));
  const hit = hits.find((h) => matchesSource(h, source)) || hits[0];
  if (!hit?.text) return { status: "missing", source, reason: "no-passage" };
  const citeRef = hit.symbol || hit.ref || "";
  return {
    status: "quoted",
    source,
    title: hit.title || source.title,
    ref: citeRef,
    text: hit.text,
    citation: [hit.title || source.title, citeRef].filter(Boolean).join(", "),
    origin: "spiritual"
  };
}

function quoteFromDocs(docSources, source, topic) {
  const docs = (docSources || []).filter((d) => d && (d.compareId === source.id || d.id === source.id || d.readerId === source.id || d.docId === source.docId));
  if (!docs.length) return { status: "missing", source, reason: "not-on-phone" };
  const terms = queryTokens(topic || "");
  if (!terms.length) return { status: "missing", source, reason: "no-topic" };
  let hits = findQuotes(docs, terms, { n: 3 }).filter((h) => h?.text && onTopic(h.text, topic));
  // v5: "wounds" also finds "wound" (the page words are matched exactly).
  const singular = terms.map((t) => t.replace(/(?:ies)$/, "y").replace(/(?<=[^s])s$/, ""));
  if (!hits.length && singular.some((t, i) => t !== terms[i])) hits = findQuotes(docs, singular, { n: 3 }).filter((h) => h?.text && onTopic(h.text, topic));
  const hit = hits[0];
  if (!hit?.text) return { status: "missing", source, reason: "no-passage" };
  const pageKind = hit.source?.pageKind && hit.source.pageKind !== "page" ? hit.source.pageKind : "page";
  const ref = `${pageKind} ${hit.page}`;
  return {
    status: "quoted",
    source,
    title: hit.source?.title || source.title,
    ref,
    text: hit.text,
    citation: `${hit.source?.title || source.title}, ${ref}`,
    origin: "document",
    page: hit.page,
    readerId: hit.source?.readerId || source.readerId
  };
}

function retrieveOne(question, source, { passages, docSources }, topic, others = []) {
  if (source.spiritual || SPIRITUAL_IDS.has(source.id) || String(source.id).startsWith("scripture:")) {
    const fromIndex = quoteFromPassages(question, passages, source, topic, others);
    if (fromIndex.status === "quoted") return fromIndex;
    const fromDoc = quoteFromDocs(docSources, source, topic);
    if (fromDoc.status === "quoted") return fromDoc;
    return fromIndex;
  }
  const fromDoc = quoteFromDocs(docSources, source, topic);
  if (fromDoc.status === "quoted") return fromDoc;
  const fromIndex = quoteFromPassages(question, passages, source, topic, others);
  if (fromIndex.status === "quoted") return fromIndex;
  return fromDoc.reason === "not-on-phone" && fromIndex.reason === "not-on-phone"
    ? { status: "missing", source, reason: "not-on-phone" }
    : (fromDoc.status === "missing" ? fromDoc : fromIndex);
}

function interpret(topic, found, missing) {
  if (!found.length) {
    return "Yehsa's interpretation: I don't have quotations from the requested sources to add a reading. That note is mine, not a verdict from the texts.";
  }
  if (found.length === 1) {
    const miss = missing.length ? ` I could not retrieve ${missing.map((m) => m.source.title).join(" and ")}, so I will not compare a source I do not have.` : "";
    return `Yehsa's interpretation: only ${found[0].source.title} is quoted above.${miss} This is my note, not a verdict that text states.`;
  }
  // v5: no shared-word reading ("the quoted passages both speak of X"): a shared word is not a shared view.
  return "Yehsa's interpretation: the quotations above are each source's own words. I add no reading of my own and give no verdict on whether they agree.";
}

function missingLine(item, topic) {
  const title = item.source.title;
  if (item.reason === "not-on-phone") return `Not retrieved: I couldn't retrieve "${title}" on this phone, so I can't quote it.`;
  if (item.reason === "no-topic") return `Not retrieved: I need a topic to look up in "${title}".`;
  if (topic) return `I couldn't find a passage in ${title} on ${topic}.`;
  return `Not retrieved: I couldn't find a passage from "${title}" on this phone for this.`;
}

/**
 * A comparison answer: one quotation (or a not-retrieved line) per requested source,
 * then a labeled interpretation. Returns null only when the question is not a comparison.
 */
export function compareAnswer(question, { passages = [], docSources = [], entries = [] } = {}, parsed = null) {
  const cmp = parsed || compareQuestion(question, { entries });
  if (!cmp) return null;
  const topic = cmp.topic || topicOf(question, cmp.sources);
  const results = cmp.sources.map((source) => retrieveOne(question, source, { passages, docSources }, topic, cmp.sources.filter((o) => o !== source)));
  const found = results.filter((r) => r.status === "quoted");
  const missing = results.filter((r) => r.status === "missing");
  const names = cmp.sources.map((s) => s.title);
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : names.slice(0, -1).join(", ") + `, and ${names[names.length - 1]}`;
  const subject = topic ? ` on ${topic}` : "";
  const opener = `You asked to compare ${list}${subject}. Lines under "Quotation" are the texts' own words, with their citations. "Yehsa's interpretation" is my reading of those quotations, not a verdict the texts state.`;
  const blocks = [];
  for (const r of results) {
    if (r.status === "quoted") blocks.push(`Quotation (${r.citation}):\n${quoted(r.text)}`);
    else blocks.push(missingLine(r, topic));
  }
  const reading = interpret(topic, found, missing);
  const text = [opener, ...blocks, reading].join("\n\n");
  const first = found[0];
  return {
    answered: found.length > 0,
    voiced: true,
    kind: "compare",
    noOffer: true,
    opener,
    text,
    sections: [{ title: null, text: opener }, ...blocks.map((b) => ({ title: null, text: b })), { title: "Yehsa's interpretation", text: reading }],
    source: names.join("; "),
    // Every quote is a passage's own text from the index or the saved document, unchanged.
    citations: found.map((r, k) => ({ n: k + 1, sourceId: r.source.id, sourceName: r.source.title, title: r.title, ref: r.ref, page: r.page || null, verified: true })),
    reader: first?.readerId ? { bookId: first.readerId, page: first.page || 1, title: first.title } : null,
    confident: false,
    hits: found.map((r) => ({ kind: "compare", symbol: r.ref, text: r.text, title: r.title, source: r.source.title, score: 1 })),
    symbol: first?.ref || null
  };
}

/**
 * Resolve a follow-up so a new book or subject in the new question wins, instead of
 * prepending the whole previous question (which would keep the old book in the query).
 * Short qualifiers with no new source ("and for kids?") still attach to the prior question.
 * Returns the utterance to ask, and whether it was rewritten.
 */
export function continueForSources(text, prior, { entries = [] } = {}) {
  const raw = String(text || "").trim();
  const base = String(prior?.utterance || "").replace(/[?!.]+$/g, "").trim();
  if (!raw || !base) return { text: raw, follow: false, rewritten: false };
  const short = raw.replace(/[?!.]+$/g, "").trim();
  const follow = /^(and|also|what about|how about)\b/i.test(short) || /^(for|about)\s+\w+$/i.test(short);
  if (!follow) return { text: raw, follow: false, rewritten: false };

  const priorSources = namedSources(base, { entries, includeAmbiguous: scriptureContext(base) || hasCompareCue(base) });
  const newContext = scriptureContext(short) || hasCompareCue(short) || priorSources.some((s) => s.spiritual);
  const newSources = namedSources(short, { entries, includeAmbiguous: newContext });
  const newOnly = newSources.filter((s) => !priorSources.some((p) => p.id === s.id));
  const newTopic = topicOf(short, newSources);
  const priorTopic = topicOf(base, priorSources);

  // Exact chapter/verse/paragraph follow-ups keep the prior book unless a new book is named.
  if (EXACT_REF.test(short) && !newOnly.length) {
    const extra = short.replace(/^(and|also)\s+/i, "");
    return { text: `${base} ${extra}?`, follow: true, rewritten: false };
  }

  if (newOnly.length) {
    const topic = newTopic || priorTopic;
    const books = uniqueById([...priorSources, ...newSources]);
    if (hasCompareCue(short) && books.length >= 2) {
      return { text: topic ? `Compare ${books.map((b) => b.title).join(" and ")} on ${topic}` : `Compare ${books.map((b) => b.title).join(" and ")}`, follow: true, rewritten: true };
    }
    const book = newOnly[0];
    if (EXACT_REF.test(short)) return { text: raw, follow: true, rewritten: false };
    if (topic) return { text: `What does the ${book.title} say about ${topic}?`, follow: true, rewritten: true };
    return { text: raw, follow: true, rewritten: false };
  }

  // Qualifier follow-up with no new source and no standalone subject: keep the prior question.
  if (!newTopic || /^(?:and|also)\s+for\s+\w+$/i.test(short) || /^(?:for|about)\s+\w+$/i.test(short)) {
    const extra = short.replace(/^(and|also)\s+/i, "");
    return { text: `${base} ${extra}?`, follow: true, rewritten: false };
  }

  // New subject, same source(s): the new subject wins; keep the prior book when there is one.
  if (priorSources.length === 1) {
    return { text: `What does the ${priorSources[0].title} say about ${newTopic}?`, follow: true, rewritten: true };
  }
  if (priorSources.length >= 2) {
    return { text: `Compare ${priorSources.map((b) => b.title).join(" and ")} on ${newTopic}`, follow: true, rewritten: true };
  }

  // A complete new question with its own subject and no prior book to keep: use it as written.
  if (newTopic && (short.split(/\s+/).length >= 3 || /\b(?:about|on|regarding)\b/i.test(short))) {
    return { text: raw, follow: true, rewritten: false };
  }
  const extra = short.replace(/^(and|also)\s+/i, "");
  return { text: `${base} ${extra}?`, follow: true, rewritten: false };
}

function uniqueById(list) {
  const out = [];
  const seen = new Set();
  for (const s of list) {
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

export { SPIRITUAL_IDS, hasCompareCue, FOLLOW_GLUE, EXACT_REF, refNearSource, resolveSources };
