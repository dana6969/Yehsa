// Box (x86) run of the integrated-answer benchmark. Real calls, real clocks; NOT phone numbers.
// Usage: node eval/integrated/bench_box.mjs <out.json> [--fuse <model-label> <llama-server-url>]
// The phone runs the same set from About > AI speed test (src/phone/BenchScreen.js).
import fs from "fs";
import os from "os";
import { BENCH_QUESTIONS } from "../../symbolic/integrated/bench_questions.js";
import { runBench } from "../../symbolic/integrated/bench_core.js";
import { checkFused, fusionMessages, fusionPassages, FUSION_LIMITS } from "../../symbolic/integrated/fusion.js";

const out = process.argv[2];
if (!out) throw new Error("usage: node eval/integrated/bench_box.mjs <out.json> [--fuse label url]");
const fuseAt = process.argv.indexOf("--fuse");
const fuseLabel = fuseAt > 0 ? process.argv[fuseAt + 1] : null;
const fuseUrl = fuseAt > 0 ? process.argv[fuseAt + 2] : null;

// Count (and refuse) any network use during the run: no silent cloud fallback.
let netCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => {
  if (fuseUrl && String(url).startsWith(fuseUrl)) return realFetch(url, ...rest); // the local llama-server on this box
  netCalls += 1;
  throw new Error(`network blocked during bench: ${url}`);
};

function memory() {
  const status = fs.readFileSync("/proc/self/status", "utf8");
  const rss = Number(status.match(/VmRSS:\s+(\d+)/)?.[1] || 0) * 1024;
  return { rssBytes: rss, availBytes: os.freemem(), totalBytes: os.totalmem() };
}

let lib = null;
let deps = null;
async function load() {
  if (deps) return deps;
  const [{ askWithMeaning }, G, { loadLibrary }, { indexOf }, vc, { meaningContext }, { loadNodeEmbedder }, { scripturePassages }] = await Promise.all([
    import("../../symbolic/ask.js"),
    import("../../symbolic/integrated/grounded_answer.js"),
    import("./library_node.mjs"),
    import("../../symbolic/reasoning/doc_reasoner.js"),
    import("../../symbolic/meaning/vector_cache.js"),
    import("../../symbolic/meaning/meaning_node.js"),
    import("../../symbolic/meaning/embed_node.js"),
    import("../../symbolic/spiritual_answer.js")
  ]);
  deps = { askWithMeaning, G, loadLibrary, indexOf, vc, meaningContext, loadNodeEmbedder, scripturePassages };
  return deps;
}

const io = {
  now: () => performance.now(),
  memory,
  network: () => netCalls,
  async core(q) {
    const d = await load();
    return d.askWithMeaning(q);
  },
  async ground(q, core) {
    const d = await load();
    if (!lib) {
      lib = d.loadLibrary();
      lib.forEach(d.indexOf);
    }
    const ctx = d.meaningContext({ scripturePassages: d.scripturePassages() });
    const qv = d.vc.getVector(`q:${q}`);
    const step = d.G.groundedCandidates(q, core, { sources: lib, scripture: ctx.scripture, queryVector: qv });
    const need = step.candidates.filter((c) => c.via === "word index" && !d.vc.hasVector(`p:${c.text}`)).map((c) => c.text);
    if (need.length && qv) {
      const emb = await d.loadNodeEmbedder();
      const vecs = await emb.embed(need, { maxLength: 96 });
      need.forEach((t, i) => d.vc.putVector(`p:${t}`, vecs[i]));
    }
    return d.G.composeGrounded(q, core, { candidates: step.candidates, queryVector: qv, passageVector: (t) => d.vc.getVector(`p:${t}`) });
  },
  async fuse(q, composed) {
    const passages = fusionPassages(composed);
    const started = performance.now();
    const res = await globalThis.fetch(`${fuseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: fusionMessages(q, passages), max_tokens: FUSION_LIMITS.maxTokens, temperature: 0.1, stream: true, cache_prompt: false })
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = "";
    let first = null;
    let timings = null;
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        const j = JSON.parse(data);
        const piece = j.choices?.[0]?.delta?.content || "";
        if (piece && first == null) first = performance.now() - started;
        text += piece;
        if (j.timings) timings = j.timings;
      }
    }
    const totalMs = performance.now() - started;
    return { model: fuseLabel, text, firstTokenMs: first, totalMs, promptMs: timings?.prompt_ms ?? null, promptTokens: timings?.prompt_n ?? null, tokens: timings?.predicted_n ?? null, checked: checkFused(text, q, passages) };
  }
};

const report = await runBench(BENCH_QUESTIONS, io, { fuse: Boolean(fuseUrl) });
report.where = `box x86 (${os.cpus()[0]?.model}, ${os.cpus().length} cores, node ${process.version}) - NOT a phone`;
report.fuseModel = fuseLabel;
fs.writeFileSync(out, JSON.stringify(report, null, 2));
const { rows, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
