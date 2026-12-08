// Fresh wordings for the six conversational areas. None of these sentences are the
// probe examples. Each area has at least 15 variants.
import assert from "node:assert/strict";
import test from "node:test";
import { emptyConverseState, prepareTurn } from "./symbolic/converse/turn.js";
import { phoneTurn } from "./eval/converse/phone_turn.mjs";

function step(state, text) {
  return prepareTurn(text, state);
}

function runArea(name, cases) {
  const failed = [];
  for (const item of cases) {
    try {
      item.check();
    } catch (error) {
      failed.push(`${item.id}: ${error.message}`);
    }
  }
  const passed = cases.length - failed.length;
  console.log(`${name} ${passed}/${cases.length}`);
  assert.equal(failed.length, 0, failed.join("\n"));
  return passed;
}

function revise(setup, cue, keep, drop) {
  const next = step(step(emptyConverseState(), setup).state, cue);
  const record = next.state.memory.records.find((item) => !item.deleted && new RegExp(keep, "i").test(item.text));
  assert.ok(record, `${next.text} :: ${next.state.memory.records.map((item) => item.text).join(" | ")}`);
  assert.match(record.text, new RegExp(keep, "i"));
  for (const gone of drop) {
    assert.doesNotMatch(record.text, new RegExp(gone, "i"), record.text);
  }
  assert.ok(record.revisions.length > 0);
  assert.equal(record.text.includes(record.revisions.at(-1).text), false);
}

test("generalization: corrections replace a slot and never splice", () => {
  const cases = [
    ["shed-key", "The shed key code is 1904.", "Correction: the shed key code is 1940.", "1940", ["1904", "1940 is 1904"]],
    ["padlock", "The padlock number is 15.", "Actually, the padlock number is 51.", "\\b51\\b", ["\\b15\\b", "51 is 15"]],
    ["stove", "I left the stove under the bench.", "I meant under the table.", "table", ["bench"]],
    ["canoe", "I put the canoe by the dock.", "Actually, I put the canoe by the reeds.", "reeds", ["dock"]],
    ["channel", "The radio channel is 4.", "Correction: the radio channel is 7.", "\\b7\\b", ["\\b4\\b"]],
    ["oats", "I stored the oats in the crate.", "No, I meant the bin.", "bin", ["crate"]],
    ["map", "The trail map is under the seat.", "Actually, the trail map is under the dash.", "dash", ["seat"]],
    ["axe", "I placed the axe near the woodpile.", "I meant near the door.", "door", ["woodpile"]],
    ["bulb", "The spare bulb is 12.", "Correction: the spare bulb is 9.", "\\b9\\b", ["\\b12\\b"]],
    ["spring", "The cabin is north of the spring.", "No, I meant south of the spring.", "south of the spring", ["north of the spring"]],
    ["bike", "I parked the bike by the fence.", "Actually, I parked it by the pump.", "pump", ["fence", "pump fence"]],
    ["pantry", "The pantry password is otter.", "Correction: the pantry password is heron.", "heron", ["otter"]],
    ["matches", "I kept the matches in the tin.", "I meant the jar.", "jar", ["tin"]],
    ["well", "The well is beside the orchard.", "Actually, the well is beside the lane.", "lane", ["orchard"]],
    ["cot", "I moved the cot under the loft.", "No, I meant the porch.", "porch", ["loft"]]
  ].map(([id, setup, cue, keep, drop]) => ({ id, check: () => revise(setup, cue, keep, drop) }));
  runArea("correction", cases);
});

test("generalization: the other one and compare keep one copy of each source", () => {
  const pairs = [
    ["Tao Te Ching", "Dhammapada", "patience", "tao", "dhammapada"],
    ["Bhagavad Gita", "Kybalion", "duty", "gita", "kybalion"],
    ["Bible", "Barddas", "mercy", "bible", "barddas"],
    ["Constitution", "Kybalion", "law", "constitution", "kybalion"],
    ["Hermetica", "Tao Te Ching", "mind", "hermes", "tao"],
    ["Dhammapada", "Bible", "speech", "dhammapada", "bible"],
    ["Barddas", "Gita", "honor", "barddas", "gita"],
    ["Kybalion", "Hermetica", "cause", "kybalion", "hermes"]
  ];
  const cases = [];
  for (const [left, right, topic, leftBit, rightBit] of pairs) {
    cases.push({
      id: `on-${leftBit}-${rightBit}`,
      check() {
        let state = step(emptyConverseState(), `Weigh the ${left} against the ${right} on ${topic}.`).state;
        const named = step(state, `How does the ${right} compare on that?`);
        assert.match(named.text, new RegExp(rightBit, "i"));
        assert.match(named.text, new RegExp(topic, "i"));
        assert.doesNotMatch(named.text, /do you mean/i);
        const other = step(named.state, "Now the other one.");
        assert.match(other.text, new RegExp(leftBit, "i"));
        assert.doesNotMatch(other.text, new RegExp(rightBit, "i"));
      }
    });
  }
  const follows = [
    ["Tao Te Ching", "Barddas", "stillness", "tao", "barddas"],
    ["Bible", "Dhammapada", "grief", "bible", "dhammapada"],
    ["Gita", "Hermetica", "action", "gita", "hermes"],
    ["Constitution", "Tao Te Ching", "oaths", "constitution", "tao"],
    ["Kybalion", "Bible", "truth", "kybalion", "bible"],
    ["Hermetica", "Dhammapada", "change", "hermes", "dhammapada"],
    ["Barddas", "Constitution", "land", "barddas", "constitution"]
  ];
  for (const [left, right, topic, leftBit, rightBit] of follows) {
    cases.push({
      id: `with-${leftBit}-${rightBit}`,
      check() {
        let state = step(emptyConverseState(), `What does the ${left} say about ${topic}?`).state;
        const named = step(state, `And how does the ${right} compare with that?`);
        assert.match(named.text, new RegExp(rightBit, "i"), named.text);
        assert.match(named.text, new RegExp(leftBit, "i"), named.text);
        assert.match(named.text, new RegExp(topic, "i"), named.text);
        assert.doesNotMatch(named.text, /\band that\b/i);
        const other = step(named.state, "The other one, please.");
        assert.match(other.text, new RegExp(leftBit, "i"));
      }
    });
  }
  runArea("other-one", cases);
});

test("generalization: why names the note and what it states", async () => {
  const questions = [
    ["fire", "How do I start a fire with wet wood?", "Why?"],
    ["blister", "How do I treat a blister?", "Why is that?"],
    ["signal", "How do I signal for help?", "How come?"],
    ["sprain", "What do I do for a sprain?", "Why though?"],
    ["desert", "How do I find water in the desert?", "Why?"],
    ["river", "How do I cross a river?", "How come?"],
    ["lightning", "How do I avoid lightning?", "Why is that?"],
    ["bleed", "How do I stop bleeding?", "Why?"],
    ["shelter", "How do I make a shelter?", "Why though?"],
    ["sun", "How do I purify water with the sun?", "How come?"],
    ["cold", "How do I treat hypothermia?", "Why?"],
    ["lost", "What should I do if I am lost?", "Why is that?"],
    ["mud", "How do I filter muddy water?", "Why?"],
    ["splint", "How do I splint an arm?", "How come?"],
    ["snake", "How do I treat a snake bite?", "Why though?"]
  ];
  const cases = [];
  for (const [id, prompt, follow] of questions) {
    cases.push({
      id,
      async check() {
        const answered = await phoneTurn(prompt, emptyConverseState(), { meaning: false });
        assert.equal(answered.answered, true, answered.text?.slice(0, 80));
        const why = step(answered.state, follow);
        assert.match(why.text, /^From /);
        assert.doesNotMatch(why.text, /rested on the notes already used/i);
        assert.doesNotMatch(why.text, /no answer/i);
      }
    });
  }
  cases.push({
    id: "silence",
    async check() {
      const missed = await phoneTurn("How many public libraries are in Reykjavik this morning?", emptyConverseState(), { meaning: false });
      assert.equal(missed.answered, false);
      const why = step(missed.state, "Why?");
      assert.match(why.text, /no answer/i);
    }
  });
  const failed = [];
  for (const item of cases) {
    try {
      await item.check();
    } catch (error) {
      failed.push(`${item.id}: ${error.message}`);
    }
  }
  console.log(`why ${cases.length - failed.length}/${cases.length}`);
  assert.equal(failed.length, 0, failed.join("\n"));
});

test("generalization: a challenge quotes the previous Ask source", async () => {
  const rows = [
    ["fire", "How do I start a fire with wet wood?", "That's wrong."],
    ["blister", "How do I treat a blister?", "I disagree, that can't be right."],
    ["signal", "How do I signal for help?", "Are you sure?"],
    ["sprain", "What do I do for a sprain?", "That seems wrong."],
    ["desert", "How do I find water in the desert?", "Prove it."],
    ["river", "How do I cross a river?", "That's incorrect."],
    ["lightning", "How do I avoid lightning?", "I don't buy that."],
    ["bleed", "How do I stop bleeding?", "You are wrong."],
    ["shelter", "How do I make a shelter?", "That does not sound right."],
    ["sun", "How do I purify water with the sun?", "No way that's right."],
    ["cold", "How do I treat hypothermia?", "That isn't right."],
    ["lost", "What should I do if I am lost?", "I disagree."],
    ["mud", "How do I filter muddy water?", "That's wrong."],
    ["splint", "How do I splint an arm?", "Are you sure?"],
    ["snake", "How do I treat a snake bite?", "That seems wrong."]
  ];
  const failed = [];
  for (const [id, prompt, follow] of rows) {
    try {
      const answered = await phoneTurn(prompt, emptyConverseState(), { meaning: false });
      assert.equal(answered.answered, true, id);
      const next = step(answered.state, follow);
      assert.match(next.text, /came from/i, next.text);
      assert.match(next.text, /what do you think is wrong/i, next.text);
      assert.doesNotMatch(next.text, /Nothing stored backs it/);
    } catch (error) {
      failed.push(`${id}: ${error.message}`);
    }
  }
  console.log(`challenge ${rows.length - failed.length}/${rows.length}`);
  assert.equal(failed.length, 0, failed.join("\n"));
});

test("generalization: universal claims against a counterexample", () => {
  const lines = [
    "All of the tents in this row are green. This tent is blue.",
    "Every battery in the box is charged, however one of them is flat.",
    "Each rope on the rack is dry, yet one of them is soaked.",
    "None of the lamps in the hall are lit, but one of them is lit.",
    "No crate in the shed is open, except one of them is open.",
    "The pumps always prime on the first pull, but this pump never primes.",
    "Every jar on the shelf holds rice, but one of them holds beans.",
    "All the canoes by the dock are red. One of them is yellow.",
    "Each map in the folder is current, yet this map is outdated.",
    "Nobody left a pack outside, however this pack is outside.",
    "The radios never share a channel, but this radio shares one.",
    "Every boot by the door is dry, but one of them is wet.",
    "All of the axes are sharp. This axe is dull.",
    "Each candle we packed is beeswax, except one of them is tallow.",
    "No seat in the truck is folded, yet one of them is folded."
  ];
  const cases = lines.map((line, index) => ({
    id: `c${index + 1}`,
    check() {
      const next = step(emptyConverseState(), line);
      assert.equal(next.action, "reply");
      assert.match(next.text, /clash/i, next.text);
      assert.match(next.text, /would have to give/i, next.text);
    }
  }));
  cases.push({
    id: "not-a-how-to",
    check() {
      const next = step(emptyConverseState(), "Moss always points north, so I can ignore the compass. Which way is north from the moss?");
      assert.equal(next.action, "pass");
    }
  });
  runArea("contradiction", cases.slice(0, 15));
  cases[15].check();
});

test("generalization: a pronoun with no antecedent and no concrete noun asks", () => {
  const asks = [
    "Can it squeeze into the trunk?",
    "Does this belong in the drawer?",
    "Will they fit under the bunk?",
    "Should that go in the pocket?",
    "Would it stay on the shelf?",
    "Can they ride in the canoe?",
    "Does it belong inside the tin?",
    "Will that sit on the dash?",
    "Could it hide under the cot?",
    "Should they rest in the crate?",
    "Would this stay inside the jar?",
    "Can it hang on the peg?",
    "Does that slide into the tube?",
    "Will it rest under the tarp?",
    "Might it sit inside the cup?"
  ];
  const cases = asks.map((line, index) => ({
    id: `p${index + 1}`,
    check() {
      const next = step(emptyConverseState(), line);
      assert.equal(next.action, "reply", next.text);
      assert.match(next.text, /what does that refer to/i);
    }
  }));
  runArea("no-antecedent", cases);
  for (const line of [
    "How do I drink the water before I store it?",
    "What should I do with cloudy water before I drink it?",
    "How hot should that water be?"
  ]) {
    const next = step(emptyConverseState(), line);
    assert.notEqual(next.text, "What does that refer to?");
    assert.equal(next.action, "pass");
  }
});
