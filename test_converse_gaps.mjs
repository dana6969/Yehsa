// Later probes, with different wording from the first set. Patterns, not one sentence.
import assert from "node:assert/strict";
import test from "node:test";
import { ask } from "./symbolic/ask.js";
import { sourceOnDevice } from "./symbolic/converse/educate.js";
import { emptyConverseState, prepareTurn } from "./symbolic/converse/turn.js";
import { phoneTurn } from "./eval/converse/phone_turn.mjs";

function step(state, text) {
  return prepareTurn(text, state);
}

test("book candidates stay clean and the other one flips", () => {
  let state = step(emptyConverseState(), "Compare the Gita and the Dhammapada on fear.").state;
  const messy = step(state, "How does the Dhammapada compare on that?");
  assert.doesNotMatch(messy.text, /Gita say|or fear/i);
  state = messy.state;
  const first = step(state, "What about the other one?");
  assert.match(first.text, /gita/i);
  assert.doesNotMatch(first.text, /only have/i);
  const second = step(first.state, "What about the other one?");
  assert.match(second.text, /dhammapada/i);
});

test("why after silence does not invent a basis", async () => {
  const missed = await phoneTurn("What is the population of Tokyo this year?", emptyConverseState(), { meaning: false });
  assert.equal(missed.answered, false);
  const why = step(missed.state, "Why?");
  assert.match(why.text, /no answer/i);
  assert.doesNotMatch(why.text, /rested on the notes already used/i);
});

test("a correction cue updates the older record and recall has one period", () => {
  let state = step(emptyConverseState(), "The gate code is 4471.").state;
  const fixed = step(state, "Correction: the gate code is 4417.");
  const record = fixed.state.memory.records.find((item) => /gate code/i.test(item.text));
  assert.ok(record, fixed.text);
  assert.match(record.text, /4417/);
  assert.doesNotMatch(record.text, /4471/);
  assert.ok(record.revisions.some((rev) => /4471/.test(rev.text)));
  const recalled = step(fixed.state, "Where is the gate code?");
  assert.match(recalled.text, /You told me the gate code is 4417 on \d{4}-\d{2}-\d{2}\./i);
  assert.doesNotMatch(recalled.text, /4417\.\s+on/);
});

test("a placed fact is stored and a later place correction revises it", () => {
  let state = step(emptyConverseState(), "I set the camp by the creek.").state;
  const stored = state.memory.records.find((item) => /camp/i.test(item.text));
  assert.equal(stored?.category, "user");
  const next = step(state, "No, I meant the ridge.");
  const revised = next.state.memory.records.find((item) => /camp/i.test(item.text));
  assert.match(revised.text, /ridge/i);
  assert.match(revised.text, /camp/i);
  assert.ok(revised.revisions.some((rev) => /creek/i.test(rev.text)));
});

test("a challenge restates the sources on the previous Ask answer", async () => {
  const boiled = await phoneTurn("How long should I boil water?", emptyConverseState(), { meaning: false });
  assert.equal(boiled.answered, true);
  assert.ok((boiled.state.session.lastAnswer?.evidence || []).length > 0, boiled.text.slice(0, 80));
  const challenge = step(boiled.state, "I disagree, that can't be right.");
  assert.match(challenge.text, /came from/i);
  assert.match(challenge.text, /what do you think is wrong/i);
  assert.doesNotMatch(challenge.text, /Nothing stored backs it/);
});

test("other quantifiers and negation still count as a contradiction", () => {
  const lamps = step(emptyConverseState(), "Each lamp is lit. This lamp is not lit.");
  assert.match(lamps.text, /clash|cannot be true|nothing follows/i);
  const ropes = step(emptyConverseState(), "All of the ropes are dry, but this rope is not dry.");
  assert.match(ropes.text, /clash|cannot be true|nothing follows/i);
  assert.equal(lamps.action, "reply");
});

test("a bare demonstrative with no antecedent asks what it means", async () => {
  const next = await phoneTurn("Does that work?", emptyConverseState(), { meaning: false });
  assert.equal(next.via, "converse");
  assert.match(next.text, /what does that refer to/i);
  const dictionary = ask("Does that work?", { agents: false });
  assert.notEqual(next.text, dictionary.text || "");
});

test("a lesson title must match a bundled name exactly", () => {
  assert.equal(sourceOnDevice({ title: "Tao Te Ching" }), true);
  assert.equal(sourceOnDevice({ title: "Fixture lesson" }), false);
  assert.equal(sourceOnDevice({ title: "a note about the tao te ching" }), false);
  assert.equal(sourceOnDevice({ title: "Dhammapada" }), true);
});
