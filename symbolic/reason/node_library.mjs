// Node (box) loader for the reasoner: the same library the phone has, read from the repo's assets
// with the same builders. Never imported by the app bundle.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { BUNDLED_BOOKS, MANUALS, bookFromAtp, bookFromText } from "../library/library.js";
import { unpackIndex } from "../meaning/int8_index.js";
import { bookSource, notesSource, verseSources } from "./sources.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

let cached = null;

/** Every bundled book as a reader book ({ id, title, pages, ... }), the scripture passages, notes. */
export function loadNodeLibrary() {
  if (cached) return cached;
  const books = new Map();
  const pack = JSON.parse(read("assets/atp/atp_sections.json"));
  for (const m of MANUALS) books.set(m.id, bookFromAtp(pack, m.pubId));
  for (const b of BUNDLED_BOOKS) books.set(b.id, bookFromText({ ...b, raw: read(`assets/books/${b.file}.ybk`), source: "Bundled public-domain text" }));
  const passages = JSON.parse(read("symbolic_memory/spiritual_index.json")).passages;
  const notes = JSON.parse(read("symbolic_memory/books_index.json")).passages;
  let scriptureIndex = null;
  try {
    const bytes = fs.readFileSync(path.join(ROOT, "assets/meaning/scripture.i8"));
    const index = unpackIndex(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    if (index.rows === passages.length) scriptureIndex = index;
  } catch {
    scriptureIndex = null;
  }
  cached = { books, passages, notes, scriptureIndex, verses: verseSources(passages) };
  return cached;
}

/** A saved-document fixture (plain text file) as the phone would hold it after a download. */
export function documentFromText(file, { id, title, pageKind = "page" }) {
  const raw = fs.readFileSync(path.isAbsolute(file) ? file : path.join(ROOT, file), "utf8");
  const book = bookFromText({ id: `doc:${id}`, title, raw });
  return { meta: { id, title, pageKind }, book: { ...book, docId: id, pageKind } };
}

/** Plain sources (manuals, plain books, notes, documents) for the reasoner, built from the node library. */
export function nodeSources({ docs = [] } = {}) {
  const lib = loadNodeLibrary();
  const out = [];
  for (const [id, book] of lib.books) {
    if (lib.verses.has(id)) continue; // scripture and philosophy are read verse by verse
    const s = bookSource(book);
    if (s) out.push(s);
  }
  for (const d of docs) {
    const s = bookSource(d.book);
    if (s) out.push({ ...s, id: `doc:${d.meta.id}`, docId: d.meta.id, readerId: `doc:${d.meta.id}`, title: d.meta.title, kind: "document" });
  }
  const notes = notesSource(lib.notes);
  if (notes) out.push(notes);
  return out;
}
