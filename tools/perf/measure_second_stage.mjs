// Before/after numbers for the second-stage UI (bcb69bc vs fb336af).
// Ask latency is the fixed development set in THIS repo (eval/dev_set.mjs), asked with ask()
// from --root, so both checkouts are scored on the same questions. Agents are off.
// Hot path is eval/hotpath.mjs inside --root (getMappedAction, 1000 lookups).
// No network. Meaning model stays off so the number is the core Ask path.
//
//   node tools/perf/measure_second_stage.mjs --root <checkout> --out <file.json>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const root = path.resolve(arg("root", here));
const out = arg("out", "");
const repeats = Number(arg("hot-repeats", "5")) || 5;

const ASK_CHILD = `
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
const root = process.env.MEASURE_ROOT;
const prompts = JSON.parse(process.env.MEASURE_PROMPTS);
const { ask } = await import(pathToFileURL(path.join(root, "symbolic/ask.js")).href);
const learn = path.join(root, ".measure-learning.json");
const owner = path.join(root, ".measure-owner.json");
const opts = { agents: false, learningPath: learn, ownerPath: owner };
ask("hello", opts);
const times = [];
let peakHeap = 0;
for (const prompt of prompts) {
  const t = process.hrtime.bigint();
  try { ask(prompt, opts); } catch { /* still timed */ }
  times.push(Number(process.hrtime.bigint() - t) / 1e6);
  const heap = process.memoryUsage().heapUsed;
  if (heap > peakHeap) peakHeap = heap;
}
times.sort((a, b) => a - b);
const at = (p) => times[Math.min(times.length - 1, Math.max(0, Math.ceil(p * times.length) - 1))];
const mem = process.memoryUsage();
const status = fs.readFileSync("/proc/self/status", "utf8");
const rssKb = Number((status.match(/VmRSS:\\s+(\\d+)/) || [])[1] || 0);
fs.rmSync(learn, { force: true });
fs.rmSync(owner, { force: true });
console.log("MEASURE " + JSON.stringify({
  questions: times.length,
  medianMs: at(0.5),
  p95Ms: at(0.95),
  heapUsed: mem.heapUsed,
  peakHeapUsed: peakHeap,
  rss: rssKb * 1024
}));
`;

const { DEV_SET } = await import(pathToFileURL(path.join(here, "eval/dev_set.mjs")).href);
const prompts = DEV_SET.map((q) => q.prompt).filter(Boolean);

const child = spawnSync(process.execPath, ["--input-type=module", "-e", ASK_CHILD], {
  cwd: root,
  env: { ...process.env, YEHSA_MEANING_OFF: "1", MEASURE_ROOT: root, MEASURE_PROMPTS: JSON.stringify(prompts) },
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024
});
if (child.status !== 0) {
  console.error(child.stderr || child.stdout);
  process.exit(child.status || 1);
}
const line = child.stdout.split("\n").map((row) => row.trim()).filter((row) => row.startsWith("MEASURE ")).at(-1);
if (!line) {
  console.error(child.stdout);
  console.error(child.stderr);
  throw new Error("ask measurement produced no MEASURE line");
}
const ask = JSON.parse(line.slice("MEASURE ".length));

const hotRuns = [];
for (let i = 0; i < repeats; i += 1) {
  const file = path.join(os.tmpdir(), `yehsa-hot-${process.pid}-${i}.json`);
  const hot = spawnSync(process.execPath, [path.join(root, "eval/hotpath.mjs"), file], {
    cwd: root,
    encoding: "utf8"
  });
  if (hot.status !== 0) {
    console.error(hot.stderr || hot.stdout);
    process.exit(hot.status || 1);
  }
  hotRuns.push(JSON.parse(fs.readFileSync(file, "utf8")));
  fs.rmSync(file, { force: true });
}
const hotMs = hotRuns.map((row) => row.lookupMs).sort((a, b) => a - b);
const medianHot = hotMs[Math.floor(hotMs.length / 2)];

let sha = "";
const rev = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
if (rev.status === 0) sha = rev.stdout.trim();

const report = {
  root,
  sha,
  node: process.version,
  host: `${os.platform()} ${os.release()} ${os.arch()}`,
  devSet: { file: "eval/dev_set.mjs", questions: prompts.length, ...ask },
  hotPath: {
    repeats,
    lookups: hotRuns[0]?.lookups,
    hits: hotRuns[0]?.hits,
    msPer1k: hotRuns.map((row) => row.lookupMs),
    medianMsPer1k: medianHot,
    perLookupMs: medianHot / (hotRuns[0]?.lookups || 1000)
  }
};
const json = JSON.stringify(report, null, 2);
if (out) fs.writeFileSync(out, json);
console.log(json);
