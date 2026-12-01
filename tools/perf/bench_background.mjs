// Background work Yehsa starts by itself at launch, measured on the box with the real books and
// the real bundled bge-small model (onnxruntime-node). NOT phone numbers.
// Usage: node tools/perf/bench_background.mjs <repoRoot> <out.json> [capSeconds]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import nacl from "tweetnacl";
import { startLoopMonitor } from "./loop_monitor.mjs";
import { workerEmbedder } from "./embed_worker.mjs";

const root = path.resolve(process.argv[2] || ".");
const out = process.argv[3] || null;
const capMs = Number(process.argv[4] || 40) * 1000;
const mod = (p) => import(pathToFileURL(path.join(root, p)).href);
const exists = (p) => fs.existsSync(path.join(root, p));
const BOOKS = ["symbolic_books/story_of_the_great_war_vol_v.txt", "symbolic_books/spiritual/hermetica_mead_vol2.txt"];
const report = { root, where: `box ${os.cpus()[0]?.model} x${os.cpus().length}, node ${process.version} - NOT a phone`, capMs, scenarios: {} };

class Cap extends Error {}

async function importedStore() {
  const { addBook, emptyImported, parseBook } = await mod("symbolic/book_import.js");
  let store = emptyImported();
  for (const file of BOOKS) {
    const raw = new Uint8Array(fs.readFileSync(path.join(root, file)));
    store = addBook(store, parseBook(path.basename(file), raw)).store;
  }
  return store;
}

async function realEmbed() {
  const { MODEL_INFO } = await mod("symbolic/meaning/embedder.js");
  // The model runs on a worker thread (as on the phone), so the loop monitor sees only JS-thread work.
  const embedder = workerEmbedder(root);
  // Same call the phone makes in embedNotes (meaning_provider.native.js).
  const nativeBatch = Number(process.env.PERF_NATIVE_BATCH || (exists("symbolic/imported_meaning.js") ? 16 : 2));
  return async (texts) => ({ model: MODEL_INFO.file, vectors: await embedder.embed(texts, { maxLength: MODEL_INFO.passageMaxTokens, batchSize: nativeBatch }) });
}

// 1. Imported books: the word index (R14 and R16) at launch.
{
  const { buildImportIndex } = await mod("symbolic/book_import.js");
  const store = await importedStore();
  const mon = startLoopMonitor();
  await buildImportIndex(store, { onProgress: () => {} });
  report.scenarios.importedWordIndex = { notes: store.notes.length, ...mon.stop() };
}

// 2. Imported books: meaning index at launch (R16 only: bootImportedBooks -> reindex -> indexMeaning).
if (exists("symbolic/imported_meaning.js")) {
  const { buildImportedMeaning, emptyImportedMeaning } = await mod("symbolic/imported_meaning.js");
  const store = await importedStore();
  const embed = await realEmbed();
  await embed(["warm up the model"]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yehsa-perf-"));
  const file = path.join(tmp, "imported-meaning.json");
  let writes = 0;
  let bytes = 0;
  let done = 0;
  const t0 = performance.now();
  const mon = startLoopMonitor();
  let capped = false;
  try {
    await buildImportedMeaning(store, emptyImportedMeaning(), {
      embed,
      onProgress: (d) => { done = d; },
      // Same as imported_books.js persistMeaning -> book_store.native.js writeImportedMeaningRaw.
      persist: async (meaning) => {
        const text = JSON.stringify(meaning);
        await fs.promises.writeFile(`${file}.tmp`, text);
        await fs.promises.rename(`${file}.tmp`, file);
        writes += 1;
        bytes += text.length;
        if (performance.now() - t0 > capMs) throw new Cap();
      }
    });
  } catch (err) {
    if (!(err instanceof Cap)) throw err;
    capped = true;
  }
  const loop = mon.stop();
  report.scenarios.importedMeaningAtLaunch = {
    notes: store.notes.length, embedded: done, capped, writes, mbWritten: Math.round(bytes / 1048576 * 10) / 10,
    writesPerMin: Math.round(writes / (loop.wallMs / 60000)), ...loop
  };
}

// 3. Downloaded document whose meaning index was cut off (R16: documents.load() resumes it at launch).
if (exists("symbolic/docs/index_job.js")) {
  const { createDocService } = await mod("symbolic/docs/doc_service.js");
  const raw = fs.readFileSync(path.join(root, BOOKS[0]));
  const files = new Map();
  const secrets = new Map();
  let writes = 0;
  let bytes = 0;
  let t0 = 0;
  let capHit = false;
  const io = (embed) => ({
    getSecret: async (n) => secrets.get(n) || null,
    setSecret: async (n, v) => { secrets.set(n, v); },
    deleteSecret: async (n) => { secrets.delete(n); },
    readFile: async (n) => files.get(n) || null,
    writeFile: async (n, t) => {
      files.set(n, t);
      if (t0) { writes += 1; bytes += t.length; if (performance.now() - t0 > capMs) capHit = true; }
    },
    deleteFile: async (n) => { files.delete(n); },
    fileSize: async (n) => (files.get(n) || "").length,
    fetchImpl: async (url, init = {}) => {
      const headers = { "content-type": "text/plain", "content-length": String(raw.length) };
      if ((init.method || "GET") === "HEAD") return new Response(null, { status: 200, headers });
      return new Response(raw, { status: 200, headers });
    },
    embed,
    randomBytes: (n) => nacl.randomBytes(n)
  });
  // Downloaded with no model: word index sealed, meaning pending (what a kill mid-index leaves).
  const first = createDocService(io(null));
  await first.load();
  const got = await first.download({ url: "https://books.example.org/great-war.txt", title: "Story of the Great War", query: "great war" });
  if (!got.ok) throw new Error(`download failed: ${got.reason}`);
  const embedFn = await realEmbed();
  let capped = false;
  const embed = async (texts) => {
    if (capHit) { capped = true; return null; } // stop the job at the cap
    return embedFn(texts);
  };
  await embed(["warm up"]);
  const svc = createDocService(io(embed));
  t0 = performance.now();
  const mon = startLoopMonitor();
  await svc.load();
  // load() starts the resume in the background; wait for it.
  for (;;) {
    await new Promise((r) => setTimeout(r, 50));
    const snap = svc.snapshot();
    if (!Object.keys(snap.indexing).length && (snap.catalog.docs[0]?.indexedModel || capped)) break;
  }
  const loop = mon.stop();
  const status = svc.indexStatus(got.meta.id);
  report.scenarios.docMeaningResumeAtLaunch = {
    sections: got.meta.sections, meaningDone: status?.meaning?.done, capped, writes,
    mbWritten: Math.round(bytes / 1048576 * 10) / 10, writesPerMin: Math.round(writes / (loop.wallMs / 60000)), ...loop
  };
}

console.log(JSON.stringify(report, null, 2));
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
process.exit(0);
