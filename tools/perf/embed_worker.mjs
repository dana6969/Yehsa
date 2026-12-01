// Runs the real bundled bge-small model in a worker thread, the way onnxruntime-react-native runs
// session.run on its own native thread (JSI AsyncWorker). The JS thread only does what the phone's
// JS thread does: tokenize nothing here, post texts, receive vectors.
import { parentPort, workerData, Worker } from "node:worker_threads";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

if (parentPort && workerData?.root) {
  if (workerData.threads) process.env.YEHSA_MEANING_THREADS = String(workerData.threads);
  const mod = (p) => import(pathToFileURL(path.join(workerData.root, p)).href);
  const { loadNodeEmbedder } = await mod("symbolic/meaning/embed_node.js");
  const embedder = await loadNodeEmbedder();
  parentPort.on("message", async ({ id, texts, maxLength, batchSize }) => {
    try {
      const vectors = await embedder.embed(texts, { maxLength, batchSize });
      parentPort.postMessage({ id, vectors });
    } catch (err) {
      parentPort.postMessage({ id, error: String(err?.message || err) });
    }
  });
}

/** embed(texts, { maxLength, batchSize }) -> Float32Array[] computed on a worker thread. */
export function workerEmbedder(root, { threads = 0 } = {}) {
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { root, threads } });
  const waiting = new Map();
  let seq = 0;
  worker.on("message", ({ id, vectors, error }) => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (error) w.reject(new Error(error));
    else w.resolve(vectors);
  });

  return {
    embed(texts, { maxLength = 256, batchSize = 16 } = {}) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, texts, maxLength, batchSize });
      });
    },
    close: () => worker.terminate()
  };
}
