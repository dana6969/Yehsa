// R8: the sources the reasoner reads on this phone: saved documents (their sealed text), the
// books and manuals in the app, and the field notes. Loaded only for a named-document question or
// a broad synthesis question, never at launch and never on getMappedAction's path.
import { BUNDLED_BOOKS, MANUALS } from "../../symbolic/library/library.js";
import { sourceFromBook, sourceFromDoc, sourceFromNotes } from "../../symbolic/reasoning/sources.js";
import { SPIRITUAL_IDS } from "../../symbolic/reasoning/compare_sources.js";
import { documents } from "./documents.js";
import { loadBook } from "./library_source.js";

export function savedDocs() {
  return documents.snapshot().catalog?.docs || [];
}

/** One saved document as a source, or { empty: true } when it has no readable text. */
export async function docSource(meta) {
  const body = await documents.body(meta.id);
  if (!body?.pages?.length || !body.pages.some((p) => String(p || "").trim().length > 40)) return { empty: true };
  return sourceFromDoc(meta, body);
}

export async function allSources(fieldPassages, { onStep = null } = {}) {
  await documents.load().catch(() => {});
  const out = [];
  for (const meta of savedDocs()) {
    onStep?.(meta.title);
    // eslint-disable-next-line no-await-in-loop
    const s = await docSource(meta).catch(() => null);
    if (s && !s.empty) out.push(s);
  }
  for (const entry of [...MANUALS, ...BUNDLED_BOOKS]) {
    onStep?.(entry.title);
    // eslint-disable-next-line no-await-in-loop
    const book = await loadBook(entry.id).catch(() => null);
    const s = sourceFromBook(book);
    if (s) out.push(s);
  }
  const notes = sourceFromNotes(fieldPassages);
  if (notes) out.push(notes);
  return out;
}

/** Load document or book sources that a comparison cannot quote from the scripture index. */
export async function loadCompareSources(wanted) {
  const out = [];
  for (const src of wanted || []) {
    if (!src?.id) continue;
    if (SPIRITUAL_IDS.has(src.id) || String(src.id).startsWith("scripture:")) continue;
    if (src.kind === "document") {
      const id = src.docId || String(src.id).replace(/^doc:/, "");
      const meta = savedDocs().find((d) => d.id === id) || { id, title: src.title, pageKind: "page" };
      // eslint-disable-next-line no-await-in-loop
      const s = await docSource(meta).catch(() => null);
      if (s && !s.empty) out.push({ ...s, compareId: src.id });
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const book = await loadBook(src.id).catch(() => null);
    const s = sourceFromBook(book);
    if (s) out.push({ ...s, compareId: src.id });
  }
  return out;
}
