// Node loader for the phone's library (same builders the phone uses), for the integrated bench.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { BUNDLED_BOOKS, MANUALS, bookFromAtp, bookFromText } from "../../symbolic/library/library.js";
import { sourceFromBook } from "../../symbolic/reasoning/sources.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** The non-scripture library the integrated answer reads by words (scripture uses the meaning index). */
export const WORD_LIBRARY = ["atp:atp-3-50.21", "atp:atp-4-02.11", "book:great-war-5", "book:us-constitution"];

export function loadLibrary(ids = WORD_LIBRARY) {
  const pack = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/atp/atp_sections.json"), "utf8"));
  const out = [];
  for (const id of ids) {
    let book = null;
    if (id.startsWith("atp:")) book = bookFromAtp(pack, MANUALS.find((m) => m.id === id).pubId);
    else {
      const b = BUNDLED_BOOKS.find((x) => x.id === id);
      book = bookFromText({ ...b, raw: fs.readFileSync(path.join(ROOT, `assets/books/${b.file}.ybk`), "utf8"), source: "Bundled public-domain text" });
    }
    const s = sourceFromBook(book);
    if (s) out.push(s);
  }
  return out;
}
