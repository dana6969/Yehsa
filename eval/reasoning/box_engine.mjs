// Box (x86, node) engine for the native reasoning layer: the same pure code the phone runs
// (symbolic/reason/*), the same library files, the same bge-small model through onnxruntime-node.
// Every timing is a real clock reading on this box. NOT phone numbers.
import { planReasoning, probePlan, probeSaysNone, singleSourceReads } from "../../symbolic/reason/reason.js";
import { runReasoning } from "../../symbolic/reason/run.js";
import { loadNodeLibrary, nodeSources, documentFromText } from "../../symbolic/reason/node_library.mjs";
import { loadNodeEmbedder, modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { MODEL_INFO } from "../../symbolic/meaning/embedder.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { libraryList } from "../../symbolic/library/library.js";
import { compareAnswer, SPIRITUAL_IDS } from "../../symbolic/reasoning/compare_sources.js";
import { sourceFromBook } from "../../symbolic/reasoning/sources.js";

// The downloaded documents a phone might hold, as fixtures (public-domain texts in eval/fixtures).
export const BOX_DOCS = [
  { file: "eval/fixtures/r8/world_history_excerpt.txt", id: "wells-history", title: "A Short History of the World (Wells)" },
  { file: "eval/fixtures/r9/wells_islam_excerpt.txt", id: "wells-islam", title: "Wells on the Rise of Islam" },
  { file: "eval/fixtures/r10/canning_manual.txt", id: "canning", title: "Home Canning Manual" }
];

export async function makeEngine({ docs = BOX_DOCS, meaning = modelAvailable() } = {}) {
  const t0 = performance.now();
  const L = loadNodeLibrary();
  const loaded = docs.map((d) => documentFromText(d.file, d));
  const lib = { verses: L.verses, plain: nodeSources({ docs: loaded }), scripture: L.scriptureIndex ? { index: L.scriptureIndex, passages: L.passages } : null };
  const entries = libraryList({ docs: loaded.map((d) => ({ id: d.meta.id, title: d.meta.title, pageKind: d.meta.pageKind })) });
  const docMetas = loaded.map((d) => ({ id: d.meta.id, title: d.meta.title, pageKind: d.meta.pageKind }));
  const books = new Map(L.books);
  for (const d of loaded) books.set(`doc:${d.meta.id}`, d.book);
  const libraryMs = performance.now() - t0;
  const embedder = meaning ? await loadNodeEmbedder() : null;
  const modelMs = performance.now() - t0 - libraryMs;
  const cache = new Map();

  // The Ask tab's side-by-side compare (compareInto): reached when a compare question has no plan
  // (a safety word, reasoning off) or reasoning answered nothing. Same pure code as the phone.
  function sideBySide(q, compare) {
    const docSources = [];
    for (const src of compare.sources) {
      if (SPIRITUAL_IDS.has(src.id) || String(src.id).startsWith("scripture:")) continue;
      const book = books.get(src.id) || books.get(`doc:${src.docId || String(src.id).replace(/^doc:/, "")}`);
      const s = book ? sourceFromBook(book) : null;
      if (s) docSources.push({ ...s, compareId: src.id });
    }
    const got = compareAnswer(q, { passages: L.passages, docSources, entries }, compare);
    if (!got) return null;
    return { ...got, passages: (got.hits || []).map((h, i) => ({ n: i + 1, text: h.text, title: h.title, where: h.symbol })) };
  }

  async function answer(q, { reasoning = true } = {}) {
    const a = performance.now();
    const route = routeAsk(q, { entries, docs: docMetas, reasoning });
    if (route?.kind === "compare" && !route.plan) return { route: "compare-side", plan: null, result: sideBySide(q, route.compare), ms: { plan: performance.now() - a } };
    if (!reasoning) return { route: route?.kind || "core", plan: null, result: null, ms: { plan: performance.now() - a } };
    // A one-source subject question the routes leave to the book or core path: the phone first checks
    // the source has anything on it (probePlan), and says "not enough evidence" when it has nothing.
    const probe = !route?.plan && (!route || (route.kind === "book" && route.book?.entry)) ? probePlan(q, { entries }) : null;
    const plan = route?.plan || probe || (route ? null : planReasoning(q, { entries }));
    if (!plan) return { route: route?.kind || "core", plan: null, result: null, ms: { plan: performance.now() - a } };
    const b = performance.now();
    const run = await runReasoning(plan, {
      lib,
      now: () => performance.now(),
      queryVector: embedder ? async (text) => {
        const key = `q:${text}`;
        if (!cache.has(key)) cache.set(key, (await embedder.embed([text], { maxLength: MODEL_INFO.queryMaxTokens }))[0]);
        return cache.get(key);
      } : null,
      passageVectors: embedder ? async (texts) => {
        const need = texts.filter((t) => !cache.has(`p:${t}`));
        if (!need.length) return;
        const vs = await embedder.embed(need, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: 16 });
        need.forEach((t, i) => cache.set(`p:${t}`, vs[i]));
      } : null,
      passageVector: (t) => cache.get(`p:${t}`) || null,
      book: async (id) => books.get(id) || null
    });
    if (route?.kind === "compare" && !run.result?.answered) return { route: "compare-side", plan, result: sideBySide(q, route.compare), ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total } };
    // v5: a one-source subject question (not the first-aid manual) is answered by the reading itself.
    if (probe && plan === probe && singleSourceReads(probe) && run.result?.answered) return { route: "single", plan, result: run.result, embedded: run.embedded, meaning: run.meaning, ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total, firstUseful: b - a + run.ms.firstUseful } };
    if (probe && plan === probe && !probeSaysNone(run.result)) return { route: route?.kind || "core", plan: null, result: null, ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total } };
    return { route: probe && plan === probe ? "probe" : route?.kind || "reason", plan, result: run.result, embedded: run.embedded, meaning: run.meaning, ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total, firstUseful: b - a + run.ms.firstUseful } };
  }
  return { answer, lib, entries, docMetas, books, meaning: Boolean(embedder), libraryMs, modelMs };
}
