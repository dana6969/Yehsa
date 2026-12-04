// Fresh questions, not taken from the frozen set. The shaper may only repeat quotations
// it was given. It does not contain these questions as stored answers.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { quotesAreCopied, shapeReason, REASON_STAGES } from "./symbolic/reason/depth.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";
import { universalProblems } from "./eval/reasoning/checks.mjs";

const FRESH = [
  "How does the Dhammapada talk about anger compared with a calm mind?",
  "What does the Kybalion claim a paradox is for, in a workshop rather than a sermon?",
  "If two histories disagree about a truce, what may I say and what must I leave out?"
];

test("concise, detailed, and deep reuse the same quotations and do not add any", () => {
  const source = fs.readFileSync("symbolic/reason/depth.js", "utf8");
  for (const q of FRESH) assert.equal(source.includes(q), false, q);
  const passage = "The gift of the land is a boundary the map can draw and a person can walk.";
  const result = {
    display: "You asked about a boundary.\n\nYehsa's analysis (my reading of the numbered quotes, not a verdict any text states):\n• The line is about a walked edge.\n\nHow sure:\nLow. One source.",
    sections: [
      { title: "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)", text: "• The line is about a walked edge." },
      { title: "How sure", text: "Low. One source." }
    ],
    passages: [{ n: 1, text: passage, title: "A field note", where: "p. 2" }]
  };
  const concise = shapeReason(result, "concise");
  const detailed = shapeReason(result, "detailed");
  const deep = shapeReason(result, "deep");
  assert.ok(concise.text.length < deep.text.length);
  assert.ok(detailed.text.length <= deep.text.length);
  assert.equal(quotesAreCopied(concise), true);
  assert.equal(concise.quotations[0].text, passage);
  assert.equal(concise.quotations[0].role, "quotation");
  assert.equal(deep.stages.length, REASON_STAGES.length);
  assert.match(deep.text, /Direct quotations/);
  assert.match(deep.text, /Contextual interpretation/);
  assert.match(deep.text, /Synthesized conclusion/);
  assert.match(deep.text, /Intent and conceptual recognition: /);
  assert.doesNotMatch(deep.text, /Stages:\nIntent and conceptual recognition\./);
  assert.match(deep.text, /The gift of the land is a boundary the map can draw and a person can walk\./);
  assert.equal(deep.quotations[0].text, passage);
  assert.doesNotMatch(concise.text, /The gift of the land is a boundary the map can draw and a person can walk\./);
  assert.match(concise.text, /1 quotation below/);
  for (const stage of deep.stages) assert.ok(stage.did && stage.did !== stage.label, stage.id);
});

const UNSEEN = [
  "Do the Bhagavad Gita and the Dhammapada agree about hatred?",
  "How do the Tao Te Ching and the Kybalion speak about softness?",
  "What do Proverbs and the Dhammapada each say about wealth?",
  "Where do the Dhammapada and the Bible differ on anger?"
];

test("unseen questions across books keep quotations copied and label the three parts", async () => {
  const depthSrc = fs.readFileSync("symbolic/reason/depth.js", "utf8");
  const stageSrc = fs.readFileSync("symbolic/reason/stages.js", "utf8");
  for (const q of UNSEEN) {
    assert.equal(depthSrc.includes(q), false, q);
    assert.equal(stageSrc.includes(q), false, q);
  }
  const engine = await makeEngine({ meaning: false });
  const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];
  const bodies = [];
  for (const q of UNSEEN) {
    // eslint-disable-next-line no-await-in-loop
    const got = await engine.answer(q);
    assert.ok(got.result, q);
    assert.deepEqual(universalProblems(got.result, titles), [], q);
    for (const c of got.result.citations || []) assert.equal(c.verified, true, q);
    const shaped = shapeReason(got.result, "deep");
    assert.equal(quotesAreCopied(shaped), true, q);
    assert.match(shaped.text, /Direct quotations/);
    assert.match(shaped.text, /Contextual interpretation/);
    assert.match(shaped.text, /Synthesized conclusion/);
    for (const stage of shaped.stages) {
      assert.ok(shaped.text.includes(`${stage.label}: ${stage.did}`), stage.id);
      assert.ok(!shaped.text.includes(`${stage.label}.`), `${stage.id} is not a bare name`);
    }
    for (const p of got.result.passages || []) assert.ok(shaped.text.includes(`"${p.text}"`), q);
    const asks = (got.result.reasoning?.intents || []).some((intent) => intent.kind === "how" || intent.kind === "condition");
    if (!asks) assert.equal(shaped.explain.practical.applied, false, q);
    bodies.push(shaped.text);
  }
  assert.equal(new Set(bodies).size, bodies.length);
});
