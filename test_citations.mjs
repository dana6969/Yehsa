// Exact citations (Dana, Dec 1): "Tao Te Ching Chapter 59, paragraph 2 was quoted as Chapter 2;
// explicitly requesting 59:2 returned a different passage." Exact chapter/paragraph/verse requests
// resolve from the book's structure and never fall through to word or meaning ranking.
// Everything here is offline: the bundled index, the bundled books, no network, no embedder.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import { exactAnswer, isExactRef, parseExactRefs, structureOf } from "./symbolic/library/exact_ref.js";
import { quoteSpiritual } from "./symbolic/spiritual_quote.js";
import { routesToSpiritual } from "./symbolic/spiritual_route.js";
import { scriptureByMeaning } from "./symbolic/meaning/scripture_meaning.js";
import { askField } from "./symbolic/phone_field.js";
import { ask } from "./symbolic/ask.js";
import { BUNDLED_BOOKS, bookFromText, chapterRange, contentChapters } from "./symbolic/library/library.js";
import { chapterAnswer } from "./symbolic/library/library_answer.js";
import { runVerifier } from "./eval/citations/verify.mjs";

const INDEX = JSON.parse(fs.readFileSync("symbolic_memory/spiritual_index.json", "utf8"));
const P = INDEX.passages;
const FIELD = JSON.parse(fs.readFileSync("symbolic_memory/books_index.json", "utf8"));
const FIELD_PASSAGES = FIELD.passages || FIELD;
const bundled = (id) => {
  const meta = BUNDLED_BOOKS.find((b) => b.id === id);
  return bookFromText({ ...meta, raw: fs.readFileSync(`assets/books/${meta.file}.ybk`, "utf8") });
};
const TAO_59_2 = "It is only by this moderation that there is effected an early return";

test("Tao Te Ching 59:2, every way Dana might ask, quotes chapter 59 paragraph 2 and only that", () => {
  for (const q of [
    "Tao Te Ching Chapter 59, paragraph 2",
    "Tao Te Ching 59:2",
    "tao te ching 59.2",
    "What does chapter 59 paragraph 2 of the Tao Te Ching say?",
    "quote the second paragraph of chapter 59 in the Tao Te Ching",
    "paragraph 2 of chapter 59 of the Tao Te Ching",
    "Tao Te Ching ch. 59 para 2",
    "tao te ching chapter fifty-nine paragraph two",
    "Tao 59:2"
  ]) {
    const got = quoteSpiritual(q, P);
    assert.ok(got?.exact, q);
    assert.equal(got.hits.length, 1, q);
    assert.equal(got.symbol, "Ch. 59.2", q);
    assert.match(got.text, /chapter 59, paragraph 2 \(Ch\. 59\.2\)/, q);
    assert.ok(got.text.includes(TAO_59_2), q);
    assert.doesNotMatch(got.text, /Ch\. 2\.|chapter 2,/, q);
  }
});

test("the 59:2 request bypasses meaning: the meaning matcher can't swap in a 'similar' passage", () => {
  const lexical = quoteSpiritual("Tao Te Ching 59:2", P);
  // A meaning context that would rank some other passage first is never consulted.
  const ctx = { scripture: { index: { rows: P.length }, passages: P }, embed: () => { throw new Error("embedder must not run"); } };
  assert.equal(scriptureByMeaning(ctx, "Tao Te Ching 59:2", lexical, P), lexical);
  assert.equal(scriptureByMeaning(ctx, "Tao Te Ching chapter 59 paragraph 2", lexical, P), lexical);
});

test("phone Ask and node Ask both answer 59:2 from the Library, settled (no embedder)", () => {
  for (const q of ["Tao Te Ching Chapter 59, paragraph 2", "Tao Te Ching 59:2"]) {
    assert.equal(routesToSpiritual(q, {}), true, q);
    const phone = askField(q, FIELD_PASSAGES, { spiritualIndex: INDEX });
    assert.equal(phone.kind, "spiritual", q);
    assert.equal(phone.settled, true, q);
    assert.equal(phone.symbol, "Ch. 59.2", q);
    assert.ok(phone.text.includes(TAO_59_2), q);
    const node = ask(q, { agents: false });
    assert.equal(node.symbol, "Ch. 59.2", q);
  }
});

test("a whole Tao chapter, and places that aren't there, are said plainly", () => {
  const whole = exactAnswer("Tao Te Ching chapter 59", P);
  assert.deepEqual(whole.hits.map((h) => h.symbol), ["Ch. 59.1", "Ch. 59.2", "Ch. 59.3"]);
  const none = exactAnswer("Tao Te Ching 59:9", P);
  assert.equal(none.hits.length, 0);
  assert.match(none.text, /Chapter 59 of the Tao Te Ching has 3 paragraphs .* so there's no paragraph 9/);
  const past = exactAnswer("Tao Te Ching chapter 82", P);
  assert.equal(past.hits.length, 0);
  assert.match(past.text, /has 81 chapters, so there's no chapter 82/);
  // Not an exact place: the normal path runs.
  assert.equal(isExactRef("what does the tao te ching say about water"), false);
  assert.equal(isExactRef("what time is 5:30"), false);
  assert.equal(isExactRef("Mark my words 3 times"), false);
});

test("Bhagavad Gita: chapters II-XVIII are labelled by their own chapter, stanzas resolve, verse numbers are never guessed", () => {
  const { books } = structureOf(P);
  const gita = books["Bhagavad Gita (Arnold)"];
  assert.deepEqual([...gita.chapters.keys()], Array.from({ length: 18 }, (_, i) => i + 1));
  // The old index put all 417 passages under "Chapter I" and kept the colophons as quotes.
  assert.ok(!P.some((p) => p.title === "Bhagavad Gita (Arnold)" && /HERE END/.test(p.text)));
  assert.ok(P.some((p) => p.title === "Bhagavad Gita (Arnold)" && p.ref.startsWith("Chapter III,") && p.text.includes("[For thought is act in fancy]")), "bracketed verse lines are text, not skipped");
  const s = quoteSpiritual("Bhagavad Gita chapter 2 stanza 3", P);
  assert.equal(s.symbol, "Chapter II, stanza 3");
  assert.match(s.text, /How can I, in the battle, shoot with shafts/);
  assert.equal(quoteSpiritual("What does chapter 1 stanza 1 of the Bhagavad Gita say?", P).symbol, "Chapter I, stanza 1");
  for (const q of ["Bhagavad Gita 2:47", "Gita chapter 2 verse 47"]) {
    const v = quoteSpiritual(q, P);
    assert.equal(v.hits.length, 0, q);
    assert.match(v.text, /without verse numbers, so I can't point to exactly verse 47 of Chapter II and I won't guess one/, q);
  }
});

test("KJV: numbered books, this edition's alias titles and mid-line verses resolve to the right verse", () => {
  assert.match(quoteSpiritual("1 Kings 3:9", P).text, /1 Kings 3:9: "Give therefore thy servant an understanding heart[^"]*so great a people\?"/);
  assert.doesNotMatch(quoteSpiritual("1 Kings 3:9", P).text, /3:10/);
  assert.equal(quoteSpiritual("1 Samuel 17:4", P).symbol, "The First Book of Samuel 17:4");
  assert.match(quoteSpiritual("1 Samuel 17:4", P).text, /Goliath, of Gath/);
  assert.equal(quoteSpiritual("1 John 3:16", P).symbol, "The First Epistle General of John 3:16");
  assert.equal(quoteSpiritual("John 3:16", P).symbol, "The Gospel According to Saint John 3:16");
  assert.equal(quoteSpiritual("2 Corinthians 1:3", P).symbol, "The Second Epistle of Paul the Apostle to the Corinthians 1:3");
  assert.match(quoteSpiritual("Genesis 1:15", P).text, /And let them be for lights in the firmament/);
  assert.equal(quoteSpiritual("Ecclesiastes 3:1", P).symbol, "Ecclesiastes 3:1");
  assert.match(quoteSpiritual("Galatians 6:18", P).text, /be with your spirit\. Amen\."/);
  assert.match(quoteSpiritual("John 3:40", P).text, /John 3 has 36 verses .* no verse 40/);
  assert.deepEqual(quoteSpiritual("Ecclesiastes 3:1-3", P).hits.map((h) => h.symbol), ["Ecclesiastes 3:1", "Ecclesiastes 3:2", "Ecclesiastes 3:3"]);
  assert.equal(quoteSpiritual("Romans chapter 8", P).symbol, "The Epistle of Paul the Apostle to the Romans 8:1");
});

test("Dhammapada and Kybalion: paired verses and paragraphs", () => {
  for (const q of ["Dhammapada verse 58", "Dhammapada verse 59"]) assert.equal(quoteSpiritual(q, P).symbol, "Chapter IV, verse 58-59", q);
  assert.match(quoteSpiritual("Dhammapada verse 5", P).text, /hatred ceases by love/);
  assert.match(quoteSpiritual("dhammapada chapter 2 verse 5", P).text, /verse 5 is in Chapter I/);
  const k = quoteSpiritual("Kybalion chapter 4 part 1", P);
  assert.match(k.text, /Under, and back of, the Universe of Time/);
});

test("two exact places in one question: each is quoted, and the one that can't be is named", () => {
  const got = exactAnswer("Tao 59:2 and Gita 2:47", P);
  assert.equal(got.hits.length, 1);
  assert.equal(got.hits[0].symbol, "Ch. 59.2");
  assert.equal(got.exact.missing, 1);
  assert.match(got.text, /verse 47 of Chapter II/);
  assert.deepEqual(parseExactRefs("compare John 3:16 with 1 John 3:16").map((r) => r.kjvBook), [42, 61]);
});

test("Library reader: all 81 Tao chapters by number (chapter 58 was Chapter 72), no contents page as Dhammapada chapter 1", () => {
  const tao = bundled("book:tao");
  assert.equal(contentChapters(tao).length, 81);
  for (const n of [6, 11, 58, 59, 81]) {
    assert.equal(chapterRange(tao, n).chapter.title, `Chapter ${n}`);
    const quote = chapterAnswer(tao, n).sections[1].text;
    assert.match(quote, new RegExp(`^"${n}\\.`), `chapter ${n}`);
  }
  assert.doesNotMatch(chapterAnswer(tao, 58).sections[1].text, /59\. 1\. For regulating/);
  assert.equal(chapterRange(tao, 82), null);
  const dham = bundled("book:dhammapada");
  assert.equal(chapterRange(dham, 1).chapter.title, "Chapter I. The Twin-Verses");
});

test("reader pages are unchanged, so saved reading positions still open the same page", () => {
  // sha256 of every bundled book's pages. Reset when the Project Gutenberg trademark
  // pages were removed from the redistributed texts; the book pages themselves stay.
  // Hermetica, the Constitution, and Barddas were not those files and keep the old hash.
  const BASE = { "book:tao": [68, "cdac0bd765f2ed24"], "book:kybalion": [124, "983cacbdd5bf5efb"], "book:gita": [72, "9e118527cc747538"], "book:dhammapada": [46, "47e7e416b59d3256"], "book:kjv": [2105, "bd58bff72e7ce865"], "book:great-war-5": [390, "a6cda83860af3c21"], "book:hermetica": [273, "b1affa1d5341fd7e"], "book:us-constitution": [32, "dc601ce99746a9ec"], "book:barddas": [135, "acd892bdd426f0c4"] };
  for (const [id, [count, hash]] of Object.entries(BASE)) {
    const book = bundled(id);
    assert.equal(book.pages.length, count, id);
    assert.equal(crypto.createHash("sha256").update(book.pages.join("\u0000")).digest("hex").slice(0, 16), hash, id);
  }
});

test("the web copy of the scripture index is the same file", () => {
  assert.equal(fs.readFileSync("public/spiritual_index.json", "utf8"), fs.readFileSync("symbolic_memory/spiritual_index.json", "utf8"));
});

test("offline verifier: every citation label matches the Library text, every exact lookup round-trips", () => {
  const report = runVerifier();
  const failed = report.rows.filter((r) => r.failed);
  assert.equal(report.failed, 0, JSON.stringify(failed.map((r) => ({ check: r.check, book: r.book, failures: r.failures.slice(0, 3) }))));
  assert.ok(report.checked > 70000);
});
