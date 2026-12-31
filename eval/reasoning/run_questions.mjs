// Runs Yehsa's native reasoning on a JSONL file of questions and writes JSON results.
// Usage: node eval/reasoning/run_questions.mjs <questions.jsonl> <out.json> [--words-only]
//   each input line: {"q": "..."} (any other fields, such as "id", are copied through)
// Every question goes through the same route the phone's Ask tab uses (routeAsk). Questions routed to
// reasoning are answered by symbolic/reason with the bundled library, the downloaded-document fixtures
// in eval/reasoning/box_engine.mjs, and the bge-small model through onnxruntime-node (--words-only:
// no model). Others are reported with route "core" (or the route they took) and no reasoning.
// Box timings (x86 node), NOT phone numbers.
import fs from "fs";
import os from "os";
import { makeEngine } from "./box_engine.mjs";
import { universalProblems } from "./checks.mjs";

const [inFile, outFile] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!inFile || !outFile) {
  console.error("usage: node eval/reasoning/run_questions.mjs <questions.jsonl> <out.json> [--words-only]");
  process.exit(2);
}
const items = fs.readFileSync(inFile, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
  const j = JSON.parse(l);
  if (typeof j.q !== "string") throw new Error(`line ${i + 1}: no "q"`);
  return j;
});
const engine = await makeEngine(process.argv.includes("--words-only") ? { meaning: false } : {});
const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];
const results = [];
for (const item of items) {
  // eslint-disable-next-line no-await-in-loop
  const got = await engine.answer(item.q);
  const res = got.result;
  results.push({
    ...item,
    route: got.route,
    reasoned: Boolean(res),
    answered: Boolean(res?.answered),
    text: res?.text || null,
    intents: res?.reasoning?.intents || null,
    quotes: (res?.passages || []).map((p) => ({ n: p.n, source: p.title, where: p.where, readerId: p.readerId, page: p.page, exact: p.exact, text: p.text })),
    citations: (res?.citations || []).map((c) => ({ n: c.n, sourceId: c.sourceId, ref: c.ref, page: c.page, chunkId: c.chunkId, start: c.start, end: c.end, verified: c.verified, exact: c.exact })),
    analysis: res?.reasoning?.analysis || [],
    confidence: res?.reasoning?.confidence || null,
    missing: res?.reasoning?.missing || [],
    dropped: res?.reasoning?.dropped ?? null,
    problems: res ? universalProblems(res, titles) : [],
    ms: Object.fromEntries(Object.entries(got.ms || {}).map(([k, v]) => [k, Math.round(v * 10) / 10]))
  });
}
const out = {
  where: `box x86 (${os.cpus()[0]?.model}, node ${process.version}) - NOT a phone`,
  meaning: engine.meaning,
  version: results.find((r) => r.reasoned) ? "nr1" : "nr1",
  count: results.length,
  reasoned: results.filter((r) => r.reasoned).length,
  results
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ count: out.count, reasoned: out.reasoned, meaning: out.meaning, out: outFile }));
