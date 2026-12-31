// Conversational layer: dev multi-turn suite, owner memory, and hot-path isolation.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { runDevConversations } from "./eval/converse/dev_suite.mjs";
import { getMappedAction, symbolMap } from "./symbolic/symbolic_dictionary.js";

test("dev conversations cover the section 12 categories and pass", () => {
  const cases = runDevConversations();
  const failed = cases.filter((item) => !item.pass);
  assert.equal(failed.map((item) => `${item.id}: ${item.why}`).join("\n"), "");
  for (const category of [
    "ambiguous references",
    "context changes",
    "corrections",
    "contradictory premises",
    "novel logic",
    "comparative spiritual reasoning",
    "emotional conversations",
    "unknown information",
    "self-knowledge",
    "learning across restarts",
    "offline operation",
    "natural-language function routing"
  ]) {
    assert.ok(cases.some((item) => item.category === category && item.pass), category);
  }
});

test("the phone keeps a memory screen and runs prepareTurn before the existing Ask path", () => {
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  const screen = fs.readFileSync("src/phone/ConverseMemoryScreen.js", "utf8");
  assert.match(app, /prepareTurn\(said/);
  assert.match(app, /stackOpen\("memory"\)/);
  for (const label of ["Save correction", "Delete", "Roll back", "Import pasted lesson"]) {
    assert.match(screen, new RegExp(label));
  }
  assert.match(screen, /minHeight: 48/);
});

test("getMappedAction stays a map read with the conversational layer present", () => {
  const symbols = Object.keys(symbolMap);
  const n = Math.min(1000, symbols.length);
  const start = process.hrtime.bigint();
  for (let i = 0; i < n; i += 1) getMappedAction(symbols[i]);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  assert.ok(ms < 5, `hot path ${ms} ms for ${n}`);
});
