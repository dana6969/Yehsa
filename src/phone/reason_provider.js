// Phone side of Yehsa's native reasoning layer (symbolic/reason/, docs/reasoning.md). Builds the
// library the reasoner reads (scripture and philosophy verse by verse, the manuals and plain books,
// downloaded documents, the field notes), embeds the question and the few candidate sentences with
// the meaning model Ask already uses, and returns the reasoned answer. Only when a question is
// routed to reasoning; never at launch, never on getMappedAction's path, nothing touches the network.
import booksIndex from "../../symbolic_memory/books_index.json";
import { runReasoning } from "../../symbolic/reason/run.js";
import { shapeReason } from "../../symbolic/reason/depth.js";
import { bookSource, domainOf, LIBRARY_IDS, notesSource, verseSources } from "../../symbolic/reason/sources.js";
import { getVector, putVector } from "../../symbolic/meaning/vector_cache.js";
import { docSource, savedDocs } from "./reasoning_sources.js";
import { loadBook } from "./library_source.js";
import { embedNotes, prepareMeaning } from "./meaning_provider";
import { loadScriptureIndex } from "./scripture_index";

// Kept so callers and the bench can still name a budget. The answer itself is step-capped
// inside runReasoning, so a busy phone does not drop vectors and give a different reply.
export const REASON_VECTOR_MS = 1200;
export const REASON_BUDGET_MS = 2500;

let libraryJob = null;
let librarySeen = "";

function docsKey() {
  return savedDocs().map((d) => `${d.id}:${d.sections || ""}`).join("|");
}

/** The reasoner's library, built once per session (and again when downloaded documents change). */
export function reasonLibrary() {
  const key = docsKey();
  if (libraryJob && key === librarySeen) return libraryJob;
  librarySeen = key;
  libraryJob = (async () => {
    const index = await loadScriptureIndex().catch(() => null);
    const verses = verseSources(index?.passages || []);
    const plain = [];
    for (const id of LIBRARY_IDS) {
      if (verses.has(id)) continue;
      // eslint-disable-next-line no-await-in-loop
      const s = bookSource(await loadBook(id).catch(() => null));
      if (s) plain.push(s);
    }
    for (const meta of savedDocs()) {
      // eslint-disable-next-line no-await-in-loop
      const s = await docSource(meta).catch(() => null);
      if (s && !s.empty) plain.push({ ...s, kind: "document", domain: domainOf({ ...s, kind: "document" }) });
    }
    const notes = notesSource(booksIndex.passages);
    if (notes) plain.push(notes);
    return { verses, plain, scripture: null, passages: index?.passages || [] };
  })().catch(() => null);
  return libraryJob;
}

/**
 * The reasoned answer for a routed plan, or null when the library could not be read.
 * The passages do not depend on how busy the phone is: every vector the plan asks for is embedded,
 * up to the step cap inside runReasoning. budgetMs is kept so older callers still pass.
 * Returns { result, ms, meaning, embedded } (runReasoning) with result the chat result shape.
 */
export async function reasonOnPhone(question, plan, { budgetMs = REASON_BUDGET_MS, now = () => Date.now() } = {}) {
  const started = now();
  void budgetMs;
  try {
    const lib = await reasonLibrary();
    if (!lib) return null;
    const got = await runReasoning(plan, {
      lib,
      now,
      queryVector: async (text) => {
        const ctx = await prepareMeaning(text, { spiritual: true, loadScripturePassages: loadScriptureIndex });
        if (!ctx) return null;
        if (ctx.scripture && !lib.scripture) lib.scripture = ctx.scripture;
        return getVector(`q:${text}`);
      },
      passageVectors: async (texts) => {
        const got = await embedNotes(texts);
        if (got?.vectors) texts.forEach((t, i) => putVector(`p:${t}`, got.vectors[i]));
      },
      passageVector: (t) => getVector(`p:${t}`),
      book: (id) => loadBook(id)
    });
    return got ? { ...got, wallMs: now() - started } : null;
  } catch {
    return null;
  }
}

/** A chat message for a reasoned result: Yehsa's labeled analysis as text, the quotes with Open buttons. */
export function reasonMessage(result, depth = "concise") {
  const shaped = shapeReason(result, depth);
  return {
    text: shaped.text,
    source: result.source,
    reader: null,
    reasoned: true,
    reasonDepth: shaped.depth,
    reasonResult: result,
    libraryPassages: shaped.passages.map((p) => ({ ...p, title: p.title, where: p.where })),
    libraryLead: true,
    libraryKicker: "From the sources, quoted as written",
    libraryNumbered: true,
    feedbackEligible: false,
    resultKind: result.kind
  };
}
