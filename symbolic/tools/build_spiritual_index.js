// Build symbolic_memory/spiritual_index.json from public-domain files.
// Quotes stay the source lines. This does not paraphrase them.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(ROOT, "symbolic_books", "spiritual");
const OUT = path.join(ROOT, "symbolic_memory", "spiritual_index.json");

function body(text) {
  const start = text.search(/\*\*\*\s*START OF THE PROJECT GUTENBERG/i);
  const end = text.search(/\*\*\*\s*END OF THE PROJECT GUTENBERG/i);
  let slice = text;
  if (start >= 0 && end > start) {
    const lineEnd = text.indexOf("\n", start);
    slice = text.slice(lineEnd > 0 ? lineEnd + 1 : start, end);
  }
  return slice.replace(/\r/g, "");
}

function tidy(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function chunks(text) {
  const quote = tidy(text);
  // A line of elision dots (". . . . .") is not a passage.
  if (quote.length < 8 || !/[A-Za-z]/.test(quote) || /project gutenberg|www\.gutenberg/i.test(quote)) return [];
  if (quote.length <= 480) return [quote];
  const parts = [];
  let rest = quote;
  while (rest.length > 480) {
    // Cut after a sentence when there is one; else at a space, never inside a word.
    let cut = Math.max(rest.lastIndexOf(". ", 480), rest.lastIndexOf("! ", 480), rest.lastIndexOf("? ", 480), rest.lastIndexOf("; ", 480));
    if (cut < 160) cut = rest.lastIndexOf(" ", 480);
    else cut += 1;
    if (cut < 160) cut = 480;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest.length >= 8) parts.push(rest);
  return parts;
}

function push(out, title, ref, text, file) {
  const parts = chunks(text);
  parts.forEach((quote, index) => {
    out.push({
      title,
      ref: parts.length > 1 ? `${ref} part ${index + 1}` : ref,
      text: quote,
      source: file
    });
  });
}

// Legge's Tao Te Ching: each of the 81 chapters is one block set off by two or more blank lines and
// opens with its number ("59. 1. For regulating", "58." alone, or "11. The thirty spokes" when the
// chapter is one paragraph). Inside a chapter, a paragraph that opens with the next number ("2.")
// starts that paragraph; anything else (verse lines, a prose line after a poem) belongs to the one
// before. The chapter number comes from the block, never from a running counter, so a paragraph
// number can never be read as a chapter (Dana, Dec 1: 59.2 was quoted as Chapter 2).
export function taoChapters(raw) {
  const chapters = [];
  for (const block of raw.split(/\n[ \t]*\n(?:[ \t]*\n)+/)) {
    const text = block.replace(/^\s*\n/, "");
    const head = text.match(/^\s*(?:Ch\.\s+)?(\d{1,2})\.(?=\s|$)/);
    if (!head) continue;
    const n = Number(head[1]);
    if (n !== chapters.length + 1 || n > 81) continue;
    const paras = [];
    let current = null;
    for (const piece of text.slice(head[0].length).split(/\n[ \t]*\n/)) {
      const lines = piece.split("\n").map((line) => line.trim()).filter(Boolean);
      if (!lines.length) continue;
      const numbered = lines[0].match(/^(\d{1,2})\.(?:\s+(.*))?$/);
      if (numbered && Number(numbered[1]) === (current ? current.n + 1 : 1)) {
        current = { n: Number(numbered[1]), lines: [] };
        paras.push(current);
        lines[0] = numbered[2] || "";
      } else if (!current) {
        current = { n: 1, lines: [] };
        paras.push(current);
      }
      current.lines.push(...lines.filter(Boolean));
    }
    chapters.push({ n, paragraphs: paras.map((p) => ({ n: p.n, text: p.lines.join(" ") })) });
  }
  return chapters;
}

function tao(file, out) {
  const raw = body(fs.readFileSync(path.join(DIR, file), "utf8"));
  for (const chapter of taoChapters(raw)) {
    for (const para of chapter.paragraphs) {
      push(out, "Tao Te Ching (Legge)", `Ch. ${chapter.n}.${para.n}`, para.text, `symbolic_books/spiritual/${file}`);
    }
  }
}

function dhammapada(file, out) {
  const raw = body(fs.readFileSync(path.join(DIR, file), "utf8"));
  let chapter = "Chapter";
  let verse = "";
  let number = "";
  const flush = () => {
    if (verse && number) push(out, "Dhammapada (Muller)", `${chapter}, verse ${number}`, verse, `symbolic_books/spiritual/${file}`);
    verse = "";
    number = "";
  };
  for (const line of raw.split("\n")) {
    const heading = line.match(/^Chapter ([IVXLC]+)\.\s*(.*)$/);
    if (heading) {
      flush();
      chapter = `Chapter ${heading[1]}`;
      continue;
    }
    // Muller prints a few pairs as one verse ("58, 59. As on a heap of rubbish"): labelled "verse 58-59".
    const start = line.match(/^(\d+)(?:,\s*(\d+))?\.\s+(.*)$/);
    if (start && Number(start[1]) < 500) {
      flush();
      number = start[2] ? `${start[1]}-${start[2]}` : start[1];
      verse = start[3];
      continue;
    }
    if (verse && line.trim() && !/^Chapter /.test(line)) verse += ` ${line.trim()}`;
  }
  flush();
}

// Arnold's Song Celestial: "CHAPTER II" (indented in this file, so the heading match allows leading
// spaces) starts a chapter; a stanza is a block of lines between blank lines. The "HERE ENDETH
// CHAPTER ..." colophon is not a stanza, and the footnotes after the last chapter are not text.
// Arnold did not number verses, so a stanza is not a Sanskrit sloka number.
function gita(file, out) {
  const raw = body(fs.readFileSync(path.join(DIR, file), "utf8"));
  let chapter = "";
  let stanza = 0;
  let buf = [];
  let colophon = false;
  const flush = () => {
    if (chapter && buf.length && !colophon) {
      stanza += 1;
      push(out, "Bhagavad Gita (Arnold)", `${chapter}, stanza ${stanza}`, buf.join(" "), `symbolic_books/spiritual/${file}`);
    }
    buf = [];
    colophon = false;
  };
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    const heading = trimmed.match(/^CHAPTER ([IVXLC]+)$/);
    if (heading) {
      flush();
      chapter = `Chapter ${heading[1]}`;
      stanza = 0;
      continue;
    }
    if (!chapter) continue;
    if (!trimmed) {
      flush();
      continue;
    }
    if (/^\[FN#\d+\]/.test(trimmed)) {
      flush();
      chapter = "";
      continue;
    }
    if (!buf.length && /^HERE END(?:ETH|S)\b/.test(trimmed)) colophon = true;
    buf.push(trimmed.replace(/\s*\[FN#\d+\]/g, ""));
  }
  flush();
}

// The Kybalion: "CHAPTER IV" starts a chapter; its title line ("THE ALL") is the chapter's name, not a
// paragraph; part n is the nth paragraph (block between blank lines) after it.
function kybalion(file, out) {
  const raw = body(fs.readFileSync(path.join(DIR, file), "utf8"));
  let chapter = "";
  let buf = [];
  let part = 0;
  let titled = false;
  const flush = () => {
    if (chapter && buf.length) {
      const text = buf.join(" ");
      const title = !titled && text.length < 70 && text === text.toUpperCase();
      titled = true;
      if (!title && chunks(text).length) {
        part += 1;
        push(out, "The Kybalion", `${chapter}, part ${part}`, text, `symbolic_books/spiritual/${file}`);
      }
    }
    buf = [];
  };
  for (const line of raw.split("\n")) {
    const heading = line.match(/^CHAPTER ([IVXLC]+)\s*$/);
    if (heading) {
      flush();
      chapter = `Chapter ${heading[1]}`;
      part = 0;
      titled = false;
      continue;
    }
    if (!chapter) continue;
    if (!line.trim()) {
      flush();
      continue;
    }
    buf.push(line.trim());
  }
  flush();
}

function kjv(file, out) {
  const raw = body(fs.readFileSync(path.join(DIR, file), "utf8"));
  const lines = raw.split("\n");
  let book = "";
  let alias = false;
  let current = null;
  const flush = () => {
    if (current && current.book) {
      push(out, "Bible (KJV)", `${current.book} ${current.chapter}:${current.verse}`, current.text, `symbolic_books/spiritual/${file}`);
    }
    current = null;
  };
  const isBookHeader = (index) => {
    const trimmed = lines[index].trim();
    if (!trimmed || trimmed.length > 80 || trimmed.includes("***") || /^\d/.test(trimmed)) return false;
    if (!/^[A-Za-z]/.test(trimmed)) return false;
    // "Amen." closing a book is the end of its last verse, not a title.
    if (/[.,;!?]$/.test(trimmed)) return false;
    // A title stands alone between blank lines; the last line of a book's last verse does not.
    if (index > 0 && lines[index - 1].trim()) return false;
    let looked = 0;
    for (let j = index + 1; j < lines.length && looked < 6; j += 1) {
      if (!lines[j].trim()) continue;
      looked += 1;
      if (/^1:1\s/.test(lines[j])) return true;
      if (/^\d+:\d+\s/.test(lines[j])) return false;
    }
    return false;
  };
  // A verse can start mid-line ("...so great a people? 3:10 And the speech..."): every "c:v " marker
  // starts its own verse, so 1 Kings 3:9 never carries 3:10 inside its quote.
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // "The First Book of Samuel / Otherwise Called: / The First Book of the Kings": the book is the
    // first title of the group (1 Samuel), not the alias under it, which reads as 1 Kings.
    if (/^\s*(?:Otherwise Called:?|Commonly Called:?|or)\s*$/i.test(line) && isBookHeader(i)) {
      flush();
      alias = true;
      continue;
    }
    if (!/^\d+:\d+\s/.test(line) && isBookHeader(i)) {
      flush();
      if (!alias) book = line.trim().replace(/\s+/g, " ");
      continue;
    }
    if (/^\d+:\d+\s/.test(line)) alias = false;
    if (!line.trim()) continue;
    const marker = /(?:^|\s)(\d+):(\d+)(?:\s+|$)/g;
    let last = 0;
    let m;
    while ((m = marker.exec(line))) {
      const lead = line.slice(last, m.index).trim();
      if (current && lead) current.text += ` ${lead}`;
      flush();
      current = { book, chapter: m[1], verse: m[2], text: "" };
      last = m.index + m[0].length;
    }
    const rest = line.slice(last).trim();
    if (current && rest) current.text += `${current.text ? " " : ""}${rest}`;
  }
  flush();
}

function ocrBook(file, title, out) {
  let raw = fs.readFileSync(path.join(DIR, file), "utf8").replace(/\r/g, "");
  raw = raw.replace(/Digitized\s+by\s+Microsoft[^\n]*/gi, "");
  raw = raw.replace(/[ \t]{2,}/g, " ");
  let heading = "opening";
  let buf = [];
  let part = 0;
  const flush = () => {
    const quote = tidy(buf.join(" "));
    buf = [];
    const letters = (quote.match(/[A-Za-z]/g) || []).length;
    if (quote.length < 80 || letters < quote.length * 0.55) return;
    if (/digitized by|internet archive|project gutenberg|fair use/i.test(quote)) return;
    part += 1;
    push(out, title, `${heading}, part ${part}`, quote, `symbolic_books/spiritual/${file}`);
  };
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    const headingLike = trimmed.length < 70 && !/[.]/.test(trimmed) && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
    if (headingLike) {
      flush();
      heading = trimmed.replace(/\s+/g, " ");
      part = 0;
      continue;
    }
    buf.push(trimmed);
  }
  flush();
}

export function buildPassages() {
  const passages = [];
  tao("tao_te_ching.txt", passages);
  dhammapada("dhammapada.txt", passages);
  gita("bhagavad_gita.txt", passages);
  kybalion("kybalion.txt", passages);
  kjv("kjv.txt", passages);
  ocrBook("hermetica_mead_vol2.txt", "Thrice-Greatest Hermes (Mead)", passages);
  ocrBook("barddas.txt", "Barddas (Williams, 1862)", passages);
  return passages;
}

const sources = [
  { file: "symbolic_books/spiritual/tao_te_ching.txt", title: "Tao Te Ching", translator: "James Legge", origin: "Public-domain text, eBook 216 (United States)" },
  { file: "symbolic_books/spiritual/bhagavad_gita.txt", title: "Bhagavad Gita (The Song Celestial)", translator: "Edwin Arnold", origin: "Public-domain text, eBook 2388 (United States)" },
  { file: "symbolic_books/spiritual/dhammapada.txt", title: "Dhammapada", translator: "F. Max Muller", origin: "Public-domain text, eBook 2017 (United States)" },
  { file: "symbolic_books/spiritual/kybalion.txt", title: "The Kybalion", translator: "Three Initiates", origin: "Public-domain text, eBook 14209 (United States)" },
  { file: "symbolic_books/spiritual/kjv.txt", title: "Bible, King James Version", translator: "", origin: "Public-domain text, eBook 10 (United States)" },
  { file: "symbolic_books/spiritual/hermetica_mead_vol2.txt", title: "Thrice-Greatest Hermes, Volume II", translator: "G. R. S. Mead", origin: "London: Theosophical Publishing Society, 1906. OCR from Internet Archive MeadGRSThriceGreatestHermesVolII1906." },
  { file: "symbolic_books/spiritual/barddas.txt", title: "Barddas", translator: "J. Williams Ab Ithel, from Iolo Morganwg", origin: "London: Welsh Manuscript Society, 1862. OCR from Internet Archive barddasoracolle00willgoog. Iolo's papers are not a verified ancient druid liturgy." }
];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const passages = buildPassages();
  const json = JSON.stringify({ sources, count: passages.length, passages });
  fs.writeFileSync(OUT, json);
  // The web build fetches the same index from public/ (src/phone/scripture_index.web.js).
  fs.writeFileSync(path.join(ROOT, "public", "spiritual_index.json"), json);
  const by = {};
  for (const passage of passages) by[passage.title] = (by[passage.title] || 0) + 1;
  console.log(JSON.stringify({ count: passages.length, by }, null, 2));
}
