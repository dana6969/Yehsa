// Box (x86, node) run of the reasoning cases in the AI speed test (symbolic/reason/bench_reason.js).
// Real calls, real clocks. Labeled "box": these are NOT phone numbers.
// Usage: node eval/reasoning/bench_box.mjs <out.json>
import fs from "fs";
import os from "os";
import { runReasonBench, reasonBenchText } from "../../symbolic/reason/bench_reason.js";
import { makeEngine } from "./box_engine.mjs";
import { askWithMeaning } from "../../symbolic/ask.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";

const out = process.argv[2];
if (!out) throw new Error("usage: node eval/reasoning/bench_box.mjs <out.json>");
let netCalls = 0;
globalThis.fetch = async (url) => {
  netCalls += 1;
  throw new Error(`network blocked during bench: ${url}`);
};

const t0 = performance.now();
const engine = await makeEngine();
const loadMs = performance.now() - t0;
const report = await runReasonBench({
  now: () => performance.now(),
  routeKind: (q) => routeAsk(q, { entries: engine.entries, docs: engine.docMetas })?.kind || null,
  core: (q) => askWithMeaning(q),
  async reason(q) {
    const got = await engine.answer(q);
    return { route: got.route, result: got.result, meaning: Boolean(got.meaning) };
  }
});
report.where = `box x86 (${os.cpus()[0]?.model}, ${os.cpus().length} cores, node ${process.version}) - NOT a phone`;
report.loadMs = Math.round(loadMs);
report.meaning = engine.meaning;
report.networkRequests = netCalls;
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`box: ${reasonBenchText(report)}`);
console.log(JSON.stringify(report.rows.map((r) => [r.pass, r.id, r.ms, r.route, r.quotes, r.analysis, r.confidence]), null, 0));
