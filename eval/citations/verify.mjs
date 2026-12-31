// Offline citation verifier (Dana, Dec 1: "Verify every returned citation against the actual Library
// text, offline"). No network, no embedder.
//
// 1. index:  every passage in symbolic_memory/spiritual_index.json is found, in order, in its source
//            file, and the place it is labelled with (chapter/paragraph, chapter/stanza, verse, c:v) is
//            worked out again from the raw text at that position, by position rules written here, not
//            by the index builder. Completeness too: every chapter, paragraph number, verse marker.
// 2. lookup: every unit is asked for by its place ("Tao Te Ching 59:2", "John 3:16", ...) through the
//            exact-citation path; the answer must quote exactly that unit under exactly that label.
//            Places that are not in the book must come back "not found", never a quote.
// 3. library: the reader's chapter list for each bundled book: every numbered chapter is listed once,
//            in order, on the page where its heading is, and "chapter n" opens with chapter n.
// 4. manuals: the two Army manuals' paragraph numbers (para 4-81) are unique and in order.
//
//   node eval/citations/verify.mjs          prints the per-book table and exits 1 on any failure

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXACT_BOOKS, KJV_NAMES, exactAnswer, parseIndexRef, structureOf } from "../../symbolic/library/exact_ref.js";
import { BUNDLED_BOOKS, bookFromAtp, bookFromText, chapterRange, contentChapters } from "../../symbolic/library/library.js";
import { chapterAnswer } from "../../symbolic/library/library_answer.js";
import { numberValue } from "../../symbolic/docs/section_ref.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r/g, "");

// The Gutenberg titles of the 66 books, in order, as this KJV file heads them. Written out by hand so
// the file's alias lines ("The First Book of Samuel / Otherwise Called: / The First Book of the
// Kings", "Ecclesiastes / or / The Preacher") are checked not to become the book's name.
export const KJV_FILE_TITLES = [
  "The First Book of Moses: Called Genesis", "The Second Book of Moses: Called Exodus", "The Third Book of Moses: Called Leviticus",
  "The Fourth Book of Moses: Called Numbers", "The Fifth Book of Moses: Called Deuteronomy", "The Book of Joshua", "The Book of Judges",
  "The Book of Ruth", "The First Book of Samuel", "The Second Book of Samuel", "The First Book of the Kings", "The Second Book of the Kings",
  "The First Book of the Chronicles", "The Second Book of the Chronicles", "Ezra", "The Book of Nehemiah", "The Book of Esther", "The Book of Job",
  "The Book of Psalms", "The Proverbs", "Ecclesiastes", "The Song of Solomon", "The Book of the Prophet Isaiah", "The Book of the Prophet Jeremiah",
  "The Lamentations of Jeremiah", "The Book of the Prophet Ezekiel", "The Book of Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah",
  "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "The Gospel According to Saint Matthew", "The Gospel According to Saint Mark",
  "The Gospel According to Saint Luke", "The Gospel According to Saint John", "The Acts of the Apostles", "The Epistle of Paul the Apostle to the Romans",
  "The First Epistle of Paul the Apostle to the Corinthians", "The Second Epistle of Paul the Apostle to the Corinthians",
  "The Epistle of Paul the Apostle to the Galatians", "The Epistle of Paul the Apostle to the Ephesians", "The Epistle of Paul the Apostle to the Philippians",
  "The Epistle of Paul the Apostle to the Colossians", "The First Epistle of Paul the Apostle to the Thessalonians",
  "The Second Epistle of Paul the Apostle to the Thessalonians", "The First Epistle of Paul the Apostle to Timothy",
  "The Second Epistle of Paul the Apostle to Timothy", "The Epistle of Paul the Apostle to Titus", "The Epistle of Paul the Apostle to Philemon",
  "The Epistle of Paul the Apostle to the Hebrews", "The General Epistle of James", "The First Epistle General of Peter", "The Second General Epistle of Peter",
  "The First Epistle General of John", "The Second Epistle General of John", "The Third Epistle General of John", "The General Epistle of Jude",
  "The Revelation of Saint John the Divine"
];

function gutenbergBody(text) {
  const start = text.search(/\*\*\*\s*START OF THE PROJECT GUTENBERG/i);
  const end = text.search(/\*\*\*\s*END OF THE PROJECT GUTENBERG/i);
  if (start < 0 || end < start) return { text, offset: 0 };
  const from = text.indexOf("\n", start) + 1;
  return { text: text.slice(from, end), offset: from };
}

/** Whitespace-collapsed copy of the raw text with a map back to raw offsets. drop: spans to leave out. */
function stream(raw, drop = []) {
  const skip = new Uint8Array(raw.length);
  for (const rx of drop) {
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(raw))) for (let i = m.index; i < m.index + m[0].length; i += 1) skip[i] = 1;
  }
  let out = "";
  const map = [];
  let space = true;
  for (let i = 0; i < raw.length; i += 1) {
    if (skip[i]) continue;
    const ch = raw[i];
    if (/\s/.test(ch)) {
      if (!space) { out += " "; map.push(i); space = true; }
      continue;
    }
    out += ch;
    map.push(i);
    space = false;
  }
  return { out, map };
}

const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();

function lineStarts(raw) {
  const starts = [0];
  for (let i = 0; i < raw.length; i += 1) if (raw[i] === "\n") starts.push(i + 1);
  return starts;
}

function lineAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function newTally() {
  return { checked: 0, passed: 0, failed: 0, failures: [] };
}
function record(t, ok, why) {
  t.checked += 1;
  if (ok) t.passed += 1;
  else {
    t.failed += 1;
    if (t.failures.length < 12) t.failures.push(why);
  }
}

// ---------- 1. index vs. source ----------

/** Where each passage of one book sits in its source file: [{ passage, pos (raw), end }]. */
function locate(passages, src, drop) {
  const s = stream(src, drop);
  const placed = [];
  let cursor = 0;
  for (const passage of passages) {
    const needle = tidy(passage.text);
    let at = s.out.indexOf(needle, cursor);
    if (at < 0) {
      placed.push({ passage, pos: -1 });
      continue;
    }
    placed.push({ passage, pos: s.map[at], end: s.map[at + needle.length - 1], spos: at });
    cursor = at + 1;
  }
  return { placed, s };
}

const ROMAN = (r) => numberValue(String(r).toLowerCase());

function verifyTao(passages, t) {
  const raw = read("symbolic_books/spiritual/tao_te_ching.txt");
  const { text } = gutenbergBody(raw);
  // Chapters: blocks set off by two or more blank lines, each opening with its number.
  const blocks = [];
  const rx = /(?:^|\n[ \t]*\n(?:[ \t]*\n)+)/g;
  const cuts = [];
  let m;
  while ((m = rx.exec(text))) {
    cuts.push(m.index + m[0].length);
    if (m[0].length === 0) rx.lastIndex += 1;
  }
  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1] : text.length;
    const head = /^\s*(?:Ch\.\s+)?(\d{1,2})\.(?=\s|$)/.exec(text.slice(start, end));
    if (head) blocks.push({ start, end, n: Number(head[1]), bodyStart: start + head[0].length });
  });
  record(t, blocks.length === 81 && blocks.every((b, i) => b.n === i + 1), `Tao: ${blocks.length} chapter blocks, expected 1..81 in order`);
  const { placed } = locate(passages, text, []);
  for (const { passage, pos } of placed) {
    const label = parseIndexRef(passage.title, passage.ref);
    if (pos < 0 || !label) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    const block = blocks.find((b) => pos >= b.start && pos < b.end);
    if (!block) { record(t, false, `${passage.ref}: not inside a chapter`); continue; }
    // Paragraph: count the numbered paragraph starts ("k." opening a blank-line piece) before pos.
    let para = 1;
    const inner = text.slice(block.bodyStart, pos);
    const pieces = inner.split(/\n[ \t]*\n/);
    let expect = 1;
    let seen = false;
    pieces.forEach((piece, k) => {
      const lead = /^\s*(\d{1,2})\.(?=\s|$)/.exec(piece);
      if (lead && Number(lead[1]) === expect) { para = expect; expect += 1; seen = true; }
      else if (k === 0 && !seen) { para = 1; }
    });
    if (seen) para = expect - 1;
    const ok = label.chapter === block.n && label.n === para;
    record(t, ok, `${passage.ref}: source says chapter ${block.n} paragraph ${para}`);
  }
}

function verifyGita(passages, t) {
  const raw = read("symbolic_books/spiritual/bhagavad_gita.txt");
  const { text } = gutenbergBody(raw);
  const starts = lineStarts(text);
  const lines = text.split("\n");
  const heads = [];
  lines.forEach((line, i) => {
    const h = /^\s*CHAPTER ([IVXLC]+)\s*$/.exec(line);
    if (h) heads.push({ line: i, n: ROMAN(h[1]) });
  });
  const firstNote = lines.findIndex((l) => /^\[FN#1\]/.test(l.trim()));
  record(t, heads.length === 18 && heads.every((h, i) => h.n === i + 1), `Gita: ${heads.length} chapter headings, expected I..XVIII`);
  const { placed } = locate(passages, text, [/\s*\[FN#\d+\]/g]);
  for (const { passage, pos } of placed) {
    const label = parseIndexRef(passage.title, passage.ref);
    if (pos < 0 || !label) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    const li = lineAt(starts, pos);
    const head = [...heads].reverse().find((h) => h.line < li);
    if (!head || (firstNote >= 0 && li >= firstNote)) { record(t, false, `${passage.ref}: outside the chapters`); continue; }
    // Stanza: blank-line blocks from the heading to this line, not counting the "HERE ENDETH" colophon.
    let stanza = 0;
    let inBlock = false;
    for (let k = head.line + 1; k <= li; k += 1) {
      const blank = !lines[k].trim();
      if (!blank && !inBlock) {
        inBlock = true;
        let e = k;
        while (e + 1 < lines.length && lines[e + 1].trim()) e += 1;
        const block = lines.slice(k, e + 1).join(" ");
        if (!/^\s*HERE END(?:ETH|S)\b/.test(lines[k]) && /[A-Za-z]/.test(block)) stanza += 1;
      }
      if (blank) inBlock = false;
    }
    record(t, label.chapter === head.n && label.n === stanza, `${passage.ref}: source says Chapter ${head.n} stanza ${stanza}`);
  }
}

function verifyDhammapada(passages, t) {
  const raw = read("symbolic_books/spiritual/dhammapada.txt");
  const { text } = gutenbergBody(raw);
  const starts = lineStarts(text);
  const lines = text.split("\n");
  const heads = [];
  const verses = [];
  lines.forEach((line, i) => {
    const h = /^Chapter ([IVXLC]+)\./.exec(line);
    if (h) heads.push({ line: i, n: ROMAN(h[1]) });
    const v = /^(\d+)(?:,\s*(\d+))?\.\s/.exec(line);
    if (v && heads.length && Number(v[1]) < 500) verses.push({ line: i, n: Number(v[1]), also: v[2] ? Number(v[2]) : null });
  });
  const numbers = new Set(verses.flatMap((v) => [v.n, v.also].filter(Boolean)));
  const missing = [];
  for (let n = 1; n <= 423; n += 1) if (!numbers.has(n)) missing.push(n);
  record(t, heads.length === 26 && missing.length === 0, `Dhammapada: ${heads.length} chapters, verses missing from the source: ${missing.slice(0, 10).join(", ")}`);
  const { placed } = locate(passages, text, []);
  for (const { passage, pos } of placed) {
    const label = parseIndexRef(passage.title, passage.ref);
    if (pos < 0 || !label) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    const li = lineAt(starts, pos);
    const head = [...heads].reverse().find((h) => h.line <= li);
    const verse = [...verses].reverse().find((v) => v.line <= li);
    const ok = head && verse && label.chapter === head.n && label.n === verse.n && (label.also || null) === verse.also;
    record(t, ok, `${passage.ref}: source says Chapter ${head?.n} verse ${verse?.n}${verse?.also ? `-${verse.also}` : ""}`);
  }
  // Every verse in the source is indexed.
  const indexed = new Set(passages.map((p) => parseIndexRef(p.title, p.ref)).filter(Boolean).flatMap((l) => [l.n, l.also].filter(Boolean)));
  const unindexed = [...numbers].filter((n) => !indexed.has(n));
  record(t, unindexed.length === 0, `Dhammapada verses in the source but not in the index: ${unindexed.slice(0, 10).join(", ")}`);
}

function verifyKybalion(passages, t) {
  const raw = read("symbolic_books/spiritual/kybalion.txt");
  const { text } = gutenbergBody(raw);
  const starts = lineStarts(text);
  const lines = text.split("\n");
  const heads = [];
  lines.forEach((line, i) => {
    const h = /^CHAPTER ([IVXLC]+)\s*$/.exec(line);
    if (h) heads.push({ line: i, n: ROMAN(h[1]) });
  });
  record(t, heads.length >= 15 && heads.slice(-15).every((h, i) => h.n === i + 1), `Kybalion: chapter headings ${heads.map((h) => h.n).join(",")}`);
  const { placed } = locate(passages, text, []);
  for (const { passage, pos } of placed) {
    const label = parseIndexRef(passage.title, passage.ref);
    if (pos < 0 || !label) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    const li = lineAt(starts, pos);
    const head = [...heads].reverse().find((h) => h.line < li);
    // Paragraphs after the chapter's title line (the first block, in capitals).
    let part = 0;
    let inBlock = false;
    let first = true;
    for (let k = head.line + 1; k <= li; k += 1) {
      const blank = !lines[k].trim();
      if (!blank && !inBlock) {
        inBlock = true;
        let e = k;
        while (e + 1 < lines.length && lines[e + 1].trim()) e += 1;
        const block = tidy(lines.slice(k, e + 1).join(" "));
        const title = first && block.length < 70 && block === block.toUpperCase();
        first = false;
        if (!title && /[A-Za-z]/.test(block) && block.length >= 8) part += 1;
      }
      if (blank) inBlock = false;
    }
    record(t, label.chapter === head.n && label.n === part, `${passage.ref}: source says Chapter ${head.n} part ${part}`);
  }
}

function verifyKjv(passages, t) {
  const raw = read("symbolic_books/spiritual/kjv.txt");
  const { text } = gutenbergBody(raw);
  const { placed, s } = locate(passages, text, []);
  // Book order: the index's books are the 66 titles of this file, in order.
  const titles = [];
  for (const p of passages) {
    const l = parseIndexRef(p.title, p.ref);
    if (l && titles[titles.length - 1] !== l.bookTitle) titles.push(l.bookTitle);
  }
  record(t, titles.length === 66 && titles.every((x, i) => x === KJV_FILE_TITLES[i]), `KJV: index has ${titles.length} books; order differs from the file`);
  // Book headers in the raw file, by position: each title as a line of its own, followed by its 1:1.
  const headPos = [];
  let from = 0;
  KJV_FILE_TITLES.forEach((title, i) => {
    const rx = new RegExp(`(?:^|\\n)${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[ \\t]*\\n`, "g");
    rx.lastIndex = from;
    let m;
    let pos = -1;
    while ((m = rx.exec(text))) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 400);
      if (/(?:^|\n)1:1 /.test(after)) { pos = m.index + (m[0].startsWith("\n") ? 1 : 0); break; }
    }
    headPos.push({ i, pos });
    if (pos >= 0) from = pos + title.length;
  });
  record(t, headPos.every((h) => h.pos >= 0), "KJV: a book header was not found in order in the file");
  const cutsRaw = [...headPos.map((h) => h.pos).filter((p) => p >= 0), text.indexOf("The New Testament of the King James Bible", headPos[38]?.pos || 0)].filter((p) => p >= 0).sort((a, b) => a - b);
  // Every verse marker in the file.
  const markers = [];
  const mrx = /(?:^|\s)(\d+):(\d+)(?=\s)/g;
  let m;
  while ((m = mrx.exec(s.out))) markers.push({ spos: m.index + m[0].length, c: Number(m[1]), v: Number(m[2]) });
  const unitTexts = new Map();
  for (const p of passages) {
    const l = parseIndexRef(p.title, p.ref);
    if (!l) continue;
    const key = `${l.bookTitle}|${l.chapter}|${l.n}`;
    unitTexts.set(key, `${unitTexts.get(key) || ""} ${p.text}`);
  }
  let units = 0;
  for (const { passage, spos } of placed) {
    const label = parseIndexRef(passage.title, passage.ref);
    if (spos == null || !label) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    if (label.piece > 1) { record(t, true); continue; }
    units += 1;
    // The marker right before the quote is its own c:v, and the quote holds no other marker.
    const before = s.out.slice(Math.max(0, spos - 12), spos);
    const own = /(\d+):(\d+) $/.exec(before);
    const inner = /(?:^|\s)\d+:\d+\s/.test(tidy(passage.text));
    const bookAt = [...headPos].reverse().find((h) => h.pos >= 0 && h.pos <= s.map[spos]);
    // The whole verse: from its marker to the next marker or book header, nothing dropped.
    const next = markers.find((mk) => mk.spos > spos);
    let stop = next ? s.out.lastIndexOf(`${next.c}:${next.v}`, next.spos) : s.out.length;
    const rawCut = cutsRaw.find((p) => p > s.map[spos]);
    if (rawCut != null) {
      let lo = spos;
      let hi = s.map.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (s.map[mid] >= rawCut) hi = mid;
        else lo = mid + 1;
      }
      if (lo < stop) stop = lo;
    }
    const whole = tidy(s.out.slice(spos, stop));
    const unitText = tidy(unitTexts.get(`${label.bookTitle}|${label.chapter}|${label.n}`));
    const complete = whole === unitText;
    const ok = own && Number(own[1]) === label.chapter && Number(own[2]) === label.n && !inner && bookAt && KJV_FILE_TITLES[bookAt.i] === label.bookTitle && complete;
    record(t, ok, `${passage.ref}: source marker ${own ? `${own[1]}:${own[2]}` : "none"} in ${bookAt ? KJV_FILE_TITLES[bookAt.i] : "?"}${inner ? ", quote holds another verse" : ""}${complete ? "" : `, source verse is "${whole.slice(-60)}"`}`);
  }
  record(t, units === markers.length, `KJV: ${markers.length} verse markers in the file, ${units} verses in the index`);
}

function verifyOcr(file, passages, t) {
  const raw = read(`symbolic_books/spiritual/${file}`);
  const { placed } = locate(passages, raw, [/Digitized\s+by\s+Microsoft[^\n]*/gi]);
  const starts = lineStarts(raw);
  const lines = raw.split("\n");
  const isHead = (l) => {
    const x = l.trim().replace(/[ \t]{2,}/g, " ");
    return x.length > 0 && x.length < 70 && !/[.]/.test(x) && x === x.toUpperCase() && /[A-Z]/.test(x);
  };
  let lastHeadLine = null;
  let lastPart = 0;
  for (const { passage, pos } of placed) {
    const m = /^(.*), part (\d+)(?: part (\d+))?$/.exec(passage.ref);
    if (pos < 0 || !m) { record(t, false, `${passage.ref}: text not found in the source in order`); continue; }
    const li = lineAt(starts, pos);
    let heading = "opening";
    let headLine = -1;
    for (let k = li - 1; k >= 0; k -= 1) if (isHead(lines[k])) { heading = lines[k].trim().replace(/\s+/g, " "); headLine = k; break; }
    const part = Number(m[2]);
    const piece = m[3] ? Number(m[3]) : 1;
    const order = headLine !== lastHeadLine ? part === 1 : piece > 1 ? part === lastPart : part === lastPart + 1;
    record(t, m[1] === heading && order, `${passage.ref}: source heading "${heading}"${order ? "" : `, part ${part} out of order`}`);
    lastHeadLine = headLine;
    lastPart = part;
  }
}

// ---------- 2. exact lookups ----------

function expectQuote(t, passages, query, unit, label) {
  const got = exactAnswer(query, passages);
  const want = tidy(unit.pieces.map((p) => p.text).join(" "));
  const hit = got?.hits?.length === 1 ? got.hits[0] : null;
  const ok = Boolean(hit) && tidy(got.hits.map((h) => h.text).join(" ")) === want && got.citations[0].ref === unit.ref && got.text.includes(label) && got.exact.missing === 0;
  record(t, ok, `"${query}" -> ${got ? got.citations?.[0]?.ref || got.text.slice(0, 80) : "null"} (want ${unit.ref})`);
}

function expectMissing(t, passages, query) {
  const got = exactAnswer(query, passages);
  record(t, Boolean(got) && got.hits.length === 0 && got.exact.missing > 0, `"${query}" should be not-found, got ${got ? got.citations?.[0]?.ref || "a note" : "null"}`);
}

function verifyLookups(passages, tallies) {
  const { books, kjvTitles } = structureOf(passages);
  const tao = books["Tao Te Ching (Legge)"];
  for (const [c, chapter] of tao.chapters) {
    for (const [p, unit] of chapter) {
      const label = `chapter ${c}, paragraph ${p} (Ch. ${c}.${p})`;
      expectQuote(tallies.tao, passages, `Tao Te Ching ${c}:${p}`, unit, label);
      expectQuote(tallies.tao, passages, `Tao Te Ching chapter ${c} paragraph ${p}`, unit, label);
      expectQuote(tallies.tao, passages, `quote paragraph ${p} of chapter ${c} of the Tao Te Ching`, unit, label);
    }
    expectMissing(tallies.tao, passages, `Tao Te Ching chapter ${c} paragraph ${chapter.size + 1}`);
  }
  expectMissing(tallies.tao, passages, "Tao Te Ching chapter 82");
  const gita = books["Bhagavad Gita (Arnold)"];
  for (const [c, chapter] of gita.chapters) {
    for (const [s, unit] of chapter) expectQuote(tallies.gita, passages, `Bhagavad Gita chapter ${c} stanza ${s}`, unit, unit.ref);
    expectMissing(tallies.gita, passages, `Bhagavad Gita ${c}:${Math.min(5, chapter.size)}`);
    expectMissing(tallies.gita, passages, `Gita chapter ${c} verse 1`);
  }
  expectMissing(tallies.gita, passages, "Bhagavad Gita chapter 19 stanza 1");
  const dham = books["Dhammapada (Muller)"];
  const seenUnits = new Set();
  for (const chapter of dham.chapters.values()) {
    for (const [v, unit] of chapter) {
      expectQuote(tallies.dhammapada, passages, `Dhammapada verse ${v}`, unit, unit.ref);
      if (!seenUnits.has(unit)) seenUnits.add(unit);
    }
  }
  expectMissing(tallies.dhammapada, passages, "Dhammapada verse 424");
  const kyb = books["The Kybalion"];
  for (const [c, chapter] of kyb.chapters) for (const [p, unit] of chapter) expectQuote(tallies.kybalion, passages, `Kybalion chapter ${c} part ${p}`, unit, unit.ref);
  kjvTitles.forEach((title, i) => {
    const book = books[`Bible (KJV)#${i}`];
    for (const [c, chapter] of book.chapters) {
      for (const [v, unit] of chapter) expectQuote(tallies.kjv, passages, `${KJV_NAMES[i]} ${c}:${v}`, unit, `${KJV_NAMES[i]} ${c}:${v}`);
      expectMissing(tallies.kjv, passages, `${KJV_NAMES[i]} ${c}:${chapter.size + 1}`);
    }
    expectMissing(tallies.kjv, passages, `${KJV_NAMES[i]} ${book.chapters.size + 1}:1`);
  });
}

// ---------- 3. library chapters ----------

const EXPECTED_CHAPTERS = { "book:tao": 81, "book:gita": 18, "book:kybalion": 15, "book:dhammapada": 26 };

function verifyLibrary(tally, passages) {
  const taoOpenings = {};
  for (const p of passages) {
    const m = /^Ch\. (\d+)\.1(?: part 1)?$/.exec(p.title === "Tao Te Ching (Legge)" ? p.ref : "");
    if (m) taoOpenings[Number(m[1])] = tidy(p.text).slice(0, 40);
  }
  for (const meta of BUNDLED_BOOKS) {
    const book = bookFromText({ ...meta, raw: fs.readFileSync(path.join(ROOT, `assets/books/${meta.file}.ybk`), "utf8") });
    const content = contentChapters(book);
    // Every listed chapter's heading is on its page.
    for (const c of book.chapters) {
      const page = book.pages[c.page - 1] || "";
      const head = c.title.replace(/^Chapter (\d+)$/, "$1.");
      const words = head.split(/\s+/).slice(0, 3).join(" ");
      const ok = /^(?:About this edition|Opening|Project Gutenberg License|Part \d+)$/.test(c.title) || tidy(page.slice(c.at || 0)).startsWith(tidy(words)) || tidy(page).includes(tidy(words));
      record(tally, ok, `${meta.id} "${c.title}" not on page ${c.page}`);
    }
    const want = EXPECTED_CHAPTERS[meta.id];
    if (!want) continue;
    record(tally, content.length === want, `${meta.id}: ${content.length} chapters listed, expected ${want}`);
    for (let n = 1; n <= want; n += 1) {
      const range = chapterRange(book, n);
      const title = range?.chapter?.title || "";
      const number = meta.id === "book:tao" ? Number(/^Chapter (\d+)$/.exec(title)?.[1]) : ROMAN(/^(?:CHAPTER|Chapter) ([IVXLC]+)\b/.exec(title)?.[1] || "");
      const answer = chapterAnswer(book, n);
      const quote = (answer.sections?.[1]?.text || "").replace(/^"|"$/g, "");
      const opens = meta.id === "book:tao" ? new RegExp(`^(?:Ch\\. )?${n}\\.(?:\\s|$)`).test(quote.trim()) : quote.trim().length > 0;
      // The quote stops before the next chapter's first words.
      const nextOpening = meta.id === "book:tao" && n < want ? taoOpenings[n + 1] : null;
      const leaks = Boolean(nextOpening) && tidy(quote).includes(nextOpening);
      record(tally, number === n && opens && !leaks, `${meta.id} chapter ${n} -> "${title}", quote opens "${quote.slice(0, 30)}"${leaks ? ", runs into the next chapter" : ""}`);
    }
    record(tally, chapterRange(book, want + 1) === null, `${meta.id}: chapter ${want + 1} should not exist`);
  }
}

// ---------- 4. Army manuals ----------

function verifyManuals(tally) {
  const pack = JSON.parse(read("assets/atp/atp_sections.json"));
  for (const pub of pack.pubs) {
    const rows = pack.sections.filter((s) => s.pub === pub.pub);
    const seen = new Set();
    let prev = null;
    for (const row of rows) {
      const m = /^(\d{1,2}|[A-Z])-(\d{1,3})$/.exec(row.para);
      const dup = seen.has(row.para);
      seen.add(row.para);
      let ordered = Boolean(m);
      if (m && prev && prev[1] === m[1]) ordered = Number(m[2]) > Number(prev[2]);
      record(tally, Boolean(m) && !dup && ordered && row.id === `${pub.id}:${row.para}` && tidy(row.text).length > 0, `${pub.pub} para ${row.para}: ${dup ? "duplicate" : !m ? "bad number" : !ordered ? `out of order after ${prev?.[0]}` : "id or text"}`);
      if (m) prev = m;
    }
    const book = bookFromAtp(pack, pub.id);
    record(tally, Boolean(book) && book.chapters.length > 0, `${pub.pub}: no reader chapters`);
  }
}

// ---------- run ----------

export function runVerifier() {
  const index = JSON.parse(read("symbolic_memory/spiritual_index.json"));
  const passages = index.passages;
  const by = (title) => passages.filter((p) => p.title === title);
  const tallies = {
    tao: newTally(), gita: newTally(), dhammapada: newTally(), kybalion: newTally(), kjv: newTally(),
    hermetica: newTally(), barddas: newTally()
  };
  const lookups = { tao: newTally(), gita: newTally(), dhammapada: newTally(), kybalion: newTally(), kjv: newTally() };
  verifyTao(by(EXACT_BOOKS.tao.title), tallies.tao);
  verifyGita(by(EXACT_BOOKS.gita.title), tallies.gita);
  verifyDhammapada(by(EXACT_BOOKS.dhammapada.title), tallies.dhammapada);
  verifyKybalion(by(EXACT_BOOKS.kybalion.title), tallies.kybalion);
  verifyKjv(by("Bible (KJV)"), tallies.kjv);
  verifyOcr("hermetica_mead_vol2.txt", by("Thrice-Greatest Hermes (Mead)"), tallies.hermetica);
  verifyOcr("barddas.txt", by("Barddas (Williams, 1862)"), tallies.barddas);
  verifyLookups(passages, lookups);
  const library = newTally();
  verifyLibrary(library, passages);
  const manuals = newTally();
  verifyManuals(manuals);
  const rows = [
    ...Object.entries(tallies).map(([book, t]) => ({ check: "index vs source", book, ...t })),
    ...Object.entries(lookups).map(([book, t]) => ({ check: "exact lookup", book, ...t })),
    { check: "library chapters", book: "all bundled books", ...library },
    { check: "army manual paras", book: "ATP 3-50.21 + ATP 4-02.11", ...manuals }
  ];
  return { rows, failed: rows.reduce((n, r) => n + r.failed, 0), checked: rows.reduce((n, r) => n + r.checked, 0) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  const report = runVerifier();
  for (const r of report.rows) {
    console.log(`${r.check.padEnd(18)} ${r.book.padEnd(26)} checked ${String(r.checked).padStart(6)}  passed ${String(r.passed).padStart(6)}  failed ${String(r.failed).padStart(4)}`);
    for (const f of r.failures) console.log(`    - ${f}`);
  }
  console.log(`total checked ${report.checked}, failed ${report.failed}, ${Date.now() - started} ms`);
  process.exit(report.failed ? 1 : 0);
}
