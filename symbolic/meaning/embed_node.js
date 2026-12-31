// Node loader for the meaning matcher. Lazily imports onnxruntime-node the first time a
// question needs a vector. Never imported by symbolic_dictionary.js or getMappedAction.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createEmbedder, MODEL_INFO } from "./embedder.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MODEL_PATH = path.join(ROOT, "assets", "meaning", MODEL_INFO.file);

let pending = null;

export function modelAvailable() {
  return !process.env.YEHSA_MEANING_OFF && fs.existsSync(MODEL_PATH);
}

/** One thread unless YEHSA_MEANING_THREADS is set. Extra threads change float order between runs. */
export function meaningSessionOptions() {
  const asked = Number(process.env.YEHSA_MEANING_THREADS);
  const threads = Number.isInteger(asked) && asked > 0 ? asked : 1;
  return {
    graphOptimizationLevel: "all",
    intraOpNumThreads: threads,
    interOpNumThreads: 1
  };
}

export function loadNodeEmbedder(modelPath = MODEL_PATH) {
  if (pending) return pending;
  pending = (async () => {
    if (!modelAvailable()) return null;
    let ort;
    try {
      ort = (await import("onnxruntime-node")).default;
    } catch {
      return null;
    }
    const session = await ort.InferenceSession.create(modelPath, meaningSessionOptions());
    return createEmbedder({ ort, session });
  })().catch(() => null);
  return pending;
}
