// Downloaded documents as one service: find, download, read, index, answer, rename, delete,
// re-index. Storage, the network and the meaning model are passed in, so this runs the same in
// tests (mocked fetch, memory storage) and on the phone (sealed files, onnx model).
//
// Storage: the catalog and each document body are sealed with one key from the platform secure
// store (tweetnacl secretbox, the same sealing as Learned-from-the-web notes). The downloaded file
// itself is never kept: its text is read on the phone, sealed, and the raw bytes are dropped.
// Nothing here is imported by getMappedAction.

import { sealJson, openJson } from "../sealed_vault.js";
import { b64, unb64 } from "../online/codec.js";
import { downloadDocument, findDocuments } from "./doc_find.js";
import { buildSections } from "./doc_sections.js";
import {
  addDocument, deleteDocument, docAnswer, docForUrl, docMeta, emptyDocCatalog,
  mergeSectionVectors, namedDocument, newDocId, openDocCatalog, renameDocument,
  sectionDocument, updateDocument, withoutDocName
} from "./doc_store.js";
import { documentText } from "./doc_text.js";
import { documentSectionAnswer } from "./section_answer.js";
import { MAX_VECTOR_SECTIONS, documentIndexStatus } from "./index_status.js";
import {
  START_BATCH, nextBatchSize, packByLength, sectionContentHash, yieldToUi
} from "./index_job.js";
import { CHECKPOINT_MS } from "./index_gate.js";

export { MAX_VECTOR_SECTIONS };

/**
 * io: {
 *   getSecret(name), setSecret(name, value), deleteSecret(name) -- the sealing key (platform secure store)
 *   readFile(name), writeFile(name, text), deleteFile(name) -- sealed JSON blobs in app storage
 *   fetchImpl                                           -- network, or null when offline
 *   embed(texts) -> { model, vectors } | null           -- on-device meaning model, optional
 *   randomBytes(n)                                      -- for the key
 * }
 */
export function createDocService(io) {
  let catalog = emptyDocCatalog();
  let loaded = null;
  let foreign = false;
  const bodies = new Map(); // id -> body (pages, sections, vectors)
  const indexing = new Map(); // id -> { done, total, phase }
  const meaningEpoch = new Map(); // id -> number; bump to cancel an in-flight meaning job
  const meaningRunning = new Map(); // id -> promise
  const preferred = new Map(); // id -> Set of section ids to embed first
  const listeners = new Set();
  let key = null;

  const bumpEpoch = (id) => {
    const n = (meaningEpoch.get(id) || 0) + 1;
    meaningEpoch.set(id, n);
    io.indexGate?.poke?.(); // a job waiting at the gate sees it was cancelled
    return n;
  };
  const liveMeaning = (id, epoch) => (meaningEpoch.get(id) || 0) === epoch && catalog.docs.some((d) => d.id === id);

  const emit = () => {
    for (const fn of listeners) fn(snapshot());
  };
  const snapshot = () => ({ loaded: loaded != null, foreign, catalog, indexing: Object.fromEntries(indexing) });

  async function sealingKey(create) {
    if (key) return key;
    const raw = await io.getSecret("key.v1");
    const value = typeof raw === "string" ? raw : raw?.value;
    if (value) {
      key = unb64(value);
      return key;
    }
    if (!create) return null;
    key = io.randomBytes(32);
    await io.setSecret("key.v1", b64(key));
    return key;
  }

  async function writeSealed(name, value) {
    const k = await sealingKey(true);
    await io.writeFile(name, JSON.stringify(sealJson(value, k)));
  }

  async function readSealed(name) {
    const text = await io.readFile(name);
    if (!text) return { status: "empty", value: null };
    const k = await sealingKey(false);
    if (!k) return { status: "foreign", value: null };
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: "foreign", value: null };
    }
    const value = openJson(parsed, k);
    return value == null ? { status: "foreign", value: null } : { status: "ok", value };
  }

  function resumePendingMeaning() {
    if (foreign || typeof io.embed !== "function") return;
    for (const doc of catalog.docs) {
      if (!doc.indexedModel) indexVectors(doc.id).catch(() => false);
    }
  }

  function load() {
    if (!loaded) {
      loaded = (async () => {
        try {
          const got = await readSealed("catalog.v1");
          if (got.status === "foreign") foreign = true;
          catalog = openDocCatalog(got.value);
        } catch {
          catalog = emptyDocCatalog();
        }
        emit();
        // App killed mid-meaning-index: sections (the word index) are already sealed.
        // Finish meaning vectors in the background. Answers keep working by words.
        resumePendingMeaning();
      })();
    }
    return loaded;
  }

  async function saveCatalog(next) {
    catalog = next;
    emit();
    await writeSealed("catalog.v1", catalog);
  }

  // R16.1: meaning progress is checkpointed as small sealed delta files (docv-<id>-<n>.v1, only
  // the vectors added since the last checkpoint), not by re-sealing the whole body. On a 1,500-page
  // PDF the body is ~15 MB; R16 re-sealed and rewrote it after every 8-32 sections, which froze the
  // JS thread for hundreds of ms each time. The body is sealed once, when the index completes, and
  // the deltas are then removed. A body read merges any deltas left by a kill.
  const deltaSeq = new Map(); // id -> number of delta files on disk
  const deltaName = (id, n) => `docv-${id}-${n}.v1`;

  async function readDeltas(id, value) {
    let n = 0;
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const got = await readSealed(deltaName(id, n + 1)).catch(() => ({ status: "empty" }));
      if (got.status !== "ok" || !got.value) break;
      n += 1;
      const d = got.value;
      if (value.model && d.model && d.model !== value.model) continue; // another model's partial
      value.vectors = { ...(value.vectors && typeof value.vectors === "object" ? value.vectors : {}), ...(d.vectors || {}) };
      value.hashes = { ...(value.hashes && typeof value.hashes === "object" ? value.hashes : {}), ...(d.hashes || {}) };
      if (!value.model && d.model) value.model = d.model;
    }
    deltaSeq.set(id, n);
    return value;
  }

  async function dropDeltas(id) {
    let n = deltaSeq.get(id);
    if (n == null) {
      // Body never opened this session: count what is on disk.
      n = 0;
      // eslint-disable-next-line no-await-in-loop
      while (await io.readFile(deltaName(id, n + 1)).catch(() => null)) n += 1;
    }
    for (let i = 1; i <= n; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      try { await io.deleteFile(deltaName(id, i)); } catch { /* gone */ }
    }
    deltaSeq.set(id, 0);
  }

  async function writeDelta(id, delta) {
    const n = (deltaSeq.get(id) || 0) + 1;
    await writeSealed(deltaName(id, n), delta);
    deltaSeq.set(id, n);
  }

  async function body(id) {
    if (bodies.has(id)) return bodies.get(id);
    const got = await readSealed(`doc-${id}.v1`);
    let value = got.status === "ok" ? got.value : null;
    if (value) value = await readDeltas(id, value);
    if (value) bodies.set(id, value);
    return value;
  }

  async function saveBody(id, value) {
    bodies.set(id, value);
    await writeSealed(`doc-${id}.v1`, value);
    // The whole body now holds every vector: the checkpoint deltas are no longer needed.
    if (deltaSeq.get(id)) await dropDeltas(id);
  }

  function hashesOf(work) {
    return work.hashes && typeof work.hashes === "object" ? { ...work.hashes } : {};
  }

  function hashIndexOf(work, sections) {
    const map = new Map();
    const hashes = hashesOf(work);
    for (const section of sections) {
      const hash = hashes[section.id] || sectionContentHash(section);
      if (work.vectors?.[section.id] && !map.has(hash)) map.set(hash, work.vectors[section.id]);
    }
    // Rows whose section id changed but whose text did not still live under hashes.
    for (const [id, hash] of Object.entries(hashes)) {
      if (work.vectors?.[id] && hash && !map.has(hash)) map.set(hash, work.vectors[id]);
    }
    return map;
  }

  function adoptKnownVectors(work, sections) {
    const hashes = hashesOf(work);
    const known = hashIndexOf(work, sections);
    let reused = 0;
    const vectors = { ...(work.vectors && typeof work.vectors === "object" ? work.vectors : {}) };
    for (const section of sections) {
      const hash = sectionContentHash(section);
      const storedHash = hashes[section.id];
      if (vectors[section.id] && storedHash === hash) {
        known.set(hash, vectors[section.id]);
        continue;
      }
      if (vectors[section.id] && !storedHash) {
        // Legacy vector with no hash: trust it once and record the hash.
        hashes[section.id] = hash;
        known.set(hash, vectors[section.id]);
        reused += 1;
        continue;
      }
      if (known.has(hash)) {
        vectors[section.id] = known.get(hash);
        hashes[section.id] = hash;
        reused += 1;
        continue;
      }
      delete vectors[section.id];
    }
    return { ...work, vectors, hashes, reused };
  }

  // R16.1: when a batch may run is decided by io.indexGate (src/phone/index_gate.js on the phone):
  // not at launch, not while the person is using the phone, paced after each batch. Without a gate
  // (tests, CLI) the job only yields between batches, as before.
  const gateKey = (id) => `doc:${id}`;
  const gateWait = (id, epoch) => (io.indexGate
    ? io.indexGate.wait({ key: gateKey(id), cancelled: () => !liveMeaning(id, epoch) })
    : Promise.resolve());
  const gateRest = (ms) => (io.indexGate ? io.indexGate.rest(ms) : yieldToUi());
  const gateFinish = (id) => io.indexGate?.finish?.(gateKey(id));
  const gateDemand = (id) => io.indexGate?.demand?.(gateKey(id));
  const gateBlocked = (id) => Boolean(io.indexGate && !io.indexGate.allowed({ key: gateKey(id) }));
  const preferSeq = new Map(); // id -> bumped when prioritize() changes what goes first
  const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const checkpointMs = Number.isFinite(io.checkpointMs) ? io.checkpointMs : CHECKPOINT_MS;

  async function runIndexVectors(id, epoch) {
    if (typeof io.embed !== "function") return false;
    if (!catalog.docs.some((d) => d.id === id)) return false;
    // Nothing is opened or decrypted before the gate says go, so a launch does no indexing work.
    await gateWait(id, epoch);
    const stop = () => {
      indexing.delete(id);
      emit();
      // A superseded job (re-index started) leaves the new job's request in place.
      if ((meaningEpoch.get(id) || 0) === epoch) gateFinish(id);
      return false;
    };
    if (!liveMeaning(id, epoch)) return stop();
    const meta = catalog.docs.find((d) => d.id === id);
    const b = await body(id);
    if (!meta || !b?.sections?.length) return stop();
    if (!liveMeaning(id, epoch)) return stop();
    const sections = b.sections; // no cap: every section is meaning-indexed
    let work = adoptKnownVectors({
      ...b,
      vectors: b.vectors && typeof b.vectors === "object" ? { ...b.vectors } : {},
      hashes: hashesOf(b)
    }, sections);
    work.vectors = { ...work.vectors };
    work.hashes = { ...work.hashes };

    // One pass over the book, not one per batch: the content hash of every section, the vectors
    // already known by hash, and the sections still missing one, grouped by hash so the same text
    // under two ids is embedded once.
    const hashOf = new Map();
    for (const section of sections) hashOf.set(section.id, sectionContentHash(section));
    const known = new Map();
    let done = 0;
    const waitingByHash = new Map(); // hash -> sections still missing a vector
    const resetMissing = () => {
      known.clear();
      waitingByHash.clear();
      done = 0;
      for (const section of sections) {
        const hash = hashOf.get(section.id);
        if (work.vectors[section.id]) {
          done += 1;
          if (!known.has(hash)) known.set(hash, work.vectors[section.id]);
        } else {
          if (!waitingByHash.has(hash)) waitingByHash.set(hash, []);
          waitingByHash.get(hash).push(section);
        }
      }
    };
    resetMissing();
    indexing.set(id, { phase: "meaning", done, total: sections.length });
    emit();
    if (done === sections.length && (work.model || meta.indexedModel)) {
      work = { ...work, model: work.model || meta.indexedModel };
      await saveBody(id, work);
      indexing.delete(id);
      emit();
      if (liveMeaning(id, epoch) && meta.indexedModel !== work.model) {
        await saveCatalog(updateDocument(catalog, id, { indexedModel: work.model, meaningDone: sections.length }));
      }
      gateFinish(id);
      return true;
    }

    // The order is worked out once (and again only when prioritize() changes it): what the person is
    // reading first, then the rest, each part grouped by length so a batch isn't padded to one long row.
    let queue = [];
    let qpos = 0;
    let seenPrefer = null;
    const rebuildQueue = () => {
      seenPrefer = preferSeq.get(id) || 0;
      const row = catalog.docs.find((d) => d.id === id) || meta;
      const pending = [...waitingByHash.values()].map((group) => group[0]);
      const pref = preferred.get(id);
      const first = pref?.size ? pending.filter((s) => pref.has(s.id)) : [];
      const rest = pref?.size ? pending.filter((s) => !pref.has(s.id)) : pending;
      const lengthOrder = (list) => packByLength(list, (s) => sectionDocument(row, s), list.length || 1).flat();
      queue = [...lengthOrder(first), ...lengthOrder(rest)];
      qpos = 0;
    };
    rebuildQueue();

    let batchSize = START_BATCH;
    let dirty = false;
    let saved = false;
    let lastSave = clock();
    let delta = { vectors: {}, hashes: {} }; // vectors added since the last checkpoint
    const checkpoint = async () => {
      const out = delta;
      delta = { vectors: {}, hashes: {} };
      if (Object.keys(out.vectors).length) await writeDelta(id, { ...out, model: work.model || null });
      dirty = false;
      saved = true;
      lastSave = clock();
    };
    let firstBatch = true;
    while (done < sections.length) {
      if (!liveMeaning(id, epoch)) return stop();
      if ((preferSeq.get(id) || 0) !== seenPrefer) rebuildQueue();
      const need = [];
      while (need.length < batchSize && qpos < queue.length) {
        const section = queue[qpos];
        qpos += 1;
        if (waitingByHash.has(hashOf.get(section.id))) need.push(section);
      }
      if (!need.length) break;
      if (!firstBatch) {
        // About to wait (paused, in use, charger, another book's turn): save what is done first, so
        // nothing waits unsaved, and show it as paused rather than building.
        if (gateBlocked(id)) {
          if (dirty) await checkpoint();
          indexing.set(id, { phase: "meaning", done, total: sections.length, waiting: true });
          emit();
          // eslint-disable-next-line no-await-in-loop
          await gateWait(id, epoch);
          if (!liveMeaning(id, epoch)) return stop(); // deleted or re-index started while waiting
          indexing.set(id, { phase: "meaning", done, total: sections.length });
          emit();
        }
      }
      firstBatch = false;
      const row = catalog.docs.find((d) => d.id === id) || meta;
      const t0 = clock();
      // eslint-disable-next-line no-await-in-loop
      const got = await io.embed(need.map((s) => sectionDocument(row, s)));
      const took = clock() - t0;
      if (!liveMeaning(id, epoch)) return stop(); // deleted or re-index started while this batch ran
      if (!got?.vectors) {
        if (dirty) await checkpoint().catch(() => {});
        return stop(); // no model on this phone: answers still work by words
      }
      if (work.model && got.model && work.model !== got.model) {
        // Different on-device model than the stored partial: start the meaning index over.
        work = { ...work, vectors: {}, hashes: {}, model: got.model };
        delta = { vectors: {}, hashes: {} };
        await saveBody(id, work); // once; drops the old model's deltas
        resetMissing();
        rebuildQueue();
        continue;
      }
      work.model = got.model || work.model;
      need.forEach((section, i) => {
        const merged = mergeSectionVectors({ vectors: {} }, [section.id], [got.vectors?.[i]], got.model).vectors[section.id];
        if (!merged) return;
        const hash = hashOf.get(section.id);
        known.set(hash, merged);
        // Same text under another section id picks up the just-written vector.
        for (const sibling of waitingByHash.get(hash) || [section]) {
          if (!work.vectors[sibling.id]) done += 1;
          work.vectors[sibling.id] = merged;
          work.hashes[sibling.id] = hash;
          delta.vectors[sibling.id] = merged;
          delta.hashes[sibling.id] = hash;
        }
        waitingByHash.delete(hash);
      });
      // Answers see the new vectors at once (memory). Progress is sealed as a small delta file at
      // checkpoints (the first batch, then every few seconds, and before any wait), never by
      // re-sealing the whole body. A kill loses at most one checkpoint's batches, never a
      // half-written file (native writes are atomic) and never a complete-looking corrupt index
      // (the catalog is marked done only after the full body is sealed).
      work = { ...work };
      bodies.set(id, work);
      dirty = true;
      if (!saved || clock() - lastSave >= checkpointMs) await checkpoint();
      indexing.set(id, { phase: "meaning", done, total: sections.length });
      emit();
      if (done < sections.length) await gateRest(took);
      batchSize = nextBatchSize(need.length, took);
    }
    if (!liveMeaning(id, epoch)) return stop();
    const allowed = new Set(sections.map((s) => s.id));
    const pruned = { ...work.vectors };
    const prunedHashes = hashesOf(work);
    for (const key of Object.keys(pruned)) {
      if (!allowed.has(key)) {
        delete pruned[key];
        delete prunedHashes[key];
      }
    }
    work = { ...work, vectors: pruned, hashes: prunedHashes, model: work.model };
    await saveBody(id, work);
    indexing.set(id, { phase: "meaning", done: sections.length, total: sections.length });
    emit();
    indexing.delete(id);
    await saveCatalog(updateDocument(catalog, id, { indexedModel: work.model, meaningDone: sections.length }));
    gateFinish(id);
    return true;
  }

  async function indexVectors(id) {
    const epoch = meaningEpoch.get(id) || 0;
    const inflight = meaningRunning.get(id);
    if (inflight) return inflight;
    const job = (async () => {
      try {
        return await runIndexVectors(id, epoch);
      } catch {
        indexing.delete(id);
        emit();
        return false;
      }
    })();
    meaningRunning.set(id, job);
    try {
      return await job;
    } finally {
      if (meaningRunning.get(id) === job) meaningRunning.delete(id);
    }
  }

  async function allEntries(onlyDoc = null, signal = null) {
    const out = [];
    for (const meta of catalog.docs) {
      if (signal?.aborted) return [];
      if (onlyDoc && meta.id !== onlyDoc) continue;
      // eslint-disable-next-line no-await-in-loop
      const b = await body(meta.id);
      if (signal?.aborted) return [];
      if (b) out.push({ meta, body: b });
    }
    return out;
  }

  return {
    load,
    snapshot,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Search the web for documents. Nothing downloads. */
    async find(intent) {
      return findDocuments({ fetchImpl: io.fetchImpl, intent });
    },
    /**
     * Download, read and index one candidate. onStep({ phase, done, total }).
     * Returns { ok, meta, already } or { ok: false, reason }.
     */
    async download(candidate, { onStep = null, now = Date.now() } = {}) {
      await load();
      if (foreign) return { ok: false, reason: "Documents saved on another phone can't be opened here. Start fresh in Field, Library." };
      const existing = docForUrl(catalog, candidate.url);
      if (existing && bodies.has(existing.id)) return { ok: true, meta: existing, already: true };
      onStep?.({ phase: "download" });
      const got = await downloadDocument({ fetchImpl: io.fetchImpl, candidate });
      if (!got.ok) return got;
      onStep?.({ phase: "read", done: 0, total: 0 });
      const read = await documentText(got.bytes, got.format, { onProgress: (done, total) => onStep?.({ phase: "read", done, total }) });
      if (!read.ok) return { ok: false, reason: read.reason };
      const sections = buildSections(read.pages);
      if (!sections.length) return { ok: false, reason: "I downloaded it, but there was no readable text to learn from. Nothing was kept." };
      const id = existing?.id || newDocId(now);
      const meta = docMeta({ id, candidate: { ...candidate, url: candidate.url }, read, bytes: got.bytes.length, format: got.format, now, sections });
      await saveBody(id, { pages: read.pages, sections, outline: Array.isArray(read.outline) ? read.outline : [], vectors: null, model: null });
      await saveCatalog(addDocument(catalog, meta));
      onStep?.({ phase: "saved" });
      // Meaning vectors after the save, in the background (asked for: the person downloaded it), paced
      // by the gate. Answers work by words meanwhile.
      gateDemand(id);
      const vectorsDone = indexVectors(id).catch(() => false);
      return { ok: true, meta, vectorsDone };
    },
    /** A quoted answer from the documents, or null. Only after the notes missed, or when the question names a document. */
    async answer(question, { queryVector = null, notesAnswered = false, signal = null } = {}) {
      await load();
      if (signal?.aborted || !catalog.docs.length) return null;
      const named = namedDocument(catalog, question);
      if (notesAnswered && !named) return null;
      const entries = await allEntries(named, signal);
      if (signal?.aborted) return null;
      if (named) {
        const meta = catalog.docs.find((d) => d.id === named);
        return docAnswer(entries, withoutDocName(question, meta), { onlyDoc: named }) || docAnswer(entries, question, { queryVector, onlyDoc: named });
      }
      return docAnswer(entries, question, { queryVector });
    },
    names(question) {
      return namedDocument(catalog, question);
    },
    /** R10: the exact part a question names ("second amendment", "section 3 of the canning guide"), or null. */
    async section(question, { constitutionPages = null, signal = null } = {}) {
      await load();
      const named = catalog.docs.length ? namedDocument(catalog, question) : null;
      const entries = catalog.docs.length ? await allEntries(named, signal) : [];
      if (signal?.aborted) return null;
      return documentSectionAnswer(question, { entries, named, constitutionPages });
    },
    async pages(id) {
      const b = await body(id);
      return b?.pages || null;
    },
    /** The whole sealed body (pages, sections, outline) for the reader and document answers. */
    async body(id) {
      await load();
      return body(id);
    },
    /** Text already on the phone (an import or a test). Nothing is downloaded. */
    async installText({ title, pages, url = "https://local.invalid/installed" } = {}) {
      await load();
      const textPages = (Array.isArray(pages) ? pages : [String(pages || "")]).map((page) => String(page));
      const sections = buildSections(textPages);
      const id = newDocId(Date.now());
      const read = { pages: textPages, title, pageKind: "page", outline: [] };
      const meta = docMeta({
        id,
        candidate: { title, url, query: title || "" },
        read,
        bytes: textPages.join("").length,
        format: "txt",
        sections
      });
      await saveBody(id, { pages: textPages, sections, outline: [], vectors: null, model: null });
      await saveCatalog(addDocument(catalog, meta));
      return meta;
    },
    async rename(id, title) {
      const result = renameDocument(catalog, id, title);
      if (!result.ok) return result;
      await saveCatalog(result.catalog);
      return { ok: true };
    },
    async remove(id) {
      await load();
      bumpEpoch(id);
      gateFinish(id);
      bodies.delete(id);
      indexing.delete(id);
      await saveCatalog(deleteDocument(catalog, id));
      try {
        await io.deleteFile(`doc-${id}.v1`);
      } catch {
        // Already gone.
      }
      await dropDeltas(id).catch(() => {});
      bodies.delete(id);
      emit();
      return { ok: true };
    },
    /** R13: bytes the sealed document takes on disk, or null when storage can't tell. */
    async diskBytes(id) {
      if (typeof io.fileSize !== "function") return null;
      try {
        const n = await io.fileSize(`doc-${id}.v1`);
        return Number.isFinite(n) ? n : null;
      } catch {
        return null;
      }
    },
    /** Rebuild sections from the kept text, then the meaning vectors. */
    async reindex(id) {
      await load();
      if (!catalog.docs.some((d) => d.id === id)) return { ok: false, reason: "That document was removed. Download it again from its link." };
      const b = await body(id);
      if (!b?.pages) return { ok: false, reason: "That document's text is missing. Download it again from its link." };
      bumpEpoch(id);
      const inflight = meaningRunning.get(id);
      if (inflight) await inflight.catch(() => false);
      if (!catalog.docs.some((d) => d.id === id)) return { ok: false, reason: "That document was removed. Download it again from its link." };
      const pages = Array.isArray(b.pages) ? b.pages : [];
      indexing.set(id, { phase: "sections", done: 0, total: pages.length });
      emit();
      const sections = buildSections(pages);
      // Pages (and therefore citation page numbers) stay as stored; only section packing is rebuilt.
      // Keep existing int8 vectors and hashes so unchanged text is not re-embedded.
      await saveBody(id, {
        pages,
        sections,
        outline: b.outline || [],
        vectors: b.vectors && typeof b.vectors === "object" ? b.vectors : null,
        hashes: b.hashes && typeof b.hashes === "object" ? b.hashes : null,
        model: b.model || null
      });
      await saveCatalog(updateDocument(catalog, id, { sections: sections.length, indexedModel: null, meaningDone: 0 }));
      indexing.set(id, { phase: "sections", done: pages.length, total: pages.length });
      emit();
      indexing.delete(id);
      emit();
      gateDemand(id);
      const vectorsDone = indexVectors(id).catch(() => false);
      return { ok: true, sections: sections.length, vectorsDone };
    },
    /**
     * Embed these sections (or those near a reader page) next, so a useful meaning
     * answer is ready sooner while the rest of the book continues in the background.
     */
    prioritize(id, { page = null, sectionIds = [] } = {}) {
      const set = preferred.get(id) || new Set();
      for (const sid of sectionIds || []) if (sid) set.add(sid);
      const b = bodies.get(id);
      if (page != null && b?.sections) {
        const n = Number(page);
        for (const section of b.sections) {
          if (Math.abs(section.page - n) <= 2) set.add(section.id);
        }
      }
      if (set.size) {
        preferred.set(id, set);
        preferSeq.set(id, (preferSeq.get(id) || 0) + 1);
      }
      const meta = catalog.docs.find((d) => d.id === id);
      if (meta && !meta.indexedModel && typeof io.embed === "function") {
        // Opening a book is asking for it: its meaning index may run (paced) even off the charger.
        gateDemand(id);
        indexVectors(id).catch(() => false);
      }
      return { ok: true, preferred: set.size };
    },
    /** Library "Build meaning index": run this document's meaning index now (paced, pausable). */
    buildMeaning(id) {
      const meta = catalog.docs.find((d) => d.id === id);
      if (!meta || meta.indexedModel || typeof io.embed !== "function") return { ok: false };
      gateDemand(id);
      indexVectors(id).catch(() => false);
      return { ok: true };
    },
    /** Word and meaning status for one document, or every document. For Library / Settings. */
    indexStatus(id) {
      const meta = catalog.docs.find((d) => d.id === id);
      if (!meta) return null;
      return documentIndexStatus(meta, {
        job: indexing.get(id) || null,
        body: bodies.get(id) || null,
        embedAvailable: typeof io.embed === "function"
      });
    },
    indexStatuses() {
      return catalog.docs.map((meta) => documentIndexStatus(meta, {
        job: indexing.get(meta.id) || null,
        body: bodies.get(meta.id) || null,
        embedAvailable: typeof io.embed === "function"
      }));
    },
    /** Start over when the sealed documents came from another phone. */
    async clearForeign() {
      for (const meta of catalog.docs) {
        bumpEpoch(meta.id);
        // eslint-disable-next-line no-await-in-loop
        try { await io.deleteFile(`doc-${meta.id}.v1`); } catch { /* gone */ }
        // eslint-disable-next-line no-await-in-loop
        await dropDeltas(meta.id).catch(() => {});
      }
      try { await io.deleteFile("catalog.v1"); } catch { /* gone */ }
      try { await io.deleteSecret?.("key.v1"); } catch { /* gone */ }
      key = null;
      foreign = false;
      catalog = emptyDocCatalog();
      bodies.clear();
      indexing.clear();
      meaningRunning.clear();
      emit();
    }
  };
}
