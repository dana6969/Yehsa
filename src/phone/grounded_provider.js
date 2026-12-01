// Phone side of Yehsa's integrated answer (symbolic/integrated/grounded_answer.js): loads the
// library the answer reads by words (the two Army manuals, the bundled history and law books, and
// documents you downloaded), embeds the few candidate sentences with the meaning model Ask already
// loaded, and returns the passages to show under the core answer. Never at launch, never on
// getMappedAction's path, and nothing touches the network.
import { composeGrounded, groundedCandidates } from "../../symbolic/integrated/grounded_answer.js";
import { indexOf } from "../../symbolic/reasoning/doc_reasoner.js";
import { sourceFromBook } from "../../symbolic/reasoning/sources.js";
import { getVector, hasVector, putVector } from "../../symbolic/meaning/vector_cache.js";
import { docSource, savedDocs } from "./reasoning_sources.js";
import { loadBook } from "./library_source.js";
import { embedNotes, loadedScripture } from "./meaning_provider";
import { libraryPassagesOn, loadLibraryPassagesSetting } from "./library_passages_setting.js";

export const WORD_LIBRARY = ["atp:atp-3-50.21", "atp:atp-4-02.11", "book:great-war-5", "book:us-constitution"];
export const GROUNDED_BUDGET_MS = 1500;

let libraryJob = null;
let librarySeen = "";

// One turn of the JS thread between books, so loading and word-indexing the library is a few short
// steps instead of one long freeze (R16.1).
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

function docsKey() {
  return savedDocs().map((d) => `${d.id}:${d.sections || ""}`).join("|");
}

/** The word-index library, built once per session (and again when downloaded documents change). */
export function warmLibrary() {
  const key = docsKey();
  if (libraryJob && key === librarySeen) return libraryJob;
  librarySeen = key;
  libraryJob = (async () => {
    const out = [];
    for (const id of WORD_LIBRARY) {
      // eslint-disable-next-line no-await-in-loop
      const book = await loadBook(id).catch(() => null);
      // eslint-disable-next-line no-await-in-loop
      await nextTurn();
      const s = sourceFromBook(book);
      if (s) {
        // eslint-disable-next-line no-await-in-loop
        await nextTurn();
        indexOf(s);
        out.push(s);
      }
    }
    for (const meta of savedDocs()) {
      // eslint-disable-next-line no-await-in-loop
      await nextTurn();
      // eslint-disable-next-line no-await-in-loop
      const s = await docSource(meta).catch(() => null);
      if (s && !s.empty) {
        // eslint-disable-next-line no-await-in-loop
        await nextTurn();
        indexOf(s);
        out.push(s);
      }
    }
    return out;
  })().catch(() => []);
  return libraryJob;
}

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

/**
 * The library passages for a core answer, or null when nothing grounded is found, the answer kind
 * is one that must stay alone (safety, medical, numbers), or the budget runs out.
 * Returns { passages, lead, ms } where passages are composeGrounded quotes.
 */
export async function libraryPassages(question, core, { budgetMs = GROUNDED_BUDGET_MS, now = () => Date.now(), isStale = () => false, afterRender = null } = {}) {
  // Settings > Intelligence & Learning > "Also in your library" (on by default). Off: add nothing.
  await loadLibraryPassagesSetting();
  if (!libraryPassagesOn()) return null;
  // The core answer paints first; a newer question cancels this one before any heavy step.
  if (typeof afterRender === "function") await afterRender();
  if (isStale()) return null;
  const started = now();
  const job = (async () => {
    const sources = await warmLibrary();
    if (isStale()) return null;
    await nextTurn();
    if (isStale()) return null;
    const queryVector = getVector(`q:${question}`);
    const scripture = core?.kind === "spiritual" ? await loadedScripture() : null;
    const step = groundedCandidates(question, core, { sources, scripture, queryVector });
    if (!step.gate.ok || !step.candidates.length) return null;
    if (isStale()) return null;
    const need = step.candidates.filter((c) => c.via === "word index" && !hasVector(`p:${c.text}`)).map((c) => c.text);
    if (need.length && queryVector) {
      const got = await embedNotes(need).catch(() => null);
      if (got?.vectors) need.forEach((t, i) => putVector(`p:${t}`, got.vectors[i]));
    }
    if (isStale()) return null;
    const composed = composeGrounded(question, core, { candidates: step.candidates, queryVector, passageVector: (t) => getVector(`p:${t}`) });
    return composed.added ? { passages: composed.quotes, lead: Boolean(composed.lead), composed } : null;
  })().catch(() => null);
  const got = await Promise.race([job, timeout(budgetMs)]);
  return got ? { ...got, ms: now() - started } : null;
}
