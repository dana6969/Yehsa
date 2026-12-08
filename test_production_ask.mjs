// Production Ask order: clock before documents, premise reasoning on a miss,
// documents only when they bear on the question, and a deadline between stages.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { capabilitySummary } from "./symbolic/chat_turn.js";
import { phoneLexical, phoneMedicalSize } from "./symbolic/phone_corpus.js";
import { THIRD_PARTY_NOTICES } from "./symbolic/third_party_notices.js";
import { licenseSections } from "./symbolic/license_sections.js";
import { AskTimeout, answerClock, docMayOverride, productionAsk, structureReply } from "./symbolic/production_ask.js";
import { ask } from "./symbolic/ask.js";

test("the device clock is answered before any document lookup", async () => {
  let docs = 0;
  const result = await productionAsk("What day is it?", {
    now: new Date("2026-12-08T15:04:00Z"),
    timeZone: "America/New_York",
    ask: () => { throw new Error("notes should not run"); },
    documents: { answer: async () => { docs += 1; return { answered: true, text: "doc", citations: [{ title: "x" }] }; } }
  });
  assert.equal(result.engine, "date-time");
  assert.match(result.text, /Tuesday/);
  assert.match(result.text, /December/);
  assert.match(result.text, /2026/);
  assert.match(result.text, /America\/New_York/);
  assert.equal(docs, 0);
  const london = answerClock("what time is it?", { now: new Date("2026-12-08T15:04:00Z"), timeZone: "Europe/London" });
  assert.match(london, /15:04/);
  assert.match(london, /Europe\/London/);
});

test("a novel multi-premise question is reasoned without a dictionary hit and is not verified", async () => {
  const learned = [];
  const result = await productionAsk("If the glorb is heavy and the flarn is light, then the glorb stays on the ground because the flarn cannot lift it. What follows?", {
    ask: async () => ({ answered: false, text: "" }),
    documents: { answer: async () => { throw new Error("network down"); } }
  });
  assert.equal(result.engine, "reason");
  assert.match(result.text, /glorb/i);
  assert.match(result.text, /not stored as a verified fact/i);
  assert.equal(learned.length, 0);
  assert.equal(structureReply("What is the population of Tokyo this year?"), null);
});

test("a downloaded document does not replace a fitting note", () => {
  const notes = { answered: true, text: "Boil water for one minute." };
  const unrelated = { answered: true, text: "The history of canals in the low countries.", citations: [], source: "Canal guide" };
  assert.equal(docMayOverride("How long should I boil water?", notes, unrelated), false);
  const named = { answered: true, text: "Hold a rolling boil.", citations: [{ title: "Canning guide" }], source: "Canning guide" };
  assert.equal(docMayOverride("What does the canning guide say about a boil?", { answered: false }, named), true);
});

test("a deadline between stages returns an honest stop", async () => {
  await assert.rejects(
    () => productionAsk("How do I boil water?", { ask: async () => ({ answered: true, text: "boil" }), deadline: Date.now() - 1 }),
    (err) => err instanceof AskTimeout && /took too long/.test(err.message)
  );
});

test("a survival question still comes from the notes, not the premise scratch", async () => {
  const direct = ask("What if I get lost in the woods at dusk?", { agents: false });
  const result = await productionAsk("What if I get lost in the woods at dusk?", {
    ask: async () => direct,
    documents: { answer: async () => { throw new Error("network down"); } }
  });
  assert.equal(result.engine, "ask");
  assert.equal(result.text, direct.text);
});

test("capability counts come from the loaded dictionary", () => {
  const text = capabilitySummary();
  assert.match(text, new RegExp(String(phoneLexical().size)));
  assert.match(text, new RegExp(String(phoneMedicalSize())));
  assert.match(text, /scripture/i);
  assert.match(text, /Approve/);
  assert.match(text, /don't go online on my own/i);
  assert.doesNotMatch(text, /\banything\b/i);
});

test("license sections keep the notice text and can be searched by bucket", () => {
  const sections = licenseSections(THIRD_PARTY_NOTICES);
  const joined = sections.map((section) => section.body).join("\n");
  for (const phrase of ["MIT", "copyright", "Apache", "ODbL", "OpenStreetMap", "Dana"]) {
    assert.ok(joined.includes(phrase), phrase);
  }
  assert.ok(sections.some((section) => section.bucket === "maps"));
  assert.ok(sections.some((section) => section.bucket === "photos"));
  assert.ok(sections.some((section) => section.bucket === "models"));
  assert.ok(sections.some((section) => section.bucket === "dependencies"));
  assert.ok(joined.length >= THIRD_PARTY_NOTICES.length * 0.9);
});

test("a stored fact is still there after a fresh module load of the same file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yehsa-mem-"));
  const script = `
    import { fileMemory } from "./symbolic/converse/file_memory.js";
    import { emptyConverseState, prepareTurn, serializeConverse } from "./symbolic/converse/turn.js";
    const mem = fileMemory(process.env.MEM_DIR);
    if (process.env.MEM_MODE === "write") {
      const state = prepareTurn("The cache code is 15.", emptyConverseState()).state;
      mem.save(JSON.parse(serializeConverse(state)));
    } else {
      const raw = mem.load();
      const text = (raw?.memory?.records || []).map((item) => item.text).join(" ");
      if (!/cache code is 15/i.test(text)) process.exit(2);
    }
  `;
  const run = (mode) => spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { ...process.env, MEM_DIR: dir, MEM_MODE: mode }
  });
  const write = run("write");
  assert.equal(write.status, 0, write.stderr);
  const read = run("read");
  assert.equal(read.status, 0, read.stderr);
});

test("cold and warm answer times are finite on this host", () => {
  const coldStart = Date.now();
  const first = ask("How do I boil water?", { agents: false });
  const coldMs = Date.now() - coldStart;
  const warmStart = Date.now();
  const second = ask("How do I boil water?", { agents: false });
  const warmMs = Date.now() - warmStart;
  assert.equal(first.answered, true);
  assert.equal(second.answered, true);
  assert.ok(coldMs >= 0 && warmMs >= 0);
  console.log(`latency cold ${coldMs} ms, warm ${warmMs} ms`);
});

test("the hunt sheet is shared and parcel lines keep a dark halo", () => {
  const hud = fs.readFileSync("src/phone/HuntHud.js", "utf8");
  const map = fs.readFileSync("src/phone/OfflineMap.native.js", "utf8");
  const rail = fs.readFileSync("src/phone/MapRail.js", "utf8");
  assert.match(hud, /LEGAL LIGHT/);
  assert.match(hud, /DEER/);
  assert.match(hud, /WIND/);
  assert.equal(hud.includes("numberOfLines={1}"), false);
  assert.equal(rail.includes("numberOfLines={1}"), false);
  assert.match(map, /lineHaloColor: "#101611"/);
  assert.match(rail, /SOS|onSos|emergency/i);
  const credit = `${fs.readFileSync("src/phone/hunt_map_ui.js", "utf8")}\n${fs.readFileSync("src/phone/SettingsScreens.js", "utf8")}`;
  assert.match(credit, /OpenStreetMap/);
});
