// Dana's case on the box: two big downloaded documents whose meaning index was left pending, plus
// imported books, then the app opens. Measures what the JS thread and the CPU go through.
//   MODE=before : R16 behaviour (every pending job starts at launch, all at once; model on all cores,
//                 native batch 16; whole body re-sealed after every batch)
//   MODE=after  : R16.1 (index gate: nothing at launch; then on the charger one job at a time, paced;
//                 one-thread model session, batch 8; small delta checkpoints)
// Real books, real bundled model on a worker thread (as onnxruntime-react-native runs it), real
// sealing. Box numbers, NOT a phone. Usage: MODE=before|after node tools/perf/bench_launch.mjs <out.json> [capSeconds]
import fs from "node:fs";
import os from "node:os";
import nacl from "tweetnacl";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startLoopMonitor } from "./loop_monitor.mjs";
import { workerEmbedder } from "./embed_worker.mjs";

const MODE = process.env.MODE || "after";
// MODE=before runs the R16 code itself (ROOT = an R16 checkout, e.g. /workspace/yehsa-r16 at 6a98c1a).
const ROOT = path.resolve(process.env.ROOT || process.cwd());
const mod = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { createDocService } = await mod("symbolic/docs/doc_service.js");
const { MODEL_INFO } = await mod("symbolic/meaning/embedder.js");
const { createIndexGate } = MODE === "before" ? {} : await mod("symbolic/docs/index_gate.js");
const out = process.argv[2] || null;
const capMs = Number(process.argv[3] || 45) * 1000;
const DOCS = [
  { file: "symbolic_books/spiritual/kjv.txt", url: "https://books.example.org/big-1.txt", title: "Big document one (KJV text, 4.4 MB)" },
  { file: "symbolic_books/story_of_the_great_war_vol_v.txt", url: "https://books.example.org/big-2.txt", title: "Big document two (Great War vol. V)" }
];
const before = MODE === "before";
const embedder = workerEmbedder(process.cwd(), { threads: before ? os.cpus().length : 1 });
const nativeBatch = before ? 16 : 8;

const files = new Map();
const secrets = new Map();
let writes = 0;
let bytes = 0;
let embedCalls = 0;
let measuring = false;
let stopAll = false;
const io = (embed, gate) => ({
  getSecret: async (n) => secrets.get(n) || null,
  setSecret: async (n, v) => { secrets.set(n, v); },
  deleteSecret: async (n) => { secrets.delete(n); },
  readFile: async (n) => files.get(n) || null,
  writeFile: async (n, t) => { files.set(n, t); if (measuring) { writes += 1; bytes += t.length; } },
  deleteFile: async (n) => { files.delete(n); },
  fileSize: async (n) => (files.get(n) || "").length,
  fetchImpl: async (url, init = {}) => {
    const doc = DOCS.find((d) => d.url === url);
    const raw = fs.readFileSync(doc.file);
    const headers = { "content-type": "text/plain", "content-length": String(raw.length) };
    if ((init.method || "GET") === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(raw, { status: 200, headers });
  },
  embed,
  indexGate: gate || undefined,
  randomBytes: (n) => nacl.randomBytes(n)
});

// Downloaded with no model on the phone yet: word index sealed, meaning pending (as on Dana's phone).
const first = createDocService(io(null));
await first.load();
for (const d of DOCS) {
  const got = await first.download({ url: d.url, title: d.title, query: "x" });
  if (!got.ok) throw new Error(got.reason);
}
await embedder.embed(["warm up"], { maxLength: 96 });

const embed = async (texts) => {
  if (stopAll) return null;
  embedCalls += 1;
  return { model: MODEL_INFO.file, vectors: await embedder.embed(texts, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: nativeBatch }) };
};

async function phase(label, ms, gate, setup) {
  writes = 0; bytes = 0; embedCalls = 0;
  measuring = true;
  const cpu0 = process.cpuUsage();
  const mon = startLoopMonitor();
  const t0 = performance.now();
  await setup?.();
  while (performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100));
  const loop = mon.stop();
  const cpu = process.cpuUsage(cpu0);
  measuring = false;
  return {
    label, ...loop, embedCalls, writes, mbWritten: Math.round((bytes / 1048576) * 10) / 10,
    cpuCoresBusy: Math.round(((cpu.user + cpu.system) / 1000 / loop.wallMs) * 100) / 100,
    gate: gate?.status?.() || null
  };
}

const report = { mode: MODE, root: ROOT, where: `box ${os.cpus()[0]?.model} x${os.cpus().length}, node ${process.version} - NOT a phone`, docs: DOCS.map((d) => d.title), phases: [] };
let svc;
if (before) {
  svc = createDocService(io(embed));
  report.phases.push(await phase("launch + first 45 s (both pending jobs auto-resume at once)", capMs, null, () => svc.load()));
} else {
  // The phone's gate: default policy ("idle"), on battery, app just opened (launch counts as use).
  const gate = createIndexGate();
  report.policy = gate.status().policy;
  gate.noteInteraction();
  svc = createDocService(io(embed, gate));
  report.phases.push(await phase("launch, first 3.5 s (default policy, on battery)", 3500, gate, () => svc.load()));
  // Person scrolls/taps every second: nothing may run.
  const touches = setInterval(() => gate.noteInteraction(), 1000);
  report.phases.push(await phase("person using the phone (touch every 1 s), 15 s", 15000, gate));
  clearInterval(touches);
  gate.setInteracting(true);
  report.phases.push(await phase("person typing (keyboard open), 10 s", 10000, gate));
  gate.setInteracting(false);
  report.phases.push(await phase("idle on battery: one job at a time, paced, 45 s", capMs, gate));
  const taps = setInterval(() => gate.noteInteraction(), 1000);
  report.phases.push(await phase("person picks the phone up again mid-index (touch every 1 s), 15 s", 15000, gate));
  clearInterval(taps);
}
stopAll = true;
const status = DOCS.map((d, i) => svc.indexStatuses()[i]?.meaning);
report.meaningAfter = status;
console.log(JSON.stringify(report, null, 2));
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
process.exit(0);
