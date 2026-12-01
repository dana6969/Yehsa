// BENCHMARK BUILD ONLY: the speed test's small-model step. llama.rn (llama.cpp) runs the bundled
// Qwen2.5-0.5B-Instruct Q4_0 on the CPU, offline, to fuse the passages Yehsa already retrieved into
// two short sentences, so the phone can show whether a model can meet the 2 s target. Ask never
// calls this. Loaded only when "Run with small model" is tapped.
import { requireOptionalNativeModule } from "expo";
import * as FileSystem from "expo-file-system";
import { checkFused, fusionMessages, fusionPassages, FUSION_LIMITS } from "../../symbolic/integrated/fusion.js";

const asset = requireOptionalNativeModule("YehsaLlmAsset");
const MODEL = { file: "qwen2.5-0.5b-instruct-q4_0.gguf", bytes: 428730208, assetPath: "llm/qwen2.5-0.5b-instruct-q4_0.gguf", name: "Qwen2.5-0.5B-Instruct Q4_0 (Apache-2.0)" };

let ctx = null;

function plain(uri) {
  return String(uri).replace(/^file:\/\//, "");
}

export async function benchFusion() {
  if (!asset) return { ok: false, reason: "The small model's native module is not in this build." };
  const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
  const dir = `${FileSystem.documentDirectory}llm/`;
  const uri = `${dir}${MODEL.file}`;
  const started = now();
  let copyMs = 0;
  try {
    const info = await FileSystem.getInfoAsync(uri).catch(() => ({ exists: false }));
    if (!(info.exists && info.size === MODEL.bytes)) {
      if (asset.assetSize(MODEL.assetPath) < 0) return { ok: false, reason: "The small model is not bundled in this APK." };
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const c0 = now();
      await asset.copyAsset(MODEL.assetPath, plain(uri));
      copyMs = now() - c0;
    }
    const l0 = now();
    if (!ctx) {
      const { initLlama } = require("llama.rn");
      const cores = asset.memory?.()?.cores || 8;
      ctx = await initLlama({ model: uri, n_ctx: 1024, n_batch: 256, n_threads: Math.max(2, Math.min(4, cores - 2)), n_gpu_layers: 0, use_mmap: true, use_mlock: false });
    }
    const loadMs = Math.round(now() - l0);
    return {
      ok: true,
      model: MODEL.name,
      fileMB: Math.round(MODEL.bytes / 1048576),
      loadMs,
      copyMs: Math.round(copyMs),
      setupMs: Math.round(now() - started),
      async fuse(question, composed) {
        const passages = fusionPassages(composed);
        const t0 = now();
        let first = null;
        const out = await ctx.completion({
          messages: fusionMessages(question, passages),
          n_predict: FUSION_LIMITS.maxTokens,
          temperature: 0.1,
          top_k: 40,
          top_p: 0.9,
          penalty_repeat: 1.1
        }, () => {
          if (first == null) first = now() - t0;
        });
        const text = out?.text || "";
        return {
          model: MODEL.name,
          text,
          firstTokenMs: first,
          totalMs: now() - t0,
          promptMs: out?.timings?.prompt_ms ?? null,
          promptTokens: out?.timings?.prompt_n ?? null,
          tokens: out?.timings?.predicted_n ?? null,
          checked: checkFused(text, question, passages)
        };
      }
    };
  } catch (err) {
    return { ok: false, reason: `The small model could not start: ${err?.message || err}` };
  }
}
benchFusion.available = Boolean(asset);
