// Box (x86, node) engine for the native reasoning layer: the same pure code the phone runs
// (symbolic/reason/*), the same library files, the same bge-small model through onnxruntime-node.
// Every timing is a real clock reading on this box. NOT phone numbers.
import { planReasoning, reasonCandidates, reasonCompose, evidenceVectors } from "../../symbolic/reason/reason.js";
import { loadNodeLibrary, nodeSources, documentFromText } from "../../symbolic/reason/node_library.mjs";
import { loadNodeEmbedder, modelAvailable } from "../../symbolic/meaning/embed_node.js";
import { MODEL_INFO } from "../../symbolic/meaning/embedder.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { libraryList } from "../../symbolic/library/library.js";
import { locatePage } from "../../symbolic/reason/locate.js";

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
    const plan = route?.kind === "reason" ? route.plan : (route ? null : planReasoning(q, { entries }));
    if (!plan) return { route: route?.kind || "core", plan: null, result: null, ms: { plan: performance.now() - a } };
    const b = performance.now();
    let qv = null;
    if (embedder) {
      const key = `q:${q}`;
      if (!cache.has(key)) cache.set(key, (await embedder.embed([q], { maxLength: MODEL_INFO.queryMaxTokens }))[0]);
      qv = cache.get(key);
    }
    const c = performance.now();
    const gathered = reasonCandidates(plan, lib, { queryVector: qv });
    const d = performance.now();
    const need = embedder ? gathered.needVectors.filter((t) => !cache.has(`p:${t}`)) : [];
    if (need.length) {
      const vs = await embedder.embed(need, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: 16 });
      need.forEach((t, i) => cache.set(`p:${t}`, vs[i]));
    }
    const e = performance.now();
    const pv = (t) => cache.get(`p:${t}`) || null;
    const result = reasonCompose(plan, gathered, { queryVector: qv, passageVector: pv, vectorOf: evidenceVectors(lib.scripture, pv) });
    const f = performance.now();
    // Reader places for verse quotes: found in the reader book's own pages (verbatim, spaces aside).
    for (const p of result.passages) {
      if (p.page || !p.readerId) continue;
      const book = books.get(p.readerId);
      const page = book ? locatePage(book, p.text) : null;
      if (page) p.page = page;
    }
    for (const c2 of result.citations) c2.page = c2.page || result.passages[c2.n - 1]?.page || null;
    const g = performance.now();
    return {
      route: "reason",
      plan,
      result,
      embedded: need.length,
      ms: { plan: b - a, queryVector: c - b, gather: d - c, embed: e - d, compose: f - e, locate: g - f, total: g - a, firstUseful: f - a }
    };
  }
  return { answer, lib, entries, docMetas, books, meaning: Boolean(embedder), libraryMs, modelMs };
}
