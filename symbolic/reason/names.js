// Native reasoning: the names a question uses for its sources, beyond the catalog in compare_sources.
//   * Every Bible book (66), with the ones that are ordinary words or people's names ("Romans", "James",
//     "Acts", "Job") counted only with a reference, a "book/epistle/gospel of" frame, or scripture context.
//   * Works and authors the library does not hold ("the Quran", "Plato's Republic", "Nietzsche"), so the
//     answer can say "not in your library" instead of falling through to an unrelated passage.
//   * People who speak inside a library book ("Jesus", "Arjuna", "Krishna", "Paul"): a hint for which book
//     and which passages, never a source of their own.
//   * A famous line quoted in the question ("the book that says 'The All is Mind'"), so the book can be
//     identified by searching the text for it (evidence.js).
// Pure, regexes only, < 1 ms. Never on getMappedAction's path.
import { KJV_NAMES } from "../library/exact_ref.js";

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Bible books that are ordinary words or common first names: need a reference, a frame or context.
const AMBIG = new Set("numbers acts romans mark john james job ruth judges kings chronicles samuel daniel joshua amos joel jonah micah hosea timothy titus peter jude esther ezra nahum philemon revelation lamentations".split(" "));
// Ids the older catalog already uses for some books (compare_sources BIBLE_BOOKS), kept so both agree.
const OLD_IDS = { Psalms: "psalm" };
const EXTRA = { Psalms: ["psalm"], "Song of Solomon": ["song of songs"], Revelation: ["revelations"], Ecclesiastes: ["qoheleth"] };

export const BIBLE_NAMES = KJV_NAMES.map((name) => {
  const numbered = /^\d /.test(name);
  const base = name.replace(/^\d /, "");
  const slug = OLD_IDS[name] || name.toLowerCase().replace(/\s+/g, "-");
  return { name, base, numbered, id: `scripture:${slug}`, ambiguous: AMBIG.has(base.toLowerCase()), words: [base, ...(EXTRA[name] || [])] };
});

const PREFIX = { 1: "(?:1|I|1st|First)", 2: "(?:2|II|2nd|Second)", 3: "(?:3|III|3rd|Third)" };
const FRAME_BEFORE = /(?:gospel|book|epistle|letter|epistles|letters)\s+(?:of\s+paul\s+)?(?:the\s+apostle\s+)?(?:according\s+to|of|to)\s+(?:the\s+)?(?:saint\s+|st\.?\s+)?$/i;
const LIB_BOOK = /(?:dhammapada|tao te ching|tao|bhagavad gita|gita|kybalion|hermetica|barddas|constitution|proverbs|psalms?|ecclesiastes|isaiah|matthew|genesis|exodus)\b/;
const CONTEXT = /\b(?:bible|biblical|scripture|scriptures|gospel|gospels|epistle|epistles|apostle|paul|jesus|christ|testament|kjv|verse|verses|psalm|psalms|old time|lord|god)\b|\b\d{1,3}:\d{1,3}\b/i;

/** Bible books named in the text: [{ id, title, aliases, kind, spiritual, at }]. */
export function bibleBooksIn(raw) {
  const text = String(raw || "");
  const out = [];
  const taken = [];
  const strong = [];
  const candidates = [];
  for (const b of BIBLE_NAMES) {
    for (const word of b.words) {
      const head = b.numbered ? `${PREFIX[b.name[0]]}\\s+` : "";
      const rx = new RegExp(`(^|[^A-Za-z0-9])(${head}${esc(word).replace(/ /g, "\\s+")})(?![A-Za-z])`, "gi");
      let m;
      while ((m = rx.exec(text))) {
        const at = m.index + m[1].length;
        candidates.push({ b, at, end: at + m[2].length, surface: m[2] });
      }
    }
  }
  // Longest first, no overlaps ("1 John" before "John", "Song of Solomon" before "Solomon").
  candidates.sort((x, y) => (y.end - y.at) - (x.end - x.at) || x.at - y.at);
  for (const c of candidates) {
    if (taken.some(([a, e]) => c.at < e && c.end > a)) continue;
    const before = text.slice(Math.max(0, c.at - 60), c.at);
    const after = text.slice(c.end, c.end + 14);
    const capital = /^(?:[0-9]\s*|I{1,3}\s+|First\s+|Second\s+|Third\s+)?[A-Z][a-z]/.test(c.surface);
    const ref = /^\s*(?:\d{1,3}\b|chapter\b|ch\.\s*\d)/i.test(after);
    const framed = FRAME_BEFORE.test(before);
    const people = /\bthe\s+$/i.test(before) && !framed; // "the Romans", "the Acts": a people or a word, not the book
    const others = text.slice(0, c.at) + " " + text.slice(c.end);
    const loose = !c.b.ambiguous || c.b.numbered;
    // "James and the Dhammapada": a capitalised name listed beside another library book is that book.
    const listed = capital && !people && (new RegExp(`^\\s*(?:,|and|or|with|versus|vs\\.?)\\s+(?:the\\s+)?${LIB_BOOK.source}`, "i").test(text.slice(c.end)) || new RegExp(`${LIB_BOOK.source}\\s*(?:,|and|or|with|versus|vs\\.?)\\s*$`, "i").test(before));
    const ok = loose ? ref || framed || capital || CONTEXT.test(text) : ref || framed || listed || (capital && !people && CONTEXT.test(others));
    if (!ok) continue;
    taken.push([c.at, c.end]);
    (c.b.ambiguous ? out : strong).push(c);
  }
  // An ambiguous name counts on scripture context that other named books give it ("Paul in Romans and James").
  const all = [...strong, ...out].sort((x, y) => x.at - y.at);
  const seen = new Set();
  const found = [];
  for (const c of all) {
    if (seen.has(c.b.id)) continue;
    seen.add(c.b.id);
    found.push({
      id: c.b.id,
      title: c.b.name,
      aliases: [...new Set([c.surface, c.b.name, ...c.b.words.map((w) => (c.b.numbered ? `${c.b.name[0]} ${w}` : w))])],
      kind: "scripture",
      spiritual: true,
      ambiguous: false,
      docId: null,
      readerId: "book:kjv",
      at: c.at
    });
  }
  return found;
}

// Works the library does not hold, by the names people use for them. Not exhaustive: a capitalised
// possessive title ("Aesop's Fables") or an unknown name in a source slot is caught by shape below.
const WORKS = [
  ["the Quran", /\b(?:qur'?an|koran|quran)\b/i], ["the Talmud", /\btalmud\b/i], ["the Upanishads", /\bupanishads?\b/i],
  ["the Vedas", /\b(?:rig\s*veda|vedas)\b/i], ["the Analects", /\banalects\b/i], ["the Book of Mormon", /\bbook of mormon\b/i],
  ["The Art of War", /\bart of war\b/i], ["the Republic", /\b(?:plato'?s\s+)?republic\b(?=[^.]*\bplato\b)|\bplato'?s\s+republic\b/i],
  ["the Meditations", /\bmeditations\b(?=[^.]*\b(?:marcus|aurelius)\b)|\b(?:marcus\s+)?aurelius'?s?\s+meditations\b|\bthe meditations\b/i], ["The Prince", /\bmachiavelli'?s?\s+(?:the\s+)?prince\b|\bthe prince\b(?=[^.]*machiavelli)/i],
  ["Leviathan", /\bhobbes'?s?\s+leviathan\b/i], ["the Iliad", /\biliad\b/i], ["the Odyssey", /\bodyssey\b/i], ["Hamlet", /\bhamlet\b/i],
  ["Macbeth", /\bmacbeth\b/i], ["King Lear", /\bking lear\b/i], ["Paradise Lost", /\bparadise lost\b/i], ["the Divine Comedy", /\bdivine comedy\b|\bdante'?s\s+inferno\b/i],
  ["Beowulf", /\bbeowulf\b/i], ["the Aeneid", /\baeneid\b/i], ["The Communist Manifesto", /\bcommunist manifesto\b|\bdas kapital\b/i],
  ["On the Origin of Species", /\borigin of species\b/i], ["The Wealth of Nations", /\bwealth of nations\b/i], ["the Epic of Gilgamesh", /\bgilgamesh\b/i],
  ["the Book of the Dead", /\bbook of the dead\b/i], ["the Zohar", /\bzohar\b/i], ["the Avesta", /\bavesta\b/i], ["the Guru Granth Sahib", /\bguru granth\b/i],
  ["the I Ching", /\bi ching\b|\byi jing\b/i], ["the Mahabharata", /\bmahabharata\b/i], ["the Ramayana", /\bramayana\b/i],
  ["the Lotus Sutra", /\blotus sutra\b/i], ["the Heart Sutra", /\bheart sutra\b/i], ["the Diamond Sutra", /\bdiamond sutra\b/i],
  ["the Enchiridion", /\benchiridion\b/i], ["the Nicomachean Ethics", /\bnicomachean\b/i], ["Thus Spoke Zarathustra", /\bzarathustra\b/i],
  ["Walden", /\bwalden\b/i], ["the Federalist Papers", /\bfederalist\b/i], ["the Declaration of Independence", /\bdeclaration of independence\b/i],
  ["Magna Carta", /\bmagna carta\b/i], ["the Geneva Conventions", /\bgeneva conventions?\b/i], ["the Apocrypha", /\bapocrypha\b/i],
  ["the Gospel of Thomas", /\bgospel of thomas\b/i], ["the Dead Sea Scrolls", /\bdead sea scrolls\b/i], ["the Book of Enoch", /\bbook of enoch\b/i],
  ["the Tibetan Book of the Dead", /\btibetan book\b/i], ["the Kojiki", /\bkojiki\b/i], ["the Popol Vuh", /\bpopol vuh\b/i], ["Aesop's Fables", /\baesop\b/i]
];
// Thinkers and writers none of whose works are in the library.
const AUTHORS_SRC = "plato|aristotle|socrates|confucius|mencius|sun tzu|machiavelli|nietzsche|kant|hegel|karl marx|marx|hobbes|john locke|locke|rousseau|descartes|spinoza|hume|shakespeare|homer|virgil|dante|milton|tolstoy|dostoevsky|darwin|freud|jung|marcus aurelius|aurelius|seneca|epictetus|rumi|thoreau|emerson|aquinas|augustine|martin luther|calvin|gandhi|kierkegaard|sartre|camus|voltaire|cicero|epicurus|heraclitus|pythagoras|zhuangzi|chuang tzu|nostradamus";
const AUTHORS = new RegExp(`\\b(${AUTHORS_SRC})\\b`, "i");

/** Author names (of works not in the library) in a text, as written. */
export function authorsIn(text) {
  return [...String(text || "").matchAll(new RegExp(`\\b(?:${AUTHORS_SRC})\\b`, "gi"))].map((m) => m[0]);
}

// People who speak inside a library book: a hint for the book (and the passages), not a source.
export const LIB_PEOPLE = [
  [/\b(?:lao[\s-]?tzu|lao[\s-]?tse|laozi)\b/i, "book:tao"],
  [/\b(?:krishna|arjuna|sanjaya)\b/i, "book:gita"],
  [/\b(?:buddha|gautama|tathagata)\b/i, "book:dhammapada"],
  [/\b(?:jesus|christ|paul|moses|david|solomon|abraham|peter|apostle|apostles|prophets?)\b/i, "book:kjv"],
  [/\b(?:hermes|trismegistus|asclepius|tat)\b/i, "book:hermetica"]
];

/** People named in a clause who speak inside a library book: [{ name, sourceId }]. */
export function speakersIn(text) {
  const out = [];
  for (const [rx, sourceId] of LIB_PEOPLE) {
    const m = rx.exec(String(text || ""));
    if (m && /^[A-Z]/.test(m[0])) out.push({ name: m[0], sourceId });
  }
  return out;
}

const NOT_A_SOURCE = /^(?:(?:the\s+)?(?:\w+\s+)?(?:amendment|article|section|preamble|chapter|verse|clause)s?(?:\s+\w+)?|i|god|lord|the lord|jesus|christ|paul|moses|krishna|arjuna|buddha|president|congress|senate|house|court|supreme court|constitution|amendment|article|section|chapter|verse|bible|library|libraries|my library|your library|the library|army|navy|states|united states|america|american|americans|english|i say|yehsa|my|me|you|we|they|he|she|it|this|that|these|those|which|what|how|why|where|when|who|does|do|did|is|are|can|compare|and|or|but|so|then|first|second|third|old|new|holy|heaven|earth|hell|satan|devil|wells|romans|greeks|jews|muslims|christians|egyptians|persians|turks|germans|french|british|allies|western|eastern|north|south|east|west|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i;

/** Works and people the question names that the library does not hold: [{ name, kind: "work"|"author"|"unknown", at }]. */
export function absentNames(raw, knownAliases = []) {
  const text = String(raw || "");
  const known = knownAliases.map((a) => String(a).toLowerCase()).filter(Boolean);
  const isKnown = (name) => {
    const n = name.toLowerCase().replace(/^the\s+/, "");
    return known.some((a) => a === n || a.replace(/^the\s+/, "") === n || n.includes(a) && a.length >= 4)
      || BIBLE_NAMES.some((b) => b.words.some((w) => w.toLowerCase() === n || n === `book of ${w.toLowerCase()}`))
      || LIB_PEOPLE.some(([rx]) => rx.test(n));
  };
  const out = [];
  const add = (name, kind, at) => {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean || isKnown(clean) || out.some((o) => o.name.toLowerCase() === clean.toLowerCase())) return;
    out.push({ name: clean, kind, at });
  };
  for (const [name, rx] of WORKS) {
    const m = rx.exec(text);
    // v6: a work that is the subject asked about ("what does the Wells text say about the Koran") is
    // not a source the question asks to read.
    if (m && /\b(?:say|says|said|teach|teaches|taught|write|writes|wrote|tell|tells|mention|mentions|explain|explains|describe|describes)\s+(?:anything\s+)?(?:about|on|regarding|concerning|of)\s+(?:the\s+)?$/i.test(text.slice(Math.max(0, m.index - 48), m.index))) continue;
    if (m) add(name, "work", m.index);
  }
  // "Plato's Republic", "Sun Tzu's Art of War": a capitalised owner and a capitalised title.
  for (const m of text.matchAll(/\b([A-Z][\w.-]+(?:\s+[A-Z][\w.-]+){0,2})['’]s?\s+((?:[A-Z][\w-]+)(?:\s+(?:of|the|and|[A-Z][\w-]+)){0,4})/g)) {
    const owner = m[1];
    if (isKnown(owner) || NOT_A_SOURCE.test(owner)) continue;
    const title = m[2].replace(/\s+(?:of|the|and)$/i, "");
    if (out.some((o) => o.kind === "work" && new RegExp(`\\b${esc(o.name.replace(/^the\s+/i, ""))}\\b`, "i").test(m[0]))) continue;
    add(`${owner}'s ${title}`, "work", m.index);
    const last = out[out.length - 1];
    if (last && last.name.startsWith(owner)) last.owner = owner;
  }
  const author = AUTHORS.exec(text);
  if (author && !out.some((o) => o.kind === "work")) add(author[1].replace(/\b\w/g, (c) => c.toUpperCase()), "author", author.index);
  // A capitalised name in a source slot: "what does X say", "according to X", "does X agree" (not when a
  // missing work is already named: then the name is its author, "Marcus Aurelius ... in the Meditations").
  if (out.some((o) => o.kind === "work")) return out;
  const slot = /\b(?:what (?:does|do|did)|according to|does|do|did|compare|in)\s+(?:the\s+)?((?:[A-Z][a-z'’-]+)(?:\s+(?:of\s+)?[A-Z][a-z'’-]+){0,3})(?=\s+(?:say|says|said|teach|teaches|taught|write|writes|wrote|tell|tells|claim|claims|hold|holds|argue|argues|agree|disagree|describe|describes|mean|means|think|thinks)\b|,)/g;
  for (const m of text.matchAll(slot)) {
    const name = m[1].replace(/['’]s$/, "");
    if (NOT_A_SOURCE.test(name) || isKnown(name) || /^(?:What|How|Why|Which|Do|Does|Did|Compare|In)$/.test(name)) continue;
    if (out.some((o) => o.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(o.name.toLowerCase().replace(/^the\s+/, "")))) continue;
    add(name, "unknown", m.index);
  }
  return out;
}

/** Lines quoted in the question (4+ words): [{ line, at, end }]. */
export function quotedLines(raw) {
  const text = String(raw || "");
  const out = [];
  for (const m of text.matchAll(/(?:^|[\s(,:])(?:["“]([^"”]{10,240})["”]|['‘]([^'’]{10,240}?)['’](?=[\s.,;:?!)]|$))/g)) {
    const line = (m[1] || m[2] || "").trim();
    if (line.split(/\s+/).length < 3) continue;
    const at = m.index + m[0].indexOf(line);
    out.push({ line, at, end: at + line.length });
  }
  return out;
}

/** "which book says ...", "the book that says ...", "who said ...": the source is to be found from the line. */
export const WHICH_BOOK = /\b(?:which|what)\s+(?:book|text|source|scripture|one|of my books)\b|\bthe\s+(?:book|text|source|scripture)\s+(?:that|which)\s+(?:says|said|teaches|writes|has|contains)\b|\bwho\s+(?:said|says|wrote|writes)\b|\bwhere\s+(?:does|is)\s+(?:it|this|the line)\s+(?:say|said|written|come from)\b/i;

// Named parts of the Bible people ask for by name, not number. Each is read as its place, written after
// the name so the question still reads as asked: "the Lord's Prayer" -> "the Lord's Prayer (Matthew 6:9-13)".
export const NAMED_SECTIONS = [
  [/\b(?:the\s+)?sermon\s+on\s+the\s+mount\b/i, "Matthew 5"],
  [/\b(?:the\s+)?beatitudes\b/i, "Matthew 5:3-12"],
  [/\b(?:the\s+)?lord['’]?s\s+prayer\b/i, "Matthew 6:9-13"],
  [/\b(?:the\s+)?(?:twenty[\s-]?third|23rd)\s+psalm\b/i, "Psalm 23"],
  [/\b(?:the\s+)?ten\s+commandments\b/i, "Exodus 20:1-17"],
  [/\b(?:the\s+)?love\s+chapter\b/i, "1 Corinthians 13"],
  [/\b(?:the\s+)?golden\s+rule\b/i, "Matthew 7:12"],
  [/\b(?:the\s+)?parable\s+of\s+the\s+(?:good\s+)?samaritan\b/i, "Luke 10:30-37"],
  [/\b(?:the\s+)?parable\s+of\s+the\s+prodigal\s+son\b/i, "Luke 15:11-32"],
  [/\b(?:the\s+)?creation\s+story\s+(?:in|of)\s+genesis\b/i, "Genesis 1"]
];

/** The question with each named Bible section followed by its place; names: the section names found. */
// v5: a book the question describes instead of naming ("the old Chinese classic of the Way", "the
// Buddhist book of verses"): read as that book. Only clear descriptions of books in the library.
export const DESCRIBED_SOURCES = [
  [/\b(?:the\s+)?(?:old\s+|ancient\s+)?(?:chinese\s+)?(?:classic|book)\s+of\s+the\s+way\b|\bthe\s+(?:old\s+|ancient\s+)?chinese\s+classic\b|\bthe\s+(?:old\s+|ancient\s+)?taoist\s+(?:classic|book|text|scripture)\b/i, "Tao Te Ching"],
  [/\bthe\s+(?:old\s+|ancient\s+)?buddhist\s+(?:book|collection|text|scripture)(?:\s+of\s+(?:verses|sayings))?\b/i, "Dhammapada"],
  [/\bthe\s+(?:old\s+|ancient\s+)?hindu\s+(?:scripture|poem|book|text)\b|\bthe\s+song\s+celestial\b|\bthe\s+song\s+of\s+god\b/i, "Bhagavad Gita"],
  [/\bthe\s+(?:old\s+|ancient\s+)?(?:welsh|druid(?:ic)?|bardic)\s+(?:book|text|writings?)\b/i, "Barddas"]
];
// A description of a book that names none of the above ("the old Egyptian text", "that medical book").
export const DESCRIBED_ANY = /\b(?:the|that|this|an?)\s+(?:(?:old|ancient|holy|sacred|famous|other|hindu|buddhist|chinese|indian|egyptian|welsh|army|military|medical|christian|jewish|greek|persian|roman|druid\w*|hermetic|mystical|occult)\s+){1,3}(?:book|classic|text|scripture|scriptures|manual|poem|treatise|writings?|sutra|teachings?)\b/gi;

export function withSectionRefs(text) {
  let out = String(text || "");
  const names = [];
  for (const [rx, name] of DESCRIBED_SOURCES) {
    const m = rx.exec(out);
    if (!m || new RegExp(`\\b${name}\\b`, "i").test(out)) continue;
    names.push(m[0].replace(/^the\s+/i, ""));
    out = `${out.slice(0, m.index + m[0].length)} (${name})${out.slice(m.index + m[0].length)}`;
  }
  for (const [rx, ref] of NAMED_SECTIONS) {
    const m = rx.exec(out);
    if (!m || out.includes(ref)) continue;
    names.push(m[0].replace(/^the\s+/i, ""));
    out = `${out.slice(0, m.index + m[0].length)} (${ref})${out.slice(m.index + m[0].length)}`;
  }
  // Descriptions left that name no book here: the answer must not claim every source was quoted.
  const described = [...out.matchAll(DESCRIBED_ANY)].map((m) => m[0]).filter((d) => !DESCRIBED_SOURCES.some(([rx]) => rx.test(d)));
  return { text: out, names, described };
}
