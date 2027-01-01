// R16.1 perf regression guard (Dana: "way too laggy to do anything in the app").
// R16 started every pending meaning index at launch, all at once, and re-sealed the whole document
// body after every batch. These tests pin the fix: nothing at launch on battery, one job at a time,
// small delta checkpoints, few long JS blocks, bounded timers, and the Library/PeerChat changes.
// Stub embedder (no on-device model in node tests); real books, real sealing. Box, not phone.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import nacl from "tweetnacl";
import { createDocService } from "./symbolic/docs/doc_service.js";
import { createIndexGate, formatIndexGate, CHECKPOINT_MS, DEFAULT_INDEX_POLICY, IDLE_MS, INDEX_POLICIES } from "./symbolic/docs/index_gate.js";
import { startLoopMonitor } from "./tools/perf/loop_monitor.mjs";

const WAR = fs.readFileSync("symbolic_books/story_of_the_great_war_vol_v.txt");
const HERM = fs.readFileSync("symbolic_books/spiritual/hermetica_mead_vol2.txt");
const DOCS = [
  { url: "https://books.example.org/a.txt", raw: WAR, title: "Book A" },
  { url: "https://books.example.org/b.txt", raw: HERM, title: "Book B" }
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function harness() {
  const files = new Map();
  const secrets = new Map();
  const log = { writes: [], on: false, embedCalls: 0, inFlight: 0, maxInFlight: 0 };
  const io = (embed, gate) => ({
    getSecret: async (n) => secrets.get(n) || null,
    setSecret: async (n, v) => { secrets.set(n, v); },
    deleteSecret: async (n) => { secrets.delete(n); },
    readFile: async (n) => files.get(n) || null,
    writeFile: async (n, t) => { files.set(n, t); if (log.on) log.writes.push({ name: n, bytes: t.length }); },
    deleteFile: async (n) => { files.delete(n); },
    fileSize: async (n) => (files.get(n) || "").length,
    fetchImpl: async (url, init = {}) => {
      const d = DOCS.find((x) => x.url === url);
      const headers = { "content-type": "text/plain", "content-length": String(d.raw.length) };
      if ((init.method || "GET") === "HEAD") return new Response(null, { status: 200, headers });
      return new Response(d.raw, { status: 200, headers });
    },
    embed,
    indexGate: gate || undefined,
    randomBytes: (n) => nacl.randomBytes(n)
  });
  const embed = async (texts) => {
    log.embedCalls += 1;
    log.inFlight += 1;
    log.maxInFlight = Math.max(log.maxInFlight, log.inFlight);
    await sleep(2);
    log.inFlight -= 1;
    return { model: "test-model", vectors: texts.map(() => new Float32Array(384).fill(0.05)) };
  };
  return { files, log, io, embed };
}

async function pendingDocs(h) {
  const first = createDocService(h.io(null));
  await first.load();
  const ids = [];
  for (const d of DOCS) {
    const got = await first.download({ url: d.url, title: d.title, query: "x" });
    assert.ok(got.ok, got.reason);
    ids.push(got.id || got.doc?.id || first.snapshot().catalog.docs.at(-1).id);
  }
  return ids;
}

function countingTimers() {
  const live = new Set();
  return {
    live,
    // unref: the jobs left waiting for the charger must not keep the test process alive.
    setTimer: (fn, ms) => { const t = setTimeout(() => { live.delete(t); fn(); }, ms); t.unref?.(); live.add(t); return t; },
    clearTimer: (t) => { live.delete(t); clearTimeout(t); }
  };
}

test("gate: default is 'idle'; charging/manual choices, demand, idle wait, pause, queue and cancel behave", async () => {
  let t = 0;
  const idleDefault = createIndexGate({ now: () => t, idleMs: 100 });
  assert.equal(idleDefault.status().policy, "idle");
  assert.equal(DEFAULT_INDEX_POLICY, "idle");
  assert.deepEqual(INDEX_POLICIES, ["charging", "idle", "manual"], "all three choices remain");
  assert.equal(idleDefault.blockedBy({ key: "a" }), "in-use", "just created: counts as use (4 s wait on the phone)");
  t = 1000;
  assert.equal(idleDefault.blockedBy({ key: "a" }), null, "default runs on battery once idle");
  idleDefault.setInteracting(true);
  assert.equal(idleDefault.blockedBy({ key: "a" }), "in-use", "typing blocks the default too");
  assert.equal(IDLE_MS, 4000);
  t = 0;
  const gate = createIndexGate({ now: () => t, idleMs: 100, pollMs: 5, policy: "charging" });
  t = 1000;
  assert.equal(gate.blockedBy({ key: "a" }), "not-charging");
  gate.demand("a");
  assert.equal(gate.blockedBy({ key: "a" }), null, "a book the person asked for may run on battery");
  gate.noteInteraction();
  assert.equal(gate.blockedBy({ key: "a" }), "in-use");
  t += 200;
  gate.setInteracting(true);
  assert.equal(gate.blockedBy({ key: "a" }), "in-use", "typing/keyboard counts as use");
  gate.setInteracting(false);
  t += 200;
  gate.pause();
  assert.equal(gate.blockedBy({ key: "a" }), "paused");
  assert.match(formatIndexGate(gate.status()), /paused/);
  gate.resume();
  gate.setActive(false);
  assert.equal(gate.blockedBy({ key: "a" }), "background");
  gate.setActive(true);
  gate.setCharging(true);
  assert.equal(await gate.wait({ key: "a" }), true);
  assert.equal(gate.status().running, "a");
  assert.equal(gate.blockedBy({ key: "b" }), "queued", "one job at a time");
  let bDone = false;
  const b = gate.wait({ key: "b" }).then((ok) => { bDone = ok; });
  await sleep(20);
  assert.equal(bDone, false);
  gate.finish("a");
  await b;
  assert.equal(bDone, true, "finishing the running job hands the turn to the next");
  let cancel = false;
  const c = gate.wait({ key: "c", cancelled: () => cancel });
  cancel = true;
  gate.poke();
  assert.equal(await c, false, "a cancelled job stops waiting");
  gate.setPolicy("manual");
  gate.finish("b");
  assert.equal(gate.blockedBy({ key: "z" }), "manual");
});

test("default policy: launch, touching and typing do nothing heavy; idle then indexes", async () => {
  const h = harness();
  await pendingDocs(h);
  const timers = countingTimers();
  // idleMs scaled down from the phone's 4 s; same logic.
  const gate = createIndexGate({ idleMs: 400, pollMs: 20, minRestMs: 1, ...timers });
  gate.noteInteraction(); // the app shell does this at launch
  const svc = createDocService(h.io(h.embed, gate));
  h.log.on = true;
  await svc.load();
  await sleep(300);
  assert.equal(h.log.embedCalls, 0, "no meaning batches in the first seconds after launch");
  assert.equal(h.log.writes.length, 0, "no file writes in the first seconds after launch");
  assert.ok(timers.live.size <= DOCS.length, `timers at startup ${timers.live.size}`);
  assert.equal(gate.status().reason, "in-use");
  assert.match(formatIndexGate(gate.status()), /while you use the phone/);
  // Touching every 100 ms for 1 s: still nothing.
  for (let i = 0; i < 10; i += 1) { gate.noteInteraction(); await sleep(100); }
  assert.equal(h.log.embedCalls, 0, "touching blocks indexing");
  // Typing (keyboard open) for 0.8 s, longer than the idle wait: still nothing.
  gate.setInteracting(true);
  await sleep(800);
  assert.equal(h.log.embedCalls, 0, "typing blocks indexing");
  gate.setInteracting(false);
  // Idle (on battery, default policy): it starts.
  const deadline = Date.now() + 5000;
  while (h.log.embedCalls === 0 && Date.now() < deadline) await sleep(20);
  assert.ok(h.log.embedCalls > 0, "the default builds once the person is idle, on battery");
  assert.equal(gate.status().charging, false);
  // Touch again mid-index: the running job steps aside.
  gate.noteInteraction();
  await sleep(60);
  const at = h.log.embedCalls;
  for (let i = 0; i < 5; i += 1) { gate.noteInteraction(); await sleep(60); }
  assert.ok(h.log.embedCalls - at <= 1, "a touch mid-index pauses it (at most the batch already in flight)");
  gate.pause(); // stop the background jobs for good
  await sleep(30);
});

test("default policy, idle: one book at a time, delta checkpoints, few long JS blocks", async () => {
  const h = harness();
  const ids = await pendingDocs(h);
  const bodyBytes = Object.fromEntries(ids.map((id) => [id, (h.files.get(`doc-${id}.v1`) || "").length]));
  const gate = createIndexGate({ idleMs: 20, pollMs: 10, minRestMs: 1 });
  gate.pause(); // hold until measuring starts
  const svc = createDocService(h.io(h.embed, gate));
  await svc.load();
  h.log.on = true;
  const mon = startLoopMonitor();
  gate.resume(); // on battery: the default does not need the charger
  let maxBuilding = 0;
  const deadline = Date.now() + 60000;
  for (;;) {
    const st = svc.indexStatuses().map((s) => s?.meaning?.state);
    maxBuilding = Math.max(maxBuilding, st.filter((s) => s === "building").length);
    if (st.every((s) => s === "ready") || Date.now() > deadline) break;
    await sleep(10);
  }
  const loop = mon.stop();
  assert.deepEqual(svc.indexStatuses().map((s) => s?.meaning?.state), ["ready", "ready"]);
  assert.equal(maxBuilding, 1, "only one meaning index builds at a time");
  assert.equal(h.log.maxInFlight, 1, "never two embed batches at once");
  for (const id of ids) {
    const full = h.log.writes.filter((w) => w.name === `doc-${id}.v1`);
    const batches = h.log.embedCalls;
    assert.ok(full.length <= 2, `whole body sealed ${full.length}x for ${id} (R16: once per batch, ${batches} batches)`);
    const deltas = h.log.writes.filter((w) => w.name.startsWith(`docv-${id}-`));
    for (const d of deltas) assert.ok(d.bytes < bodyBytes[id], "a checkpoint is smaller than the whole body");
  }
  assert.ok(CHECKPOINT_MS >= 5000);
  assert.ok(loop.blockedOver50 <= 6, `JS blocks over 50 ms: ${loop.blockedOver50} (max ${loop.maxBlockMs} ms)`);
  const answer = await svc.answer("the war");
  assert.ok(answer, "the built index answers");
});

test("UI source: Library is virtualized and organized; PeerChat timer only when needed; app wires the gate", async () => {
  const lib = fs.readFileSync("src/phone/LibraryScreen.js", "utf8");
  assert.match(lib, /<SectionList/);
  assert.doesNotMatch(lib, /numberOfLines=\{\d+\}[^>]*>\{entry.title\}/, "long titles stay readable");
  assert.match(lib, /Pause indexing/);
  assert.match(lib, /Resume indexing/);
  assert.match(lib, /CONTINUE READING/);
  assert.match(lib, /Built-in books/);
  const { SORT_CHOICES, librarySections } = await import("./symbolic/library/library_board.js");
  for (const label of ["Recent", "Title", "Size"]) {
    assert.ok(SORT_CHOICES.some((choice) => choice.label === label), label);
  }
  const entries = [
    { id: "a", title: "Zebra manual", group: "Books in the app" },
    { id: "b", title: "Apple notes", group: "Books in the app" }
  ];
  const recent = librarySections(entries, { show: "all", sortBy: "recent", folded: {} }, { places: { a: { at: 1 }, b: { at: 9 } } });
  assert.equal(recent[0].data[0].id, "b", "Recent puts the latest opened book first");
  const byTitle = librarySections(entries, { show: "all", sortBy: "title", folded: {} });
  assert.deepEqual(byTitle[0].data.map((entry) => entry.id), ["b", "a"]);
  const bySize = librarySections(entries, { show: "all", sortBy: "size", folded: {} }, { sizes: { a: { bytes: 80 }, b: { bytes: 10 } } });
  assert.equal(bySize[0].data[0].id, "a", "Size puts the larger book first");
  const byChars = librarySections(
    [{ id: "big", title: "Big", group: "Books in the app", chars: 9000 }, { id: "small", title: "Small", group: "Books in the app", bytes: 100 }],
    { show: "all", sortBy: "size", folded: {} }
  );
  assert.equal(byChars[0].data[0].id, "big", "Size uses char/byte length when page count is absent");
  assert.doesNotMatch(lib, /<ScrollView/);
  const chat = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.match(chat, /if \(!hasExpiring\) return undefined;\s*\n\s*const tick = setInterval/);
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  assert.match(app, /wireIndexGate\(\)/);
  assert.match(app, /onTouchStart=\{noteInteraction\}/);
  assert.match(app, /afterRender: .*InteractionManager\.runAfterInteractions/);
  const native = fs.readFileSync("src/phone/meaning_provider.native.js", "utf8");
  assert.match(native, /intraOpNumThreads: 1/);
});
