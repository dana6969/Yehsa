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
  START_BATCH, nextBatchSize, packByLength, preferIds, sectionContentHash, yieldToUi
} from "./index_job.js";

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

  async function body(id) {
    if (bodies.has(id)) return bodies.get(id);
    const got = await readSealed(`doc-${id}.v1`);
    const value = got.status === "ok" ? got.value : null;
    if (value) bodies.set(id, value);
    return value;
  }

  async function saveBody(id, value) {
    bodies.set(id, value);
    await writeSealed(`doc-${id}.v1`, value);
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

  async function runIndexVectors(id, epoch) {
    if (typeof io.embed !== "function") return false;
    const meta = catalog.docs.find((d) => d.id === id);
    const b = await body(id);
    if (!meta || !b?.sections?.length) return false;
    if (!liveMeaning(id, epoch)) return false;
    const sections = b.sections; // no cap: every section is meaning-indexed
    let work = adoptKnownVectors({
      ...b,
      vectors: b.vectors && typeof b.vectors === "object" ? { ...b.vectors } : {},
      hashes: hashesOf(b)
    }, sections);
    const doneCount = () => sections.filter((s) => work.vectors[s.id]).length;
    indexing.set(id, { phase: "meaning", done: doneCount(), total: sections.length });
    emit();
    if (doneCount() === sections.length && (work.model || meta.indexedModel)) {
      work = { ...work, model: work.model || meta.indexedModel };
      await saveBody(id, work);
      indexing.delete(id);
      emit();
      if (liveMeaning(id, epoch) && meta.indexedModel !== work.model) {
        await saveCatalog(updateDocument(catalog, id, { indexedModel: work.model, meaningDone: sections.length }));
      }
      return true;
    }

    let batchSize = START_BATCH;
    while (doneCount() < sections.length) {
      if (!liveMeaning(id, epoch)) {
        indexing.delete(id);
        emit();
        return false;
      }
      const missing = sections.filter((s) => !work.vectors[s.id]);
      if (!missing.length) break;
      const preferredIds = preferred.get(id);
      const ordered = preferIds(missing, (s) => s.id, preferredIds);
      const packed = packByLength(ordered, (s) => sectionDocument(catalog.docs.find((d) => d.id === id) || meta, s), batchSize);
      const need = packed[0] || ordered.slice(0, batchSize);
      const row = catalog.docs.find((d) => d.id === id) || meta;
      const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
      // eslint-disable-next-line no-await-in-loop
      const got = await io.embed(need.map((s) => sectionDocument(row, s)));
      const took = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
      if (!liveMeaning(id, epoch)) {
        indexing.delete(id);
        emit();
        return false; // deleted or re-index started while this batch ran
      }
      if (!got?.vectors) {
        indexing.delete(id);
        emit();
        return false; // no model on this phone: answers still work by words
      }
      if (work.model && got.model && work.model !== got.model) {
        // Different on-device model than the stored partial: start the meaning index over.
        work = { ...work, vectors: {}, hashes: {}, model: got.model };
      }
      work = mergeSectionVectors(work, need.map((s) => s.id), got.vectors, got.model);
      const hashes = hashesOf(work);
      const known = hashIndexOf(work, sections);
      for (const section of need) {
        const hash = sectionContentHash(section);
        hashes[section.id] = hash;
        if (work.vectors[section.id]) known.set(hash, work.vectors[section.id]);
      }
      // Same text under a new section id picks up the just-written vector.
      for (const section of sections) {
        const hash = sectionContentHash(section);
        if (!work.vectors[section.id] && known.has(hash)) {
          work.vectors[section.id] = known.get(hash);
          hashes[section.id] = hash;
        }
      }
      work = { ...work, hashes };
      // Seal after each batch so a kill loses at most one batch, never a half-written file
      // (native writes are atomic) and never a complete-looking corrupt index.
      await saveBody(id, work);
      indexing.set(id, { phase: "meaning", done: doneCount(), total: sections.length });
      emit();
      if (doneCount() < sections.length) await yieldToUi();
      batchSize = nextBatchSize(need.length, took);
    }
    if (!liveMeaning(id, epoch)) {
      indexing.delete(id);
      emit();
      return false;
    }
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

  async function allEntries(onlyDoc = null) {
    const out = [];
    for (const meta of catalog.docs) {
      if (onlyDoc && meta.id !== onlyDoc) continue;
      // eslint-disable-next-line no-await-in-loop
      const b = await body(meta.id);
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
      if (foreign) return { ok: false, reason: "Documents saved on another phone can't be opened here. Start fresh under Me, Learned." };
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
      // Meaning vectors after the save, in the background. Answers work by words meanwhile.
      const vectorsDone = indexVectors(id).catch(() => false);
      return { ok: true, meta, vectorsDone };
    },
    /** A quoted answer from the documents, or null. Only after the notes missed, or when the question names a document. */
    async answer(question, { queryVector = null, notesAnswered = false } = {}) {
      await load();
      if (!catalog.docs.length) return null;
      const named = namedDocument(catalog, question);
      if (notesAnswered && !named) return null;
      const entries = await allEntries(named);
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
    async section(question, { constitutionPages = null } = {}) {
      await load();
      const named = catalog.docs.length ? namedDocument(catalog, question) : null;
      const entries = catalog.docs.length ? await allEntries(named) : [];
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
    async rename(id, title) {
      const result = renameDocument(catalog, id, title);
      if (!result.ok) return result;
      await saveCatalog(result.catalog);
      return { ok: true };
    },
    async remove(id) {
      await load();
      bumpEpoch(id);
      bodies.delete(id);
      indexing.delete(id);
      await saveCatalog(deleteDocument(catalog, id));
      try {
        await io.deleteFile(`doc-${id}.v1`);
      } catch {
        // Already gone.
      }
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
      if (set.size) preferred.set(id, set);
      const meta = catalog.docs.find((d) => d.id === id);
      if (meta && !meta.indexedModel && typeof io.embed === "function") {
        indexVectors(id).catch(() => false);
      }
      return { ok: true, preferred: set.size };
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
