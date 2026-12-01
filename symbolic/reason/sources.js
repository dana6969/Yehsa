// Native reasoning: the sources the reasoner reads, in one shape.
//   { id, title, kind: "verses"|"book"|"document"|"notes", domain, readerId, chunks: [{ id, text, ref?, page?, row? }] }
// Scripture and philosophy books are read verse by verse from the spiritual index (the same passages
// the exact-citation path and the meaning index use, so refs and vector rows line up). Plain books,
// the Army manuals, saved documents and the field notes are read section by section.
// Pure: no storage, no network.
import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { KJV_NAMES } from "../library/exact_ref.js";
import { sourceFromBook, sourceFromNotes } from "../reasoning/sources.js";

/** The reader book a spiritual-index title belongs to ("Tao Te Ching (Legge)" -> book:tao). */
export function bookIdForTitle(title) {
  const t = String(title || "").toLowerCase();
  for (const b of BUNDLED_BOOKS) {
    if ((b.aliases || []).some((a) => new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t))) return b.id;
  }
  if (/\bbible\b|\bkjv\b/.test(t)) return "book:kjv";
  return null;
}

/** What kind of knowledge a source holds, for "connect concepts across domains". */
export function domainOf(source) {
  const id = String(source?.id || "");
  if (id === "book:kjv" || id.startsWith("scripture:")) return "scripture";
  if (/^book:(?:tao|gita|dhammapada|kybalion|hermetica|barddas)$/.test(id)) return "philosophy";
  if (id.startsWith("atp:")) return "field manual";
  if (id === "notes:field") return "field notes";
  if (id === "book:us-constitution") return "law";
  if (id === "book:great-war-5") return "history";
  if (id.startsWith("doc:") || id.startsWith("imported:")) {
    const t = String(source?.title || "").toLowerCase();
    if (/encyclop|history|world|ancient|empire|war/.test(t)) return "reference";
    if (/law|constitution|code|statute|court|act\b|regulation/.test(t)) return "law";
    if (/manual|field|survival|first aid|medical|guide/.test(t)) return "field manual";
    return "document";
  }
  return "book";
}

const verseCache = new WeakMap();

/** Verse sources by reader book id, built once per passages array. */
export function verseSources(passages) {
  if (!Array.isArray(passages) || !passages.length) return new Map();
  const hit = verseCache.get(passages);
  if (hit) return hit;
  const by = new Map();
  passages.forEach((p, row) => {
    const id = bookIdForTitle(p?.title);
    if (!id || !p?.text) return;
    if (!by.has(id)) {
      const entry = BUNDLED_BOOKS.find((b) => b.id === id);
      by.set(id, { id, title: p.title, bookTitle: entry?.title || p.title, kind: "verses", readerId: id, version: "", chunks: [] });
    }
    by.get(id).chunks.push({ id: `v${row}`, row, ref: p.ref, text: p.text });
  });
  for (const s of by.values()) {
    s.version = `v${s.chunks.length}`;
    s.domain = domainOf(s);
  }
  verseCache.set(passages, by);
  return by;
}

/** The 66 KJV file titles in book order, read from the passages themselves ("The Gospel According to Saint John"). */
function kjvTitles(kjv) {
  const out = [];
  const seen = new Set();
  for (const c of kjv.chunks) {
    const t = String(c.ref || "").replace(/\s+\d+:\d+(?:\s+part\s+\d+)?$/, "");
    if (!seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

/** One Bible book ("scripture:john" -> John) as its own source, or null. */
export function bibleBookSource(kjv, catalogSource) {
  if (!kjv?.chunks?.length || !catalogSource) return null;
  const titles = kjvTitles(kjv);
  if (titles.length !== KJV_NAMES.length) return null;
  const name = String(catalogSource.title || "").toLowerCase();
  const named = KJV_NAMES.map((n, i) => [n.toLowerCase(), i]);
  let picks = named.filter(([n]) => n === name);
  // "Corinthians" with no number: both letters.
  if (!picks.length) picks = named.filter(([n]) => n.replace(/^\d\s+/, "") === name);
  const wanted = new Set(picks.map(([, i]) => titles[i]));
  if (!wanted.size) return null;
  const chunks = kjv.chunks.filter((c) => wanted.has(String(c.ref || "").replace(/\s+\d+:\d+(?:\s+part\s+\d+)?$/, "")));
  if (!chunks.length) return null;
  // allChunks: exact places ("Psalms 23:1") are read against the whole Bible, whose book order they need.
  return { ...kjv, id: catalogSource.id, title: kjv.title, bookTitle: catalogSource.title, chunks, allChunks: kjv.chunks, version: `b${chunks.length}`, domain: "scripture", subTitle: catalogSource.title };
}

export function bookSource(book) {
  const s = sourceFromBook(book);
  if (!s) return null;
  return { ...s, pages: book.pages, kind: String(s.id).startsWith("doc:") ? "document" : "book", domain: domainOf(s) };
}

export function notesSource(passages) {
  const s = sourceFromNotes(passages);
  return s ? { ...s, kind: "notes", domain: "field notes" } : null;
}

/** Library entries the reasoner can read without a download (ids), for the whole-library questions. */
export const LIBRARY_IDS = [...MANUALS.map((m) => m.id), ...BUNDLED_BOOKS.map((b) => b.id)];
