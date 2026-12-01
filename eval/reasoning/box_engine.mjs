// Box (x86, node) engine for the native reasoning layer: the same pure code the phone runs
// (symbolic/reason/*), the same library files, the same bge-small model through onnxruntime-node.
// Every timing is a real clock reading on this box. NOT phone numbers.
import { planReasoning, probePlan, probeSaysNone } from "../../symbolic/reason/reason.js";
import { runReasoning } from "../../symbolic/reason/run.js";
import { loadNodeLibrary, nodeSources, documentFromText } from "../../symbolic/reason/node_library.mjs";
import { loadNodeEmbedder, modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { MODEL_INFO } from "../../symbolic/meaning/embedder.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { libraryList } from "../../symbolic/library/library.js";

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

  async function answer(q) {
    const a = performance.now();
    const route = routeAsk(q, { entries, docs: docMetas });
    // A one-source subject question the routes leave to the book or core path: the phone first checks
    // the source has anything on it (probePlan), and says "not enough evidence" when it has nothing.
    const probe = !route?.plan && (!route || route.kind === "book") ? probePlan(q, { entries }) : null;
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
    if (probe && plan === probe && !probeSaysNone(run.result)) return { route: route?.kind || "core", plan: null, result: null, ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total } };
    return { route: probe && plan === probe ? "probe" : route?.kind || "reason", plan, result: run.result, embedded: run.embedded, meaning: run.meaning, ms: { plan: b - a, ...run.ms, total: b - a + run.ms.total, firstUseful: b - a + run.ms.firstUseful } };
  }
  return { answer, lib, entries, docMetas, books, meaning: Boolean(embedder), libraryMs, modelMs };
}
