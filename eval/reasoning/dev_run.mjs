// Runs the reasoning dev set (eval/reasoning/dev_set.mjs) on the box and writes the results.
// Usage: node eval/reasoning/dev_run.mjs [out.json]   (default eval/reasoning/dev_results.json)
// Exit code 1 when any item is wrong. Timings are box timings (x86 node), not phone numbers.
import fs from "fs";
import os from "os";
import { DEV_SET } from "./dev_set.mjs";
import { makeEngine } from "./box_engine.mjs";
import { universalProblems } from "./checks.mjs";

const out = process.argv[2] || "eval/reasoning/dev_results.json";
const engine = await makeEngine();
const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];

function check(item, got) {
  const problems = [];
  const routed = Boolean(got.plan);
  const res = got.result;
  if (item.route === "none") {
    if (routed) problems.push(`routed to reasoning (${got.route})`);
    return problems;
  }
  if (!routed) return [`not routed to reasoning (${got.route})`];
  if (!res?.answered && !item.low) problems.push("no quotes");
  problems.push(...universalProblems(res, titles));
  const cited = new Set((res?.citations || []).map((c) => c.sourceId));
  const missing = new Set((res?.reasoning?.missing || []).map((m) => m.id));
  for (const s of item.quoted || []) if (!cited.has(s)) problems.push(`${s} not quoted`);
  for (const s of item.missing || []) if (!missing.has(s)) problems.push(`${s} not reported missing`);
  for (const e of item.exact || []) {
    if (!(res?.citations || []).some((c) => c.sourceId === e.source && c.exact && String(c.ref).includes(e.ref))) problems.push(`exact ${e.source} ${e.ref} not quoted`);
  }
  if (item.low && res?.reasoning?.confidence?.level !== "Low") problems.push(`thin evidence but confidence ${res?.reasoning?.confidence?.level}`);
  return problems;
}

const rows = [];
for (const item of DEV_SET) {
  // eslint-disable-next-line no-await-in-loop
  const got = await engine.answer(item.q);
  const problems = check(item, got);
  rows.push({
    id: item.id,
    q: item.q,
    ok: problems.length === 0,
    problems,
    route: got.route,
    ms: got.ms?.total != null ? Math.round(got.ms.total) : Math.round(got.ms?.plan || 0),
    confidence: got.result?.reasoning?.confidence?.level || null,
    dropped: got.result?.reasoning?.dropped ?? null,
    analysis: (got.result?.reasoning?.analysis || []).map((a) => ({ type: a.type, text: a.text })),
    quotes: (got.result?.passages || []).map((p) => `[${p.n}] ${p.title}, ${p.where}${p.page ? ` (reader p. ${p.page})` : ""}: ${p.text.slice(0, 140)}`),
    missing: got.result?.reasoning?.missing || []
  });
}
const reasoned = rows.filter((r) => DEV_SET.find((d) => d.id === r.id).route === "reason");
const ms = reasoned.map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => ms[Math.min(ms.length - 1, Math.ceil((p / 100) * ms.length) - 1)];
const summary = {
  items: rows.length,
  correct: rows.filter((r) => r.ok).length,
  wrong: rows.filter((r) => !r.ok).length,
  droppedSentences: rows.reduce((s, r) => s + (r.dropped || 0), 0),
  withAnalysis: reasoned.filter((r) => r.analysis.length).length,
  reasonedP50Ms: pct(50),
  reasonedP90Ms: pct(90),
  where: `box x86 (${os.cpus()[0]?.model}, node ${process.version}) - NOT a phone`,
  meaning: engine.meaning
};
fs.writeFileSync(out, JSON.stringify({ summary, rows }, null, 2));
console.log(JSON.stringify(summary));
for (const r of rows.filter((x) => !x.ok)) console.log(`WRONG ${r.id}: ${r.problems.join("; ")}`);
process.exit(summary.wrong ? 1 : 0);
