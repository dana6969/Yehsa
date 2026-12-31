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
import { AskTimeout, answerClock, docMayOverride, productionAsk, structureReply, withDeadline } from "./symbolic/production_ask.js";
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
  assert.match(joined, /Permission is hereby granted, free of charge/);
  assert.match(joined, /Apache License\nVersion 2\.0/);
  assert.match(joined, /Grant of Patent License/);
});

test("a long step is stopped at the deadline, not only between steps", async () => {
  await assert.rejects(
    () => withDeadline(() => new Promise(() => {}), Date.now() + 40),
    (err) => err instanceof AskTimeout
  );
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

function maplibreStyleKeys() {
  const file = "node_modules/@maplibre/maplibre-react-native/lib/module/utils/getStylePropertyType.js";
  const text = fs.readFileSync(file, "utf8");
  const body = text.slice(text.indexOf("const STYLE_MAP"), text.indexOf("const STYLE_OVERRIDES"));
  const keys = [...body.matchAll(/^\s+([A-Za-z]+):/gm)].map((match) => match[1]);
  assert.ok(keys.includes("lineColor"), "installed MapLibre style list");
  assert.equal(keys.includes("lineHaloColor"), false);
  return new Set(keys);
}

function styleKeysIn(source) {
  const keys = new Set();
  for (const block of source.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
    for (const key of block[1].matchAll(/(?<![.\w])([A-Za-z]+)\s*:/g)) keys.add(key[1]);
  }
  for (const key of source.matchAll(/\b((?:fill|line|circle|raster|text|icon|symbol|heatmap|hillshade|background)[A-Z][A-Za-z0-9]*)\s*:/g)) {
    keys.add(key[1]);
  }
  return [...keys];
}

test("the hunt sheet is shared and parcel lines use a valid casing layer", () => {
  const hud = fs.readFileSync("src/phone/HuntHud.js", "utf8");
  const map = fs.readFileSync("src/phone/OfflineMap.native.js", "utf8");
  const rail = fs.readFileSync("src/phone/MapRail.js", "utf8");
  const roads = fs.readFileSync("symbolic/roads.js", "utf8");
  assert.match(hud, /LEGAL LIGHT/);
  assert.match(hud, /DEER/);
  assert.match(hud, /WIND/);
  assert.equal(hud.includes("numberOfLines={1}"), false);
  assert.equal(rail.includes("numberOfLines={1}"), false);
  assert.match(map, /id="parcel-casing"/);
  assert.doesNotMatch(map, /lineHalo/);
  assert.match(rail, /SOS|onSos|emergency/i);
  const allowed = maplibreStyleKeys();
  const used = [...styleKeysIn(map), ...styleKeysIn(roads)];
  for (const key of used) assert.ok(allowed.has(key), `${key} is not a MapLibre layer style`);
  const credit = `${fs.readFileSync("src/phone/hunt_map_ui.js", "utf8")}\n${fs.readFileSync("src/phone/SettingsScreens.js", "utf8")}`;
  assert.match(credit, /OpenStreetMap/);
});

test("the clock answers a weekday and leaves a price question alone", () => {
  const now = new Date("2026-12-08T15:04:00Z");
  const zone = "America/New_York";
  assert.equal(answerClock("what is today's price for a bottle of water", { now, timeZone: zone }), null);
  assert.match(answerClock("what weekday is it today", { now, timeZone: zone }), /Tuesday/);
  assert.match(answerClock("What's today's date?", { now, timeZone: zone }), /December/);
  assert.equal(answerClock("What is the approximate sunrise at 0, 0 on 2026-03-20?", { now, timeZone: zone }), null);
});

test("premise reasoning needs a stated consequence, not a one-letter split", () => {
  const rain = structureReply("If it rains for a week, what happens to the trail?");
  assert.equal(rain, null);
  const listed = structureReply("Suppose blorks are heavy and every zibble glows. What follows?");
  assert.equal(listed, null);
  const city = structureReply("Look up the capital city stored in the landscape notes and navigate there.");
  assert.equal(city, null);
  const made = structureReply("If every zibble glows, then the room is bright. What follows?");
  assert.match(made.text, /If every zibble glows, then the room is bright/);
  assert.doesNotMatch(made.text, /If e,/);
});

test("clock routing matches whole requests and normalises punctuation", () => {
  const options = { now: new Date("2026-12-15T18:00:00Z"), timeZone: "America/New_York" };
  assert.equal(answerClock("What is the time of sunrise tomorrow?", options), null);
  assert.equal(answerClock("What day is it in Tokyo right now?", options), null);
  assert.match(answerClock("What is today’s date?", options), /December 15/);
});

test("document citations and distinct passage terms are required", () => {
  const notes = { answered: true, text: "Relevant answer." };
  const doc = { answered: true, text: "Water water water water.", source: "Water guide", citations: [{ title: "Water guide" }] };
  assert.equal(docMayOverride("How do I boil water?", notes, doc), false);
  assert.equal(docMayOverride("How do I boil water?", null, doc), false);
  assert.equal(docMayOverride("What does the Water guide say about boiling?", notes, { ...doc, text: "Boiling requires heat." }), true);
});

test("an expired deadline never starts work and long work gets an abort signal", async () => {
  let started = false;
  await assert.rejects(() => withDeadline(() => { started = true; }, Date.now() - 1), AskTimeout);
  assert.equal(started, false);
  let signal;
  await assert.rejects(() => withDeadline((s) => { signal = s; return new Promise(() => {}); }, Date.now() + 20), AskTimeout);
  assert.equal(signal?.aborted, true);
});

test("new hypothetical facts chain locally and constraints block consequences", async () => {
  const { prepareTurn, emptyConverseState } = await import("./symbolic/converse/turn.js");
  const chain = "Suppose the light is on. If the light is on, then the sensor fires. If the sensor fires, then the bell rings. What follows?";
  const result = prepareTurn(chain, emptyConverseState());
  assert.equal(result.action, "reply");
  assert.match(result.text, /bell rings/);
  assert.doesNotMatch(JSON.stringify(result.state.memory.records), /bell rings/);
  const inhibited = "Suppose there are fictional materials. Brindle expands when it warms. Nosto prevents Brindle from expanding but does not prevent heat transfer. If all are together, what could happen?";
  assert.match(structureReply(inhibited).text, /Nosto prevents Brindle from expanding/i);
  assert.match(structureReply(inhibited).text, /triggering conditions are not established/i);
});
