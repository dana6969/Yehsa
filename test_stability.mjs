import test from "node:test";
import assert from "node:assert/strict";
import { emptyConverseState, prepareTurn, hydrateConverse, serializeConverse } from "./symbolic/converse/turn.js";
import { deleteRecord, rollbackRecord } from "./symbolic/converse/learn.js";

const reload = state => hydrateConverse(serializeConverse(state));

test("personal color recall follows corrections, rollback and deletion across restarts", () => {
  let state = prepareTurn("Remember my tent is blue.", emptyConverseState()).state;
  state = reload(prepareTurn("Correction, my tent is orange.", state).state);
  const id = state.memory.records.find(r => r.category === "user").id;
  const recall = (item = "tent") => prepareTurn("What colour is my " + item + "?", reload(state)).text;
  assert.match(recall(), /orange/);
  assert.match(recall("tent bag"), /unsure/);
  assert.ok(rollbackRecord(state, id).ok);
  assert.match(recall(), /blue/);
  assert.ok(deleteRecord(state, id).ok);
  assert.match(recall(), /unsure/);
});

test("a request to vent in the opening message takes priority over advice", () => {
  const turn = prepareTurn("Work was brutal today and I'd rather vent than get advice.", emptyConverseState());
  assert.match(turn.text, /listening/);
  assert.equal(turn.state.session.support.mode, "listen");
  assert.match(prepareTurn("They talked over me.", turn.state).text, /heard/);
});

test("nearest saved places respect location consent", () => {
  const turn = prepareTurn("Which of my saved places is nearest to me?", emptyConverseState(), {snapshot:{nearby:{consent:false}}});
  assert.match(turn.text, /Location is off/);
  assert.equal(turn.transient, true);
});

import { shortProblem } from "./symbolic/converse/reason.js";

test("equal groups require matching units", () => {
  assert.match(prepareTurn("I packed 18 bags with 7 apples each. How many apples in total?", emptyConverseState()).text, /126 apples/);
  assert.equal(shortProblem("We have 3 boxes with 4 pears each. How many apples altogether?"), null);
});

test("height comparisons require a consistent chain", () => {
  assert.match(prepareTurn("If Mina is taller than Leo and Leo is taller than Jo, who is shortest?", emptyConverseState()).text, /^Jo /);
  assert.match(shortProblem("If A is shorter than B and B is shorter than C, who is tallest?"), /^C /);
  assert.equal(shortProblem("If A is taller than B and B is taller than A, who is shortest?"), null);
});
