// Core Ask cost per question on the JS thread (symbolic ask(), synchronous, meaning model off so
// only Yehsa's own core is timed). Same questions for every tree. Box numbers, NOT a phone.
// Usage: YEHSA_MEANING_OFF=1 node tools/perf/bench_ask.mjs <repoRoot> [out.json]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const root = path.resolve(process.argv[2] || ".");
const out = process.argv[3] || null;
const mod = (r, p) => import(pathToFileURL(path.join(r, p)).href);
const { buildQuestions } = await mod(here, "eval/questions.mjs");
const { DEV_SET } = await mod(here, "eval/dev_set.mjs");
const { BENCH_QUESTIONS } = await mod(here, "symbolic/integrated/bench_questions.js");
const questions = [
  ...buildQuestions().map((q) => q.prompt),
  ...DEV_SET.map((q) => q.prompt || q.q || q.question).filter(Boolean),
  ...BENCH_QUESTIONS.map((q) => q.q)
];
const { ask } = await mod(root, "symbolic/ask.js");
const t0 = performance.now();
ask("hello"); // module warm-up and lazy index loads
const warmMs = performance.now() - t0;
const times = [];
for (const q of questions) {
  const a = performance.now();
  try { ask(q); } catch { /* counted anyway */ }
  times.push(performance.now() - a);
}
const s = [...times].sort((a, b) => a - b);
const r = (x) => Math.round(x * 10) / 10;
const report = {
  root, questions: times.length, firstCallMs: r(warmMs),
  medianMs: r(s[Math.floor(s.length / 2)]), p90Ms: r(s[Math.floor(s.length * 0.9)]), p99Ms: r(s[Math.floor(s.length * 0.99)]), maxMs: r(s.at(-1)),
  over16: times.filter((t) => t > 16).length, over100: times.filter((t) => t > 100).length, over500: times.filter((t) => t > 500).length,
  totalMs: r(times.reduce((a, b) => a + b, 0)),
  slowest: questions.map((q, i) => [r(times[i]), q]).sort((a, b) => b[0] - a[0]).slice(0, 12)
};
console.log(JSON.stringify(report, null, 2));
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
process.exit(0);
