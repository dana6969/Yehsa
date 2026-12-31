// "Also in your library" after an answer (#53), on the JS thread: the first answer loads and
// word-indexes the library (warm), then each answer runs groundedCandidates + composeGrounded.
// The model runs on a worker thread (as on the phone). Box numbers, NOT a phone.
// Usage: node tools/perf/bench_passages.mjs [out.json]
import fs from "node:fs";
import { BENCH_QUESTIONS } from "../../symbolic/integrated/bench_questions.js";
import { composeGrounded, groundedCandidates } from "../../symbolic/integrated/grounded_answer.js";
import { indexOf } from "../../symbolic/reasoning/doc_reasoner.js";
import { getVector, hasVector, putVector } from "../../symbolic/meaning/vector_cache.js";
import { loadLibrary } from "../../eval/integrated/library_node.mjs";
import { ask } from "../../symbolic/ask.js";
import { workerEmbedder } from "./embed_worker.mjs";

const out = process.argv[2] || null;
const embedder = workerEmbedder(process.cwd());
await embedder.embed(["warm"], { maxLength: 96 });
const r = (x) => Math.round(x * 10) / 10;

const tw = performance.now();
const pack = loadLibrary();
const loadMs = performance.now() - tw;
const ti = performance.now();
pack.forEach(indexOf);
const indexMs = performance.now() - ti;

const rows = [];
for (const item of BENCH_QUESTIONS) {
  const core = ask(item.q);
  const [qv] = await embedder.embed([item.q], { maxLength: 96 });
  putVector(`q:${item.q}`, qv);
  const a = performance.now();
  const step = groundedCandidates(item.q, core, { sources: pack, queryVector: qv });
  const candMs = performance.now() - a;
  const need = step.candidates.filter((c) => c.via === "word index" && !hasVector(`p:${c.text}`)).map((c) => c.text);
  if (need.length) {
    const vecs = await embedder.embed(need, { maxLength: 96 });
    need.forEach((t, i) => putVector(`p:${t}`, vecs[i]));
  }
  const b = performance.now();
  composeGrounded(item.q, core, { candidates: step.candidates, queryVector: qv, passageVector: (t) => getVector(`p:${t}`) });
  const compMs = performance.now() - b;
  rows.push({ q: item.q, candidatesMs: r(candMs), composeMs: r(compMs), embedded: need.length });
}
const sync = rows.map((x) => x.candidatesMs + x.composeMs).sort((a, b) => a - b);
const report = {
  where: "box, NOT a phone",
  firstAnswerLibraryLoadMs: r(loadMs), firstAnswerLibraryIndexMs: r(indexMs),
  perAnswerSyncMedianMs: r(sync[Math.floor(sync.length / 2)]), perAnswerSyncMaxMs: r(sync.at(-1)),
  rows
};
console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
process.exit(0);
