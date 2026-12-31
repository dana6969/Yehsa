// Exact citations (Dana, Dec 1: "Tao Te Ching Chapter 59, paragraph 2 was quoted as Chapter 2;
// explicitly requesting 59:2 returned a different passage").
//
// A question that names a place in a Library book ("Tao Te Ching 59:2", "chapter 59 paragraph 2 of
// the Tao Te Ching", "Bhagavad Gita chapter 2 stanza 3", "1 Kings 3:9", "Dhammapada verse 5",
// "Kybalion chapter 2 part 4") is answered from that place in the book's own structure, or with a
// plain statement that the place isn't there. It never falls through to word or meaning ranking,
// because a ranked passage that happens to share a number is a wrong citation, not a near answer.
//
// The structure is read from the scripture index refs (symbolic/tools/build_spiritual_index.js):
//   Tao Te Ching (Legge)    "Ch. 59.2"                 chapter 1-81, paragraph
//   Bhagavad Gita (Arnold)  "Chapter II, stanza 3"     Arnold's verse rendering has no verse numbers
//   Dhammapada (Muller)     "Chapter I, verse 5"       verses numbered 1-423 straight through
//   The Kybalion            "Chapter II, part 4"       part = paragraph
//   Bible (KJV)             "<book title> 3:16"        66 books in canonical order
// A long unit is stored in pieces ("... part 1", "... part 2"); the pieces are joined back.
// Pure, synchronous and cached per passage list. Nothing here touches the network or the embedder.

import { numberValue, toRoman } from "../docs/section_ref.js";

const TAO = "Tao Te Ching (Legge)";
const GITA = "Bhagavad Gita (Arnold)";
const DHAMMA = "Dhammapada (Muller)";
const KYB = "The Kybalion";
const KJV = "Bible (KJV)";

export const EXACT_BOOKS = {
  tao: { title: TAO, name: "the Tao Te Ching", edition: "James Legge's translation", alias: /\b(?:the\s+)?(?:tao\s+te\s+ching|tao\s+teh\s+king|tao\s+te\s+king|dao\s*de\s*jing|tao)\b/ },
  gita: { title: GITA, name: "the Bhagavad Gita", edition: "Edwin Arnold's Song Celestial", alias: /\b(?:the\s+)?(?:bhagavad[\s-]*gita|bhagavadgita|gita|song\s+celestial)\b/ },
  dhammapada: { title: DHAMMA, name: "the Dhammapada", edition: "F. Max Muller's translation", alias: /\b(?:the\s+)?dhammapada\b/ },
  kybalion: { title: KYB, name: "The Kybalion", edition: "the Three Initiates' text", alias: /\b(?:the\s+)?kybalion\b/ }
};

// The 66 books in KJV order: [canonical name, numbered (1/2/3) prefix or null, other names].
const KJV_BOOKS = [
  ["Genesis", null, ["gen", "gn"]], ["Exodus", null, ["exod", "ex"]], ["Leviticus", null, ["lev"]], ["Numbers", null, ["num"]],
  ["Deuteronomy", null, ["deut", "dt"]], ["Joshua", null, ["josh"]], ["Judges", null, ["judg"]], ["Ruth", null, []],
  ["Samuel", 1, ["sam"]], ["Samuel", 2, ["sam"]], ["Kings", 1, ["kgs"]], ["Kings", 2, ["kgs"]],
  ["Chronicles", 1, ["chron", "chr"]], ["Chronicles", 2, ["chron", "chr"]], ["Ezra", null, []], ["Nehemiah", null, ["neh"]],
  ["Esther", null, ["esth"]], ["Job", null, []], ["Psalms", null, ["psalm", "ps", "psa"]], ["Proverbs", null, ["prov", "proverb"]],
  ["Ecclesiastes", null, ["eccl", "eccles", "qoheleth"]], ["Song of Solomon", null, ["song of songs", "canticles"]],
  ["Isaiah", null, ["isa"]], ["Jeremiah", null, ["jer"]], ["Lamentations", null, ["lam"]], ["Ezekiel", null, ["ezek"]],
  ["Daniel", null, ["dan"]], ["Hosea", null, ["hos"]], ["Joel", null, []], ["Amos", null, []], ["Obadiah", null, ["obad"]],
  ["Jonah", null, []], ["Micah", null, ["mic"]], ["Nahum", null, ["nah"]], ["Habakkuk", null, ["hab"]], ["Zephaniah", null, ["zeph"]],
  ["Haggai", null, ["hag"]], ["Zechariah", null, ["zech"]], ["Malachi", null, ["mal"]],
  ["Matthew", null, ["matt", "mt"]], ["Mark", null, ["mk"]], ["Luke", null, ["lk"]], ["John", null, ["jn"]], ["Acts", null, ["acts of the apostles"]],
  ["Romans", null, ["rom"]], ["Corinthians", 1, ["cor"]], ["Corinthians", 2, ["cor"]], ["Galatians", null, ["gal"]],
  ["Ephesians", null, ["eph"]], ["Philippians", null, ["phil"]], ["Colossians", null, ["col"]],
  ["Thessalonians", 1, ["thess"]], ["Thessalonians", 2, ["thess"]], ["Timothy", 1, ["tim"]], ["Timothy", 2, ["tim"]],
  ["Titus", null, []], ["Philemon", null, ["philem"]], ["Hebrews", null, ["heb"]], ["James", null, ["jas"]],
  ["Peter", 1, ["pet"]], ["Peter", 2, ["pet"]], ["John", 1, ["jn"]], ["John", 2, ["jn"]], ["John", 3, ["jn"]],
  ["Jude", null, []], ["Revelation", null, ["revelations", "rev", "apocalypse"]]
];
export const KJV_NAMES = KJV_BOOKS.map(([name, n]) => (n ? `${n} ${name}` : name));

const PREFIX = { 1: "(?:1|i|1st|first)", 2: "(?:2|ii|2nd|second)", 3: "(?:3|iii|3rd|third)" };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
// Longest names first so "1 John" is tried before "John", "Song of Solomon" before "Solomon".
const KJV_ALIASES = KJV_BOOKS.flatMap(([name, n, extra], index) => [name, ...extra].map((word) => ({
  index,
  rx: new RegExp(`(?:^|[^a-z0-9])(${n ? `${PREFIX[n]}\\s*` : ""}${esc(word.toLowerCase())})\\.?(?=\\s*(?:\\d|chapter\\b|ch\\.?\\s*\\d))`, "g"),
  numbered: Boolean(n),
  len: word.length + (n ? 2 : 0)
}))).sort((a, b) => b.len - a.len);

const WORDNUM = "(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty)(?:[ -](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|one|two|three|four|five|six|seven|eight|nine))?";
const NUM = `(\\d{1,3}(?:st|nd|rd|th)?|[ivxlc]{1,7}|${WORDNUM})`;
const UNIT = "(paragraph|paragraphs|para|par|¶|verse|verses|vs|v|stanza|stanzas|section|sec|part|line|lines|sloka|shloka|passage)";
const CHAP = "(?:chapter|chap|ch|book)";
const unitKind = (word) => (/^(?:verse|verses|vs|v|sloka|shloka)$/.test(word) ? "verse" : /^(?:stanza|stanzas)$/.test(word) ? "stanza" : /^(?:part)$/.test(word) ? "part" : "paragraph");
const num = (token) => {
  const t = String(token || "").trim();
  const n = numberValue(t);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function normalize(raw) {
  return ` ${String(raw || "").toLowerCase().replace(/[\u2019']/g, "'").replace(/[?!"“”]/g, " ").replace(/\s+/g, " ")} `;
}

/** One numeric place in a stretch of text: { chapter, unit, n, colon } or null. */
function readPlace(region, { verseOnly = false } = {}) {
  let m;
  // "chapter 59 paragraph 2", "ch. 59, para 2", "chapter II stanza 3"
  if ((m = new RegExp(`\\b${CHAP}\\.?\\s*${NUM}\\s*[,:.]?\\s*(?:and\\s+|the\\s+)?${UNIT}\\.?\\s*(\\d{1,3}|${WORDNUM})\\b`).exec(region))) {
    const chapter = num(m[1]);
    const n = num(m[3]);
    if (chapter && n) return { chapter, unit: unitKind(m[2]), n, at: m.index };
  }
  // "paragraph 2 of chapter 59", "the second paragraph of chapter 59", "verse 47 in chapter 2"
  if ((m = new RegExp(`\\b(?:${NUM}\\s+)?${UNIT}\\.?\\s*(\\d{1,3})?\\s+(?:of|in|from)\\s+(?:the\\s+)?${CHAP}\\.?\\s*${NUM}\\b`).exec(region))) {
    const n = num(m[3]) || num(m[1]);
    const chapter = num(m[4]);
    if (chapter && n) return { chapter, unit: unitKind(m[2]), n, at: m.index };
  }
  // "59:2", "2.47", "ii:47"
  if ((m = /(?:^|[^0-9a-z:.])(\d{1,3}|[ivxlc]{1,7})\s*[:.]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?![0-9]|\.\d)/.exec(region))) {
    const chapter = num(m[1]);
    const n = Number(m[2]);
    if (chapter && n) return { chapter, unit: "colon", n, to: m[3] ? Number(m[3]) : null, at: m.index };
  }
  if (verseOnly) {
    // "Dhammapada verse 5", "verse 5 of the Dhammapada", "Dhammapada 5"
    if ((m = new RegExp(`\\b${UNIT}\\.?\\s*(\\d{1,3})\\b`).exec(region))) return { chapter: null, unit: unitKind(m[1]), n: Number(m[2]), at: m.index };
    if ((m = new RegExp(`\\b(\\d{1,3}(?:st|nd|rd|th)?|${WORDNUM})\\s+${UNIT}\\b`).exec(region)) && num(m[1])) return { chapter: null, unit: unitKind(m[2]), n: num(m[1]), at: m.index };
    if ((m = /^\s*(\d{1,3})\b/.exec(region))) return { chapter: null, unit: "verse", n: Number(m[1]), at: m.index };
  }
  // "Tao Te Ching 81": a bare number right after the title is the chapter.
  if ((m = /^\s*(\d{1,3})\b(?!\s*[:.]\s*\d)/.exec(region))) return { chapter: Number(m[1]), unit: null, n: null, at: m.index };
  // "chapter 59" alone
  if ((m = new RegExp(`\\b${CHAP}\\.?\\s*${NUM}\\b`).exec(region)) && num(m[1])) return { chapter: num(m[1]), unit: null, n: null, at: m.index };
  if ((m = new RegExp(`\\b(\\d{1,3}(?:st|nd|rd|th)|${WORDNUM})\\s+${CHAP}\\b`).exec(region)) && num(m[1])) return { chapter: num(m[1]), unit: null, n: null, at: m.index };
  return null;
}

const REF_WORD = /\b(?:chapter|chap|ch|verse|verses|paragraph|para|stanza|section|part|sloka|shloka|line|psalm|psalms)\b|\d\s*[:.]\s*\d/;

/**
 * Every exact place a question names, in order: [{ book, chapter, unit, n, to, kjvBook, label }].
 * Empty when the question names no place in a Library book (then the normal Ask path runs).
 */
export function parseExactRefs(raw) {
  const q = normalize(raw);
  if (!REF_WORD.test(q) && !/\b(?:dhammapada|ching|king|jing|gita|kybalion|tao)\s+\d/.test(q)) return [];
  const hits = [];
  for (const [key, book] of Object.entries(EXACT_BOOKS)) {
    const rx = new RegExp(book.alias.source, "g");
    let m;
    while ((m = rx.exec(q))) {
      // "tao" on its own needs a number right after it ("tao 59:2"), not "the tao in chapter 2 of the gita".
      if (key === "tao" && !/te|teh|dao/.test(m[0]) && !/^\s*\d/.test(q.slice(m.index + m[0].length))) continue;
      hits.push({ key, start: m.index, end: m.index + m[0].length });
    }
  }
  for (const alias of KJV_ALIASES) {
    alias.rx.lastIndex = 0;
    let m;
    while ((m = alias.rx.exec(q))) {
      const start = m.index + m[0].indexOf(m[1]);
      const end = start + m[1].length;
      if (hits.some((h) => start < h.end && end > h.start)) continue;
      // "1 John" is not "John": a bare name right after a number belongs to the numbered book.
      if (!alias.numbered && /(?:\b(?:1|2|3|i|ii|iii|1st|2nd|3rd|first|second|third)\s*)$/.test(q.slice(0, start))) continue;
      hits.push({ key: "kjv", kjvBook: alias.index, start, end });
    }
  }
  if (!hits.length) return [];
  hits.sort((a, b) => a.start - b.start);
  // Drop a hit inside another (e.g. "tao" inside "tao te ching" is already one match).
  const books = hits.filter((h, i) => !hits.some((o, j) => j !== i && o.start <= h.start && o.end >= h.end && (o.end - o.start) > (h.end - h.start)));
  const out = [];
  books.forEach((hit, i) => {
    const prevEnd = i > 0 ? books[i - 1].end : 0;
    const nextStart = i + 1 < books.length ? books[i + 1].start : q.length;
    const after = q.slice(hit.end, nextStart);
    const before = q.slice(prevEnd, hit.start);
    const verseOnly = hit.key === "dhammapada";
    let place;
    if (hit.key === "kjv") {
      // A Bible ref is the book name followed by its numbers: "John 3:16", "Psalm 23", "John chapter 3 verse 16".
      let m = /^\s*(\d{1,3})\s*[:.]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?(?!\d)/.exec(after);
      if (m) place = { chapter: Number(m[1]), unit: "verse", n: Number(m[2]), to: m[3] ? Number(m[3]) : null };
      else if ((m = /^\s*(?:chapter|ch\.?)?\s*(\d{1,3})\s*,?\s*(?:verse|vs\.?|v\.?)\s*(\d{1,3})\b/.exec(after))) place = { chapter: Number(m[1]), unit: "verse", n: Number(m[2]) };
      else if ((m = /^\s*(?:chapter|ch\.?)\s*(\d{1,3})\b/.exec(after)) || (KJV_BOOKS[hit.kjvBook][0] === "Psalms" && (m = /^\s*(\d{1,3})\b(?!\s*[:.]\d)/.exec(after)))) place = { chapter: Number(m[1]), unit: null, n: null };
      else if ((m = /^\s*(\d{1,3})\b/.exec(after)) && /\b(?:chapter|ch)\s*$/.test(q.slice(0, hit.start))) place = { chapter: Number(m[1]), unit: null, n: null };
      if (!place) return;
    } else {
      place = readPlace(after, { verseOnly });
      if (!place) {
        const back = readPlace(before, { verseOnly: false });
        if (back) place = back;
      }
      if (!place) return;
    }
    const ref = { book: hit.key, kjvBook: hit.kjvBook ?? null, chapter: place.chapter, unit: place.unit, n: place.n, to: place.to ?? null };
    if (!out.some((o) => o.book === ref.book && o.kjvBook === ref.kjvBook && o.chapter === ref.chapter && o.n === ref.n && o.unit === ref.unit)) out.push(ref);
  });
  return out;
}

/** True when the question names an exact place in a Library book. Cheap: regexes only. */
export function isExactRef(raw) {
  return parseExactRefs(raw).length > 0;
}

// ---------- the structure of the index ----------

const ROMAN = (s) => numberValue(String(s).toLowerCase());
const REF_RX = {
  [TAO]: /^Ch\. (\d+)\.(\d+)(?: part (\d+))?$/,
  [GITA]: /^Chapter ([IVXLC]+), stanza (\d+)(?: part (\d+))?$/,
  [DHAMMA]: /^Chapter ([IVXLC]+), verse (\d+)(?:-(\d+))?(?: part (\d+))?$/,
  [KYB]: /^Chapter ([IVXLC]+), part (\d+)(?: part (\d+))?$/,
  [KJV]: /^(.+) (\d+):(\d+)(?: part (\d+))?$/
};

/** A scripture index ref -> { chapter, n, piece, bookTitle? } in numbers, or null. */
export function parseIndexRef(title, ref) {
  const rx = REF_RX[title];
  const m = rx ? rx.exec(ref) : null;
  if (!m) return null;
  if (title === KJV) return { bookTitle: m[1], chapter: Number(m[2]), n: Number(m[3]), piece: m[4] ? Number(m[4]) : 1 };
  const chapter = title === TAO ? Number(m[1]) : ROMAN(m[1]);
  if (title === DHAMMA) return { chapter, n: Number(m[2]), also: m[3] ? Number(m[3]) : null, piece: m[4] ? Number(m[4]) : 1 };
  return { chapter, n: Number(m[2]), piece: m[3] ? Number(m[3]) : 1 };
}

const CACHE = new WeakMap();

/** passages -> { books: { title -> { chapters: Map(chapter -> Map(n -> unit)), order } }, kjvTitles } */
export function structureOf(passages) {
  if (CACHE.has(passages)) return CACHE.get(passages);
  const books = {};
  const kjvTitles = [];
  for (const passage of passages || []) {
    const parsed = parseIndexRef(passage?.title, passage?.ref);
    if (!parsed) continue;
    let key = passage.title;
    if (passage.title === KJV) {
      if (kjvTitles[kjvTitles.length - 1] !== parsed.bookTitle) kjvTitles.push(parsed.bookTitle);
      key = `${KJV}#${kjvTitles.length - 1}`;
    }
    const book = books[key] || (books[key] = { chapters: new Map() });
    const chapter = book.chapters.get(parsed.chapter) || new Map();
    book.chapters.set(parsed.chapter, chapter);
    // The unit's own ref, without the "part k" piece suffix (a Kybalion ref is itself "part n").
    const base = passage.title === KYB ? passage.ref.replace(/( part \d+) part \d+$/, "$1") : passage.ref.replace(/ part \d+$/, "");
    const unit = chapter.get(parsed.n) || { chapter: parsed.chapter, n: parsed.n, pieces: [], title: passage.title, source: passage.source, ref: base };
    unit.pieces.push(passage);
    chapter.set(parsed.n, unit);
    if (parsed.also) chapter.set(parsed.also, unit);
  }
  const out = { books, kjvTitles };
  CACHE.set(passages, out);
  return out;
}

function unitText(unit) {
  return unit.pieces.map((p) => p.text).join(" ").replace(/\s+/g, " ").trim();
}

function range(map) {
  const keys = [...map.keys()].sort((a, b) => a - b);
  return { first: keys[0], last: keys[keys.length - 1], count: keys.length };
}

// ---------- answers ----------

function labelFor(ref, unit, kjvName) {
  if (ref.book === "tao") return `chapter ${unit.chapter}, paragraph ${unit.n} (Ch. ${unit.chapter}.${unit.n})`;
  if (ref.book === "kjv") return `${kjvName} ${unit.chapter}:${unit.n}`;
  return unit.ref;
}

function quoteLine(title, label, text) {
  return `${title}, ${label}: "${text}"`;
}

/**
 * One exact place -> { found, quotes: [{ title, label, ref, text, source }], note }.
 * found false means the place isn't in the book on this phone; note says plainly why.
 */
export function resolveExactRef(ref, passages) {
  const { books, kjvTitles } = structureOf(passages);
  if (ref.book === "kjv") {
    const name = KJV_NAMES[ref.kjvBook];
    const title = kjvTitles[ref.kjvBook];
    const book = title ? books[`${KJV}#${ref.kjvBook}`] : null;
    if (!book || kjvTitles.length !== 66) return { found: false, quotes: [], note: `${name} isn't in the Bible on this phone.` };
    const chapter = book.chapters.get(ref.chapter);
    if (!chapter) return { found: false, quotes: [], note: `${name} has ${book.chapters.size} chapter${book.chapters.size === 1 ? "" : "s"} in the King James Bible on this phone, so there's no chapter ${ref.chapter}.` };
    const span = range(chapter);
    if (ref.n == null) {
      const shown = [...chapter.values()].slice(0, 3);
      return { found: true, whole: true, quotes: shown.map((u) => ({ title: KJV, label: labelFor(ref, u, name), ref: u.ref, text: unitText(u), source: u.source })), note: `${name} ${ref.chapter} has ${span.count} verses; these are the first ${shown.length}. Ask for a verse, like "${name} ${ref.chapter}:${Math.min(span.last, 4)}".` };
    }
    const to = ref.to && ref.to > ref.n ? Math.min(ref.to, ref.n + 11) : ref.n;
    const quotes = [];
    for (let v = ref.n; v <= to; v += 1) {
      const u = chapter.get(v);
      if (u) quotes.push({ title: KJV, label: labelFor(ref, u, name), ref: u.ref, text: unitText(u), source: u.source });
    }
    if (!quotes.length) return { found: false, quotes: [], note: `${name} ${ref.chapter} has ${span.count} verses in the King James Bible on this phone, so there's no verse ${ref.n}.` };
    return { found: true, quotes, note: quotes.length < to - ref.n + 1 ? `${name} ${ref.chapter} ends at verse ${span.last}.` : null };
  }
  const meta = EXACT_BOOKS[ref.book];
  const book = books[meta.title];
  if (!book) return { found: false, quotes: [], note: `${meta.name} isn't in the Library index on this phone.` };
  const chapters = range(book.chapters);
  const cap = meta.name.charAt(0).toUpperCase() + meta.name.slice(1);
  if (ref.book === "dhammapada" && ref.chapter == null) {
    let unit = null;
    for (const chapter of book.chapters.values()) if (chapter.has(ref.n)) unit = chapter.get(ref.n);
    if (!unit) return { found: false, quotes: [], note: `${cap} on this phone (${meta.edition}) has verses 1 to ${Math.max(...[...book.chapters.values()].map((c) => range(c).last))}, so there's no verse ${ref.n}.` };
    return { found: true, quotes: [{ title: meta.title, label: unit.ref, ref: unit.ref, text: unitText(unit), source: unit.source }], note: null };
  }
  const chapterName = (n) => (ref.book === "tao" ? `chapter ${n}` : `Chapter ${toRoman(n).toUpperCase()}`);
  const chapter = book.chapters.get(ref.chapter);
  if (!chapter) return { found: false, quotes: [], note: `${cap} on this phone (${meta.edition}) has ${chapters.count} chapters, so there's no chapter ${ref.chapter}.` };
  const span = range(chapter);
  if (ref.book === "gita" && (ref.unit === "verse" || ref.unit === "colon")) {
    return { found: false, noVerses: true, quotes: [], note: `${meta.edition} on this phone is a verse rendering without verse numbers, so I can't point to exactly verse ${ref.n} of ${chapterName(ref.chapter)} and I won't guess one. In this copy ${chapterName(ref.chapter)} has ${span.count} stanzas (blocks of lines between breaks). Ask for one, like "Gita chapter ${ref.chapter} stanza 1", or open ${chapterName(ref.chapter)} in the Library.` };
  }
  if (ref.book === "dhammapada" && ref.n != null) {
    // Muller numbers the verses straight through, so "chapter 2 verse 21" is verse 21 if it is in Chapter II.
    const unit = chapter.get(ref.n);
    if (!unit) {
      let home = null;
      for (const [c, map] of book.chapters) if (map.has(ref.n)) home = c;
      return { found: false, quotes: [], note: `In ${meta.edition}, verses are numbered straight through the book. ${chapterName(ref.chapter)} holds verses ${span.first} to ${span.last}${home ? `; verse ${ref.n} is in ${chapterName(home)}. Ask for "Dhammapada verse ${ref.n}" to read it` : ""}.` };
    }
    return { found: true, quotes: [{ title: meta.title, label: unit.ref, ref: unit.ref, text: unitText(unit), source: unit.source }], note: null };
  }
  const unitWord = ref.book === "tao" ? "paragraph" : ref.book === "gita" ? "stanza" : "part";
  if (ref.n == null) {
    const units = [...chapter.values()];
    const whole = ref.book === "tao" || units.length <= 2;
    const shown = whole ? units : units.slice(0, 1);
    return {
      found: true,
      whole: true,
      quotes: shown.map((u) => ({ title: meta.title, label: labelFor(ref, u), ref: u.ref, text: unitText(u), source: u.source })),
      note: whole ? null : `${chapterName(ref.chapter)} has ${span.count} ${unitWord}s in this copy; this is the first. Ask for another, like "${ref.book === "gita" ? "Gita" : "Kybalion"} chapter ${ref.chapter} ${unitWord} 2".`
    };
  }
  const unit = chapter.get(ref.n);
  if (!unit) return { found: false, quotes: [], note: `${chapterName(ref.chapter).replace(/^c/, "C")} of ${meta.name} has ${span.count} ${unitWord}${span.count === 1 ? "" : "s"} in ${meta.edition} (${span.first} to ${span.last}), so there's no ${unitWord} ${ref.n}.` };
  return { found: true, quotes: [{ title: meta.title, label: labelFor(ref, unit), ref: unit.ref, text: unitText(unit), source: unit.source }], note: null };
}

const OPEN = "These lines are what the texts say. They are not a verdict.";
const CLOSE = "This is what these texts say, not a verdict from Yehsa.";

/**
 * The whole exact answer for a question, or null when it names no exact place.
 * Same shape as quoteSpiritual(): { text, symbol, kind, source, hits, exact, citations }.
 */
export function exactAnswer(raw, passages, { clean = (s) => s } = {}) {
  const refs = parseExactRefs(raw);
  if (!refs.length || !Array.isArray(passages) || !passages.length) return null;
  const parts = [];
  const hits = [];
  const citations = [];
  let missing = 0;
  for (const ref of refs) {
    const got = resolveExactRef(ref, passages);
    for (const q of got.quotes) {
      parts.push(quoteLine(q.title, q.label, clean(q.text)));
      hits.push({ kind: "spiritual", symbol: q.ref, text: q.text, title: q.title, source: q.source, score: 1 });
      citations.push({ title: q.title, ref: q.ref, label: q.label, source: q.source });
    }
    if (got.note) parts.push(got.note);
    if (!got.found) missing += 1;
  }
  const quoted = hits.length > 0;
  const text = quoted ? [OPEN, ...parts, CLOSE].join(" ") : parts.join(" ");
  return {
    text,
    symbol: hits[0]?.symbol || null,
    title: hits[0]?.title || null,
    kind: "spiritual",
    source: hits[0]?.source || null,
    hits,
    exact: { refs, missing },
    citations
  };
}
