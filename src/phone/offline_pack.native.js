import * as fs from "expo-file-system";
import { MODEL_BYTES, MODEL_URL, verifyPack } from "../../symbolic/offline_chat.js";

export const supported = Boolean(fs.documentDirectory);
const file = `${fs.documentDirectory || ""}yehsa-smollm2-135m-q4.gguf`;
const partial = `${file}.partial`;
let busy = false;
let current = null;
let cancelled = false;

function pathsReady() {
  return Boolean(fs.documentDirectory);
}

export async function installed() {
  if (!pathsReady()) return false;
  try {
    const info = await fs.getInfoAsync(file);
    return Boolean(info.exists && info.size === MODEL_BYTES);
  } catch {
    return false;
  }
}

async function exclusive(fn) {
  if (busy) throw new Error("Wait for the current operation.");
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

async function freeBytes() {
  try {
    return await fs.getFreeDiskStorageAsync();
  } catch {
    return null;
  }
}

export function install() {
  return exclusive(async () => {
    if (!pathsReady()) throw new Error("storage");
    await fs.deleteAsync(partial, { idempotent: true });
    if (await installed()) return;
    const free = await freeBytes();
    if (free != null && free < MODEL_BYTES + 32 * 1024 * 1024) throw new Error("storage");
    try {
      const task = fs.createDownloadResumable(MODEL_URL, partial);
      const result = await task.downloadAsync();
      const info = await fs.getInfoAsync(partial);
      if (!result || result.status !== 200 || !info.exists || !await verifyPack(info.size, (position, length) =>
        fs.readAsStringAsync(partial, { encoding: fs.EncodingType.Base64, position, length })
      )) throw new Error("verification");
      await fs.deleteAsync(file, { idempotent: true });
      await fs.moveAsync({ from: partial, to: file });
    } catch (error) {
      await fs.deleteAsync(partial, { idempotent: true }).catch(() => {});
      throw error;
    } finally {
      await fs.deleteAsync(partial, { idempotent: true }).catch(() => {});
    }
  });
}

export function remove() {
  return exclusive(async () => {
    if (!pathsReady()) return;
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
    let context = null;
    try {
      // Load native code only on demand. Never pass it a URL or invoke any model tools.
      const { initLlama } = require("llama.rn");
      context = await initLlama({ model: file, n_ctx: 2048, n_threads: 2, n_gpu_layers: 0, use_mmap: true, use_mlock: false });
      current = context;
      const { tokens } = await context.tokenize(messages.map(m => m.content).join("\n"));
      if (tokens.length > 1600) throw new Error("length");
      if (cancelled) throw new Error("cancelled");
      const result = await context.completion({
        messages, n_predict: 256, temperature: 0, stop: ["<|im_end|>", "<|im_start|>", "<|endoftext|>", "</s>"]
      });
      if (cancelled) throw new Error("cancelled");
      return result.text;
    } catch (error) {
      if (error?.message === "length" || error?.message === "cancelled" || error?.message === "missing") throw error;
      throw new Error("unavailable");
    } finally {
      current = null;
      if (context) await context.release().catch(() => {});
    }
  });
}
