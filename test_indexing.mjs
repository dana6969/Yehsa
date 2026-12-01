// Word and meaning indexing: progress, completion, interruption recovery, re-index,
// citation locations, status APIs, and measured timings on the largest real books in the tree.
// No simulated timings. The meaning-model numbers here are the JS indexing loop with a stub
// embedder (384-d vectors, no on-device model in this checkout).
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import nacl from "tweetnacl";
import {
  addBook, buildImportIndex, emptyImported, inspectImported, openImported, parseTxt, retrieveImported, splitNotes
} from "./symbolic/book_import.js";
import { currentImportIndex, currentImported, registerImported } from "./symbolic/imported_registry.js";
import { buildSections } from "./symbolic/docs/doc_sections.js";
import { createDocService } from "./symbolic/docs/doc_service.js";
import { docAnswer } from "./symbolic/docs/doc_store.js";
import {
  documentIndexStatus, formatDocumentIndexStatus, formatImportedBooksIndexStatus,
  importedBooksIndexStatus, MAX_VECTOR_SECTIONS
} from "./symbolic/docs/index_status.js";
import { nextBatchSize, packByLength } from "./symbolic/docs/index_job.js";
import { documentText } from "./symbolic/docs/doc_text.js";
import {
  buildImportedMeaning, emptyImportedMeaning, importedMeaningBytes, inspectImportedMeaning
} from "./symbolic/imported_meaning.js";

const WAR_PATH = "symbolic_books/story_of_the_great_war_vol_v.txt";
const HERMETICA_PATH = "symbolic_books/spiritual/hermetica_mead_vol2.txt";
const KJV_PATH = "symbolic_books/spiritual/kjv.txt";
const SAMPLE = new Uint8Array(fs.readFileSync("eval/fixtures/docs/sample_field_manual.pdf"));
const TEXT_URL = "https://books.example.org/field-notes.txt";

function memoryIo(fetchImpl, { embed = null } = {}) {
  const secrets = new Map();
  const files = new Map();
  return {
    files,
    secrets,
    getSecret: async (n) => secrets.get(n) || null,
    setSecret: async (n, v) => { secrets.set(n, v); },
    deleteSecret: async (n) => { secrets.delete(n); },
    readFile: async (n) => files.get(n) || null,
    writeFile: async (n, t) => { files.set(n, t); },
    deleteFile: async (n) => { files.delete(n); },
    fetchImpl,
    embed,
    randomBytes: (n) => nacl.randomBytes(n)
  };
}

function stubEmbed(texts) {
  return { model: "test-model", vectors: texts.map(() => new Float32Array(384).fill(0.05)) };
}

function fakeFetch(body, type = "text/plain") {
  return async (url, init = {}) => {
    const headers = { "content-type": type, "content-length": String(body.length) };
    if ((init.method || "GET") === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(body, { status: 200, headers });
  };
}

function manyPages({ pages = 40, words = 80 } = {}) {
  const chunks = [];
  for (let i = 1; i <= pages; i += 1) {
    const heading = i % 5 === 1 ? `CHAPTER ${Math.ceil(i / 5)} WATER PURIFICATION\n\n` : "";
    const para = `${heading}Boil water for at least one minute to kill germs on part ${i}. Tinder is dry material that catches a spark. Pad the portage yoke with closed-cell foam when you carry a canoe between lakes numbered ${i}. `;
    chunks.push(para.repeat(words));
  }
  return new TextEncoder().encode(chunks.join("\n\n"));
}

// ---------- status API ----------

test("word and meaning index status are reported separately, including capped meaning indexes", () => {
  const pending = documentIndexStatus({ id: "d1", title: "Guide", sections: 40, indexedModel: null });
  assert.equal(pending.word.state, "ready");
  assert.equal(pending.meaning.state, "pending");
  assert.match(formatDocumentIndexStatus(pending), /word index ready · meaning index pending/);

  const building = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 40, indexedModel: null },
    { job: { phase: "meaning", done: 16, total: 40 }, embedAvailable: true }
  );
  assert.equal(building.word.state, "ready");
  assert.equal(building.meaning.state, "building");
  assert.equal(building.meaning.done, 16);
  assert.equal(building.meaning.total, 40);
  assert.match(formatDocumentIndexStatus(building), /meaning index 16\/40/);

  const ready = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 40, indexedModel: "test-model" },
    { body: { sections: Array.from({ length: 40 }, (_, i) => ({ id: `s${i}` })), vectors: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}`, "x"])), model: "test-model" } }
  );
  assert.equal(ready.meaning.state, "ready");
  assert.match(formatDocumentIndexStatus(ready), /meaning index ready/);

  const none = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 40, indexedModel: null },
    { embedAvailable: false }
  );
  assert.equal(none.meaning.state, "unavailable");
  assert.match(formatDocumentIndexStatus(none), /meaning index unavailable/);

  const whole = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 4942, indexedModel: "test-model" },
    { body: { sections: Array.from({ length: 4942 }, (_, i) => ({ id: `s${i}` })), vectors: Object.fromEntries(Array.from({ length: 4942 }, (_, i) => [`s${i}`, "x"])), model: "test-model" } }
  );
  assert.equal(MAX_VECTOR_SECTIONS, Infinity);
  assert.equal(whole.meaning.state, "ready");
  assert.equal(whole.meaning.capped, false);
  assert.equal(whole.meaning.total, 4942);
  assert.equal(whole.word.total, 4942);
  assert.match(formatDocumentIndexStatus(whole), /meaning index ready/);
  assert.doesNotMatch(formatDocumentIndexStatus(whole), /first 1500/);

  const stillCappable = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 1580, indexedModel: "test-model" },
    { body: { sections: Array.from({ length: 1580 }, (_, i) => ({ id: `s${i}` })), vectors: Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`s${i}`, "x"])), model: "test-model" }, maxVectors: 1500 }
  );
  assert.equal(stillCappable.meaning.capped, true);
  assert.equal(stillCappable.meaning.total, 1500);

  const sectionsJob = documentIndexStatus(
    { id: "d1", title: "Guide", sections: 40 },
    { job: { phase: "sections", done: 10, total: 40 } }
  );
  assert.equal(sectionsJob.word.state, "building");
  assert.equal(sectionsJob.word.done, 10);

  const importedBuilding = importedBooksIndexStatus({ notes: 500, books: 2, progress: { done: 200, total: 500, running: true, kind: "word" } });
  assert.equal(importedBuilding.word.state, "building");
  assert.equal(importedBuilding.meaning.state, "pending");
  assert.match(formatImportedBooksIndexStatus(importedBuilding), /Word index: 200 of 500 passages/);

  const importedMeaning = importedBooksIndexStatus({
    notes: 500, books: 2,
    progress: { word: { done: 500, total: 500, running: false }, meaning: { done: 200, total: 500, running: true, model: "test-model" } }
  });
  assert.equal(importedMeaning.word.state, "ready");
  assert.equal(importedMeaning.meaning.state, "building");
  assert.match(formatImportedBooksIndexStatus(importedMeaning), /Meaning index: 200 of 500 passages/);

  const importedReady = importedBooksIndexStatus({
    notes: 12, books: 1,
    progress: { word: { done: 12, total: 12, running: false }, meaning: { done: 12, total: 12, running: false, model: "test-model" } },
    meaningModel: "test-model"
  });
  assert.equal(importedReady.word.state, "ready");
  assert.equal(importedReady.meaning.state, "ready");
  assert.match(formatImportedBooksIndexStatus(importedReady), /Word index ready: 12 passages in 1 book/);
  assert.match(formatImportedBooksIndexStatus(importedReady), /Meaning index ready/);

  const bad = importedBooksIndexStatus({ unreadable: true });
  assert.equal(bad.word.state, "unreadable");
  assert.match(formatImportedBooksIndexStatus(bad), /left untouched/);
});

// ---------- imported books: locations, inspect, progress, overlapping jobs ----------

test("imported notes store heading and 1-based passage numbers without changing ids", () => {
  const parsed = parseTxt("fish.txt", new TextEncoder().encode([
    "Title: Lake Fishing Notes", "",
    "CHAPTER 1", "",
    "Walleye feed at dusk along rocky points where the wind pushes bait. Use a jig tipped with a minnow.", "",
    "CHAPTER 2", "",
    "Lake trout go deep in summer and hold below the thermocline. Troll slowly with a heavy spoon."
  ].join("\n")));
  const { notes } = splitNotes(parsed);
  assert.equal(notes.length, 2);
  assert.equal(notes[0].id, `${notes[0].bookId}#0`);
  assert.equal(notes[0].heading, "CHAPTER 1");
  assert.equal(notes[0].passage, 1);
  assert.equal(notes[1].heading, "CHAPTER 2");
  assert.equal(notes[1].passage, 2);
  const reopened = openImported(JSON.stringify(addBook(emptyImported(), parsed).store));
  assert.equal(reopened.notes[0].passage, 1);
  // Older notes that never had heading/passage still open.
  const legacy = openImported(JSON.stringify({
    version: 1,
    books: [{ id: "book-old", title: "Old", format: "txt", notes: 1 }],
    notes: [{ id: "book-old#0", bookId: "book-old", title: "Old", context: "Walleye feed at dusk along rocky points where the wind pushes bait tonight.", source: "Imported book: Old", trust: "imported" }]
  }));
  assert.equal(legacy.notes.length, 1);
  assert.equal(legacy.notes[0].passage, undefined);
});

test("a damaged imported-books file is reported unreadable and is not treated as an empty library", () => {
  assert.equal(inspectImported(null).status, "empty");
  assert.equal(inspectImported("").status, "empty");
  const junk = inspectImported("{not json");
  assert.equal(junk.status, "unreadable");
  assert.equal(junk.store, null);
  assert.match(junk.reason, /left untouched/);
  const wrong = inspectImported(JSON.stringify({ version: 1, books: "nope" }));
  assert.equal(wrong.status, "unreadable");
  assert.equal(wrong.store, null);
  const ok = inspectImported(JSON.stringify(emptyImported()));
  assert.equal(ok.status, "ok");
  assert.equal(ok.store.books.length, 0);
});

test("word-index progress reaches total, and a superseded build is not registered", async () => {
  const body = ["Title: Trail Notes", ""].concat(
    Array.from({ length: 25 }, (_, i) => `A marked trail junction number ${i} sits by the creek where hikers refill bottles and check the map for the next shelter.`)
  ).join("\n\n");
  const store = addBook(emptyImported(), parseTxt("trail.txt", new TextEncoder().encode(body))).store;
  const ticks = [];
  const index = await buildImportIndex(store, {
    sliceSize: 5,
    onProgress: (done, total) => ticks.push({ done, total })
  });
  assert.ok(ticks.length >= 1);
  assert.equal(ticks[0].total, store.notes.length);
  assert.equal(ticks.at(-1).done, store.notes.length);
  assert.equal(ticks.at(-1).total, store.notes.length);
  assert.ok(ticks.every((t) => t.done <= t.total));
  assert.equal(index.size, store.notes.length);
  assert.ok(retrieveImported("trail junction creek shelter", store, index));

  // A newer store is registered while an older build finishes: the old index must not replace it.
  const first = addBook(emptyImported(), parseTxt("a.txt", new TextEncoder().encode("Title: A\n\nCHAPTER 1 Portage\n\nA canoe yoke pads the shoulders when you portage between two quiet lakes at dawn. Pad the yoke with closed-cell foam so the gunwales do not bite into your neck on a long carry."))).store;
  const second = addBook(first, parseTxt("b.txt", new TextEncoder().encode("Title: B\n\nCHAPTER 1 Birch bark\n\nBirch bark canoe seams are sealed with spruce gum mixed with charcoal and a little fat, heated and pressed into the seam. Re-gum the seams every season so the hull stays watertight on cold rivers."))).store;
  registerImported(second, null);
  let resume;
  const gate = new Promise((r) => { resume = r; });
  const stale = buildImportIndex(first, { sliceSize: 1, yieldFn: () => gate });
  const fresh = await buildImportIndex(second, { sliceSize: 1 });
  if (currentImported() === second) registerImported(second, fresh);
  resume();
  const staleIndex = await stale;
  if (currentImported() === first) registerImported(first, staleIndex);
  assert.equal(currentImported(), second);
  assert.equal(currentImportIndex(), fresh);
  assert.ok(retrieveImported("how do I seal birch bark canoe seams", currentImported(), currentImportIndex()));
});

// ---------- document sections: locations stay correct through re-index ----------

test("sections store page and paragraph offsets, and re-index keeps citation pages aligned with the text", async () => {
  const read = await documentText(SAMPLE, "pdf");
  const sections = buildSections(read.pages);
  assert.ok(sections.length >= 1);
  for (const s of sections) {
    assert.equal(typeof s.page, "number");
    assert.ok(s.page >= 1 && s.page <= read.pages.length);
    assert.equal(typeof s.fromPara, "number");
    assert.equal(typeof s.toPara, "number");
    assert.ok(s.fromPara >= 1 && s.toPara >= s.fromPara);
    assert.ok(read.pages[s.page - 1].includes(s.text.slice(0, 40).split("\n")[0].slice(0, 20)) || s.text.length >= 60);
  }
  const io = memoryIo(fakeFetch(SAMPLE, "application/pdf"), { embed: async (texts) => stubEmbed(texts) });
  const docs = createDocService(io);
  const got = await docs.download({ url: "https://armypubs.example.mil/pubs/sample_field_manual.pdf", title: "Sample Field Manual" });
  assert.equal(got.ok, true);
  await got.vectorsDone;
  const before = await docs.answer("how long should I boil water");
  assert.match(before.text, /page 1/);
  const pagesBefore = await docs.pages(got.meta.id);
  const re = await docs.reindex(got.meta.id);
  assert.equal(re.ok, true);
  await re.vectorsDone;
  const pagesAfter = await docs.pages(got.meta.id);
  assert.deepEqual(pagesAfter, pagesBefore);
  const after = await docs.answer("how long should I boil water");
  assert.match(after.text, /page 1/);
  assert.match(after.text, /Boil water for at least one minute to kill germs/);
  const body = await docs.body(got.meta.id);
  const again = buildSections(body.pages);
  assert.equal(again.length, body.sections.length);
  assert.deepEqual(again.map((s) => s.page), body.sections.map((s) => s.page));
  assert.deepEqual(again.map((s) => s.id), body.sections.map((s) => s.id));
});

// ---------- meaning index: progress, incremental save, resume after a kill ----------

test("meaning-index progress reaches total, and a mid-index kill resumes without a corrupt index", async () => {
  const bodyBytes = manyPages({ pages: 40, words: 60 });
  let batches = 0;
  let killEmbed = true;
  const embed = async (texts) => {
    batches += 1;
    if (killEmbed && batches === 2) throw new Error("app killed mid-index");
    return stubEmbed(texts);
  };
  const io = memoryIo(fakeFetch(bodyBytes), { embed });
  const docs = createDocService(io);
  const got = await docs.download({ url: TEXT_URL, title: "Field Notes" });
  assert.equal(got.ok, true);
  const id = got.meta.id;
  // Word index is sealed immediately, before meaning finishes.
  assert.ok(got.meta.sections > 16, `expected many sections, got ${got.meta.sections}`);
  const wordAnswer = await docs.answer("boil water for at least one minute");
  assert.ok(wordAnswer);
  assert.match(wordAnswer.text, /Boil water for at least one minute/);
  const mid = docs.indexStatus(id);
  assert.equal(mid.word.state, "ready");
  assert.ok(mid.meaning.state === "building" || mid.meaning.state === "pending" || mid.meaning.state === "ready");

  assert.equal(await got.vectorsDone, false);
  assert.equal(docs.snapshot().catalog.docs[0].indexedModel, null);
  const midBody = await docs.body(id);
  const savedVectors = midBody.vectors && typeof midBody.vectors === "object" ? Object.keys(midBody.vectors).length : 0;
  assert.ok(savedVectors > 0, "the first meaning batch was sealed before the kill");
  assert.ok(savedVectors < midBody.sections.length, "the meaning index was not marked complete");
  const paused = documentIndexStatus(docs.snapshot().catalog.docs[0], { body: midBody, embedAvailable: true });
  assert.equal(paused.word.state, "ready");
  assert.equal(paused.meaning.state, "pending");
  assert.ok(paused.meaning.done > 0);
  assert.match(formatDocumentIndexStatus(paused), /meaning index paused/);

  // A fresh service over the same sealed files (app restart) resumes and finishes.
  killEmbed = false;
  batches = 0;
  const resumed = createDocService({ ...io, embed: async (texts) => { batches += 1; return stubEmbed(texts); } });
  await resumed.load();
  // load() starts resume in the background; wait for meaning to finish.
  const deadline = Date.now() + 10000;
  let status;
  while (Date.now() < deadline) {
    status = resumed.indexStatus(id);
    if (status?.meaning.state === "ready") break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(status?.word.state, "ready");
  assert.equal(status?.meaning.state, "ready");
  assert.equal(status.meaning.done, status.meaning.total);
  assert.equal(resumed.snapshot().catalog.docs[0].indexedModel, "test-model");
  const finished = await resumed.body(id);
  const meaningSections = finished.sections.length;
  assert.equal(Object.keys(finished.vectors || {}).length, meaningSections);
  const answer = await resumed.answer("boil water for at least one minute");
  assert.match(answer.text, /Boil water for at least one minute/);
  // Citations still point at the part that holds the quoted text.
  const cite = answer.citations[0];
  assert.ok(cite.page >= 1);
  const pageText = (await resumed.pages(id))[cite.page - 1];
  assert.ok(pageText.includes("Boil water for at least one minute"));
  // Resume should have skipped work already sealed (fewer than a full rebuild of batches).
  const fullBatches = Math.ceil(meaningSections / 16);
  assert.ok(batches < fullBatches, `resume re-embedded too much: ${batches} batches, full would be ${fullBatches}`);
  assert.ok(batches >= 1);
});

test("re-index cancels an in-flight meaning job, rebuilds sections, and starts meaning again", async () => {
  const bodyBytes = manyPages({ pages: 30, words: 50 });
  let release;
  const gate = new Promise((r) => { release = r; });
  let first = true;
  const embed = async (texts) => {
    if (first) { first = false; await gate; }
    return stubEmbed(texts);
  };
  const io = memoryIo(fakeFetch(bodyBytes), { embed });
  const docs = createDocService(io);
  const got = await docs.download({ url: TEXT_URL, title: "Field Notes" });
  const id = got.meta.id;
  const re = docs.reindex(id);
  release();
  const result = await re;
  assert.equal(result.ok, true);
  assert.ok(result.sections > 0);
  assert.equal(await result.vectorsDone, true);
  const status = docs.indexStatus(id);
  assert.equal(status.word.state, "ready");
  assert.equal(status.meaning.state, "ready");
  assert.equal(docs.snapshot().catalog.docs[0].indexedModel, "test-model");
});

test("when there is no meaning model, the word index stays complete and meaning is unavailable", async () => {
  const io = memoryIo(fakeFetch(manyPages({ pages: 8, words: 40 })), { embed: null });
  const docs = createDocService(io);
  const got = await docs.download({ url: TEXT_URL, title: "Field Notes" });
  assert.equal(got.ok, true);
  assert.equal(await got.vectorsDone, false);
  const status = docs.indexStatus(got.meta.id);
  assert.equal(status.word.state, "ready");
  assert.equal(status.meaning.state, "unavailable");
  assert.ok(await docs.answer("boil water for at least one minute"));
});

test("indexStatuses lists every document with separate word and meaning fields", async () => {
  const io = memoryIo(fakeFetch(SAMPLE, "application/pdf"), { embed: async (texts) => stubEmbed(texts) });
  const docs = createDocService(io);
  const got = await docs.download({ url: "https://armypubs.example.mil/pubs/sample_field_manual.pdf", title: "Sample" });
  await got.vectorsDone;
  const all = docs.indexStatuses();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, got.meta.id);
  assert.ok(all[0].word && all[0].meaning);
  assert.equal(all[0].word.kind, "word");
  assert.equal(all[0].meaning.kind, "meaning");
});

// ---------- offline + hot path ----------

test("indexed documents stay searchable offline, and the hot path does not import the indexer", async () => {
  const io = memoryIo(fakeFetch(SAMPLE, "application/pdf"), { embed: async (texts) => stubEmbed(texts) });
  const docs = createDocService(io);
  await docs.download({ url: "https://armypubs.example.mil/pubs/sample_field_manual.pdf", title: "Sample Field Manual" });
  const offline = createDocService({ ...io, fetchImpl: null, embed: null });
  const a = await offline.answer("what is tinder");
  assert.match(a.text, /page 2/);
  const src = fs.readFileSync("symbolic/symbolic_dictionary.js", "utf8");
  assert.ok(!/docs\/index_status|docs\/index_job|doc_service|book_import|imported_meaning/.test(src));
});

// ---------- speed helpers, hash skip, imported meaning side file ----------

test("length packing groups similar lengths, and the batch sizer does not jump more than 2x", () => {
  const items = [3, 300, 8, 310, 12, 290].map((len, i) => ({ id: i, text: "x".repeat(len) }));
  const batches = packByLength(items, (it) => it.text, 3);
  assert.equal(batches.length, 2);
  assert.ok(Math.max(...batches[0].map((it) => it.text.length)) < Math.min(...batches[1].map((it) => it.text.length)));
  assert.equal(nextBatchSize(8, 100), 16); // 250/100 * 8 = 20, capped at 2x -> 16
  assert.equal(nextBatchSize(16, 1000), 8); // floor at MIN_BATCH 8
  assert.equal(nextBatchSize(8, 250), 8);
});

test("a re-index of unchanged document text does not re-embed, and every section gets a meaning vector", async () => {
  const bodyBytes = manyPages({ pages: 40, words: 60 });
  let embedded = 0;
  const embed = async (texts) => {
    embedded += texts.length;
    return stubEmbed(texts);
  };
  const io = memoryIo(fakeFetch(bodyBytes), { embed });
  const docs = createDocService(io);
  const got = await docs.download({ url: TEXT_URL, title: "Field Notes" });
  assert.equal(await got.vectorsDone, true);
  const first = embedded;
  assert.ok(first > 16, `expected many sections to embed, got ${first}`);
  const body = await docs.body(got.meta.id);
  assert.equal(Object.keys(body.vectors || {}).length, body.sections.length, "no meaning cap: every section is indexed");
  assert.ok(body.hashes && Object.keys(body.hashes).length === body.sections.length);

  const after = await docs.reindex(got.meta.id);
  assert.equal(after.ok, true);
  assert.equal(await after.vectorsDone, true);
  assert.equal(embedded, first, "unchanged text must be skipped by content hash");
  const status = docs.indexStatus(got.meta.id);
  assert.equal(status.meaning.state, "ready");
  assert.equal(status.meaning.total, body.sections.length);
  assert.equal(status.meaning.capped, false);
});

test("priority sections are embedded in an early batch, not only at the end", async () => {
  const bodyBytes = manyPages({ pages: 30, words: 50 });
  let release;
  const gate = new Promise((r) => { release = r; });
  const batches = [];
  const embed = async (texts) => {
    batches.push(texts.slice());
    if (batches.length === 1) await gate;
    return stubEmbed(texts);
  };
  const io = memoryIo(fakeFetch(bodyBytes), { embed });
  const docs = createDocService(io);
  const got = docs.download({ url: TEXT_URL, title: "Field Notes" });
  const deadline = Date.now() + 5000;
  let id;
  while (Date.now() < deadline) {
    const snap = docs.snapshot();
    id = snap.catalog?.docs?.[0]?.id;
    if (id && batches.length === 1) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.ok(id);
  const pages = await docs.pages(id);
  const last = (await docs.body(id)).sections.filter((s) => s.page === pages.length);
  assert.ok(last.length);
  docs.prioritize(id, { page: pages.length, sectionIds: last.map((s) => s.id) });
  release();
  assert.equal((await (await got).vectorsDone), true);
  assert.ok(batches.length >= 2, "the first in-flight batch cannot change, so preferred ids land in the next one");
  const second = batches[1].join(" ");
  assert.ok(last.some((s) => second.includes(s.text.slice(0, 40))) || batches[1].some((t) => /part 30/.test(t)), "preferred page was in an early later batch");
});

test("imported meaning lives in a side file, skips unchanged notes, and fills a word-index miss", async () => {
  const parsed = parseTxt("seams.txt", new TextEncoder().encode("Title: Birch\n\nCHAPTER 1 Birch bark\n\nBirch bark canoe seams are sealed with spruce gum mixed with charcoal and a little fat, heated and pressed into the seam. Re-gum the seams every season so the hull stays watertight on cold rivers."));
  const store = addBook(emptyImported(), parsed).store;
  assert.equal(inspectImportedMeaning(null).status, "empty");
  assert.equal(inspectImportedMeaning("{nope").status, "unreadable");
  assert.equal(inspectImportedMeaning("{nope").meaning, null);

  let embedded = 0;
  const embed = async (texts) => {
    embedded += texts.length;
    return stubEmbed(texts);
  };
  const first = await buildImportedMeaning(store, emptyImportedMeaning(), { embed, yieldFn: async () => {} });
  assert.ok(first.meaning.model);
  assert.equal(Object.keys(first.meaning.notes).length, store.notes.length);
  const afterFirst = embedded;
  assert.ok(afterFirst > 0);
  const again = await buildImportedMeaning(store, first.meaning, { embed, yieldFn: async () => {} });
  assert.equal(embedded, afterFirst, "unchanged imported notes are not re-embedded");
  assert.equal(again.skipped, store.notes.length);
  const size = importedMeaningBytes(again.meaning);
  assert.ok(size.jsonBytes > size.int8RawBytes, "JSON includes the int8 payload plus ids and hashes");
  assert.equal(size.int8RawBytes, store.notes.length * 384);

  // A copy of imported.json is unchanged in shape (version, books, notes) when meaning is stored beside it.
  const raw = JSON.stringify(store);
  assert.equal(openImported(raw).notes.length, store.notes.length);
  assert.ok(!/"vectors"|imported-meaning/.test(raw));

  const q = new Float32Array(384).fill(1 / Math.sqrt(384));
  const miss = retrieveImported("how can I stop a boat from leaking when the weather turns chilly", store, await buildImportIndex(store), { queryVector: q, meaning: again.meaning });
  assert.ok(miss, "meaning can answer when the word-index score misses");
  assert.equal(miss.meaning, true);
  assert.match(miss.context, /Re-gum the seams/);
});

test("imported meaning indexes every note when passages vary in length", async () => {
  const paras = Array.from({ length: 40 }, (_, i) => {
    const body = ("A marked trail junction sits by the creek. ".repeat((i % 7) + 1)) + `Marker ${i} stays visible in snow.`;
    return `CHAPTER ${i + 1}\n\n${body}`;
  });
  const parsed = parseTxt("trail.txt", new TextEncoder().encode(`Title: Trail Notes\n\n${paras.join("\n\n")}`));
  const store = addBook(emptyImported(), parsed).store;
  assert.ok(store.notes.length >= 20, store.notes.length);
  let embedded = 0;
  const first = await buildImportedMeaning(store, emptyImportedMeaning(), {
    embed: async (texts) => { embedded += texts.length; return stubEmbed(texts); },
    yieldFn: async () => {},
    startBatch: 4
  });
  assert.equal(Object.keys(first.meaning.notes).length, store.notes.length);
  const start = embedded;
  const again = await buildImportedMeaning(store, first.meaning, {
    embed: async () => { throw new Error("hash skip should not embed"); },
    yieldFn: async () => {}
  });
  assert.equal(again.skipped, store.notes.length);
  assert.equal(embedded, start);
});

// ---------- measured timings on the largest real books in the tree ----------

function ms(t0) {
  return Math.round((performance.now() - t0) * 10) / 10;
}

test("measured timings for word indexing and sectioning on the largest real books", async () => {
  const report = [];
  async function timeBook(label, path) {
    const raw = fs.readFileSync(path);
    const text = raw.toString("utf8");
    const tParse = performance.now();
    const parsed = parseTxt(path.split("/").pop(), raw);
    const parseMs = ms(tParse);
    assert.equal(parsed.ok, true, label);
    const tSplit = performance.now();
    const added = addBook(emptyImported(), parsed);
    const splitMs = ms(tSplit);
    assert.equal(added.added, true, label);
    const ticks = [];
    const tIndex = performance.now();
    const index = await buildImportIndex(added.store, {
      sliceSize: 200,
      onProgress: (done, total) => ticks.push({ done, total })
    });
    const indexMs = ms(tIndex);
    assert.equal(index.size, added.store.notes.length);
    assert.equal(ticks.at(-1)?.done, added.store.notes.length);

    const tParts = performance.now();
    const read = await documentText(raw, "text");
    const partsMs = ms(tParts);
    const tSec = performance.now();
    const sections = buildSections(read.pages);
    const sectionMs = ms(tSec);
    assert.ok(sections.length > 0, label);
    const norm = (t) => String(t).replace(/\s+/g, " ");
    for (const s of sections.slice(0, 20)) {
      assert.ok(s.page >= 1 && s.page <= read.pages.length);
      const page = read.pages[s.page - 1];
      const snippet = s.text.split("\n").find((line) => line.length > 20) || s.text.slice(0, 40);
      assert.ok(norm(page).includes(norm(snippet).slice(0, 20)), `${label} citation snippet missing from page ${s.page}`);
    }

    // JS loop cost of attaching stub meaning vectors in batches of 16 (not an on-device model).
    const take = sections.length;
    const tMeaning = performance.now();
    let meaningBatches = 0;
    for (let i = 0; i < take; i += 16) {
      meaningBatches += 1;
      const slice = sections.slice(i, i + 16);
      stubEmbed(slice.map((s) => s.text));
    }
    const meaningMs = ms(tMeaning);

    const tSearch = performance.now();
    const hits = docAnswer([{ meta: { id: "t", title: label, url: "https://example.org/x", pageKind: "part", fetchedAt: "2026-01-01" }, body: { pages: read.pages, sections } }], "the beginning of the world");
    const searchMs = ms(tSearch);

    const row = {
      label,
      bytes: raw.length,
      chars: text.length,
      notes: added.store.notes.length,
      capped: !!added.book.capped,
      pages: read.pages.length,
      sections: sections.length,
      meaningCapped: false,
      parseMs,
      splitMs,
      wordIndexMs: indexMs,
      partsMs,
      sectionMs,
      stubMeaningLoopMs: meaningMs,
      stubMeaningBatches: meaningBatches,
      searchMs,
      searchHit: !!hits
    };
    report.push(row);
    console.log(`INDEX TIMING ${label}: ${JSON.stringify(row)}`);
  }

  await timeBook("story_of_the_great_war_vol_v", WAR_PATH);
  await timeBook("hermetica_mead_vol2", HERMETICA_PATH);
  await timeBook("kjv", KJV_PATH);

  assert.equal(report.length, 3);
  // These are real measurements, not a performance gate. Sanity: they ran and produced an index.
  for (const row of report) {
    assert.ok(row.notes > 0);
    assert.ok(row.wordIndexMs >= 0);
    assert.ok(row.sectionMs >= 0);
  }
});
