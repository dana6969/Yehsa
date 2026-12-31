// v7 reasoning: premise-listing either/or questions ("If A teaches X, B teaches Y, is it P or Q?")
// quote each named book on its stated theme and add a grounded synthesis of the alternatives.
import assert from "node:assert/strict";
import test from "node:test";
import { eitherOptions, premiseThemes, planReasoning, probePlan, singleSourceReads } from "./symbolic/reason/plan.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";

const entries = libraryList({});
let engine;
const ask = async (q) => {
  engine = engine || (await makeEngine({}));
  return engine.answer(q);
};
const text = (r) => String(r?.result?.text || "");

const DANA = "If the Bhagavad Gita teaches detachment from the fruits of our actions, the Tao Te Ching teaches us not to force outcomes, and the Kybalion teaches mastery over our own minds, are we meant to control our reality or master how we respond to it?";

test("either/or alternatives are read from the question tail, not from an earlier 'is'", () => {
  assert.deepEqual(
    eitherOptions(DANA),
    ["control our reality", "master how we respond to it"]
  );
  assert.deepEqual(
    eitherOptions("If Ecclesiastes teaches that all is vanity, and the Dhammapada teaches that the world is a bubble, should we cling to worldly things or see them as passing?"),
    ["cling to worldly things", "see them as passing"]
  );
});

test("each named book in a premise list keeps its own stated theme", () => {
  const p = planReasoning(DANA, { entries });
  assert.ok(p);
  const it = p.intents[0];
  assert.equal(it.themeOf["book:gita"], "detachment from the fruits of our actions");
  assert.equal(it.themeOf["book:tao"], "not to force outcomes");
  assert.equal(it.themeOf["book:kybalion"], "mastery over our own minds");
  assert.deepEqual(it.choice, ["control our reality", "master how we respond to it"]);
  assert.ok(it.focusBy["book:gita"].includes("fruit"));
  assert.ok(it.focusBy["book:tao"].includes("force") || it.focusBy["book:tao"].includes("outcome"));
});

test("each named book is quoted on its theme, and the either/or is answered from the quotes", async () => {
  const r = await ask(DANA);
  const t = text(r);
  assert.match(t, /Bhagavad Gita/);
  assert.match(t, /Tao Te Ching/);
  assert.match(t, /Kybalion/);
  assert.match(t, /fruit|deed|act|work/i);
  assert.match(t, /result|force|act|doing nothing|non-action/i);
  assert.match(t, /mind|mental|master/i);
  assert.match(t, /point toward "master how we respond to it" rather than "control our reality"/i);
  assert.doesNotMatch(t, /Sit with this one for a moment/);
  assert.ok((t.match(/not a verdict/gi) || []).length <= 1);
});

test("a split premise-list does not claim every book points the same way", async () => {
  const r = await ask("If the Gita teaches that one should do one's own duty in action, and the Tao Te Ching teaches doing nothing, is the path strenuous action or quiet non-action?");
  const t = text(r);
  assert.match(t, /Bhagavad Gita|Gita/i);
  assert.match(t, /Tao Te Ching/i);
  assert.doesNotMatch(t, /All (?:two|three) point toward|These passages point toward/i);
  assert.match(t, /leans toward|do not settle whether/i);
});

test("first aid stays with the core answer", () => {
  const fa = probePlan("How should I treat a burn according to the first aid manual?", { entries });
  assert.ok(!fa || !singleSourceReads(fa));
});
