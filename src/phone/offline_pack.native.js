import * as fs from "expo-file-system";
import { MODEL_BYTES, MODEL_URL, verifyPack } from "../../symbolic/offline_chat.js";

export const supported = Boolean(fs.documentDirectory);
const file = fs.documentDirectory + "yehsa-smollm2-135m-q4.gguf";
const partial = file + ".partial";
let busy = false;
let current = null;
let cancelled = false;

export async function installed() {
  const info = await fs.getInfoAsync(file);
  return info.exists && info.size === MODEL_BYTES;
}

async function exclusive(fn) {
  if (busy) throw new Error("Wait for the current operation.");
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

export function install() {
  return exclusive(async () => {
    await fs.deleteAsync(partial, { idempotent: true });
    if (await installed()) return;
    if (await fs.getFreeDiskStorageAsync() < MODEL_BYTES + 32 * 1024 * 1024) throw new Error("storage");
    try {
      const result = await fs.downloadAsync(MODEL_URL, partial);
      const info = await fs.getInfoAsync(partial);
      if (result.status !== 200 || !await verifyPack(info.size, (position, length) =>
        fs.readAsStringAsync(partial, { encoding: fs.EncodingType.Base64, position, length })
      )) throw new Error("verification");
      await fs.deleteAsync(file, { idempotent: true });
      await fs.moveAsync({ from: partial, to: file });
    } finally {
      await fs.deleteAsync(partial, { idempotent: true });
    }
  });
}

export function remove() {
  return exclusive(async () => {
    for (const uri of [file, partial]) await fs.deleteAsync(uri, { idempotent: true });
  });
}

export function cancel() {
  cancelled = true;
  current?.stopCompletion().catch(() => {});
}

export function generate(messages) {
  return exclusive(async () => {
    cancelled = false;
    if (!await installed() || cancelled) throw new Error("missing");
    // Load native code only on demand. Never pass it a URL or invoke any model tools.
    const { initLlama } = require("llama.rn");
    const context = await initLlama({ model: file, n_ctx: 2048, n_threads: 2, n_gpu_layers: 0, use_mmap: true, use_mlock: false });
    current = context;
    try {
      const { tokens } = await context.tokenize(messages.map(m => m.content).join("\n"));
      if (tokens.length > 1600) throw new Error("length");
      if (cancelled) throw new Error("cancelled");
      const result = await context.completion({
        messages, n_predict: 256, temperature: 0, stop: ["<|im_end|>", "<|im_start|>", "<|endoftext|>", "</s>"]
      });
      if (cancelled) throw new Error("cancelled");
      return result.text;
    } finally {
      current = null;
      await context.release();
    }
  });
}
