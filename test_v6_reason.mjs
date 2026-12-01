// v6 reasoning: saved documents named ambiguously (picked by subject or left unquoted), the agreement
// verdict only when both sides carry the core claim with no conflict, "couldn't find" only after a real
// search, single-book questions without a question word read by reasoning (first aid stays core),
// derived word forms (laziness, fleeting, speaking) read through their bases.
import assert from "node:assert/strict";
import test from "node:test";
import { docNames, planReasoning, probePlan, singleSourceReads } from "./symbolic/reason/plan.js";
import { derivBases } from "./symbolic/reason/evidence.js";
import { pickOneOf } from "./symbolic/reason/run.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";

const docs = [
  { id: "wells-history", title: "A Short History of the World (Wells)" },
  { id: "wells-islam", title: "Wells on the Rise of Islam" },
  { id: "canning", title: "Home Canning Manual" }
];
const entries = libraryList({ docs });
let engine;
const ask = async (q) => {
  engine = engine || (await makeEngine({}));
  return engine.answer(q);
};
const text = (r) => String(r?.result?.text || "");

test("a document name shared by two saved documents is unclear; a distinct one resolves", () => {
  const a = docNames("What does the Wells text say about the Koran, and what does the Gita say about duty?", entries);
  assert.deepEqual(a.unclear, ["the Wells text"]);
  assert.deepEqual(a.oneOf[0].ids.sort(), ["doc:wells-history", "doc:wells-islam"]);
  const b = docNames("What does the canning manual say about altitude, and what does the Gita say about duty?", entries);
  assert.equal(b.unclear.length, 0);
});

test("an unclear document part borrows no other part's source", () => {
  const plan = planReasoning("What does the Wells text say about the Koran, and what does the Gita say about duty?", { entries });
  assert.ok(plan);
  assert.deepEqual(plan.intents[0].sources, []);
  assert.ok(plan.intents[0].oneOf);
});

test("the ambiguous document is picked only when one text clearly holds the subject", () => {
  const plan = { intents: [{ focus: ["mecca"], sources: [], oneOf: { name: "Wells", cands: [{ id: "doc:a" }, { id: "doc:b" }] } }], sources: [], described: ["Wells"] };
  const lib = (a, b) => ({ plain: [{ id: "doc:a", chunks: a.map((t) => ({ text: t })) }, { id: "doc:b", chunks: b.map((t) => ({ text: t })) }] });
  const one = pickOneOf(plan, lib(["Mecca was a city", "In Mecca he preached"], ["Rome fell"]));
  assert.deepEqual(one.intents[0].sources, ["doc:a"]);
  assert.deepEqual(one.described, []);
  const both = pickOneOf(plan, lib(["Mecca was a city"], ["Mecca again"]));
  assert.deepEqual(both.intents[0].sources, []);
  assert.deepEqual(both.described, ["Wells"]);
});

test("derived word forms read through their bases", () => {
  assert.ok(derivBases("laziness").includes("lazy"));
  assert.ok(derivBases("speaking").includes("speak"));
  assert.ok(derivBases("contentment").includes("content"));
});

test("one named book asked without a question word goes to reasoning; first aid stays core", () => {
  const p = probePlan("Give me the Tao Te Ching's teaching on water", { entries });
  assert.ok(p && singleSourceReads(p));
  const fa = probePlan("How should I treat a burn according to the first aid manual?", { entries });
  assert.ok(!fa || !singleSourceReads(fa));
});

test("the Wells text part is not answered from another book", async () => {
  const r = await ask("What does the Wells text say about the Gita, and what does the Gita say about duty?");
  assert.doesNotMatch(text(r), /couldn't find a passage in Bhagavad Gita on the Gita/);
});

test("ambiguous Wells is resolved by subject", async () => {
  const r = await ask("What does my Wells book say about Mecca, and what does the canning manual say about altitude?");
  assert.match(text(r), /Wells on the Rise of Islam/);
  assert.doesNotMatch(text(r), /A Short History of the World/);
});

test("no 'they agree' from a side verse on a tension question", async () => {
  const r = await ask("Does Ecclesiastes agree with Proverbs about whether wisdom brings happiness?");
  assert.doesNotMatch(text(r), /\bthey agree\b|\bagree\b[^.]*\bboth\b/i);
});

test("a genuine agreement keeps its verdict", async () => {
  const r = await ask("Do Matthew 5:44 and Luke 6:27 agree about loving enemies?");
  assert.match(text(r), /agree/i);
});

test("no absence line for a book that holds the passage", async () => {
  const r = await ask("What do the Tao Te Ching and the Dhammapada say about contentment?");
  assert.doesNotMatch(text(r), /couldn't find[^.]*(Tao Te Ching|Dhammapada)/);
});

test("the first-aid manual stays with the core answer", async () => {
  const r = await ask("How should I treat a burn according to the first aid manual?");
  assert.ok(!r.result || /core|book|named-doc/.test(String(r.route)));
});
