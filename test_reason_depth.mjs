// Fresh questions, not taken from the frozen set. The shaper may only repeat quotations
// it was given. It does not contain these questions as stored answers.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { quotesAreCopied, shapeReason, REASON_STAGES } from "./symbolic/reason/depth.js";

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
  assert.match(deep.text, /Intent and conceptual recognition/);
  assert.doesNotMatch(concise.text, /The gift of the land is a boundary the map can draw and a person can walk\./);
  assert.match(concise.text, /1 quotation below/);
});
