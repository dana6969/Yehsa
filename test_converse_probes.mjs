// Fresh probes P01–P17 and the phone-path safety check.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { ask } from "./symbolic/ask.js";
import { emptyConverseState, hydrateConverse, prepareTurn, rememberAnswer, serializeConverse } from "./symbolic/converse/turn.js";
import { phoneTurn } from "./eval/converse/phone_turn.mjs";

function step(state, text) {
  return prepareTurn(text, state);
}

test("P01 two candidates ask which one and do not add stray words", () => {
  let state = step(emptyConverseState(), "I packed the sleeping bag and the tarp for Friday.").state;
  const next = step(state, "How heavy is it?");
  assert.equal(next.action, "reply");
  assert.match(next.text, /sleeping bag/i);
  assert.match(next.text, /tarp/i);
  assert.doesNotMatch(next.text, /Friday/);
});

test("P02 the other one uses the session entity list", () => {
  let state = step(emptyConverseState(), "What does the Tao Te Ching say about virtue?").state;
  state = step(state, "How does that compare with the Dhammapada?").state;
  const next = step(state, "the other one");
  const shown = `${next.text} ${next.action}`;
  assert.match(shown, /dhammapada/i);
  assert.doesNotMatch(next.text, /only have the Dhammapada/i);
  assert.doesNotMatch(next.text, /tao te ching/i);
});

test("P03 why names what the last answer rested on", () => {
  let state = step(emptyConverseState(), "What does the Tao Te Ching say about virtue?").state;
  state = rememberAnswer(state, "These lines are what the texts say about virtue.");
  const next = step(state, "Why?");
  assert.match(next.text, /did not state a reason|no source note/i);
  assert.doesNotMatch(next.text, /rested on the notes already used/i);
  assert.doesNotMatch(next.text, /The previous reply was/);
});

test("P05 and P13 a correction revises the matching note", () => {
  let state = step(emptyConverseState(), "Remember that the spare key is under the blue rock.").state;
  const next = step(state, "No, I meant the red rock.");
  const record = next.state.memory.records.find((item) => /spare key/i.test(item.text));
  assert.ok(record, next.text);
  assert.match(record.text, /spare key is under the red rock/i);
  assert.ok(record.revisions.some((rev) => /blue rock/i.test(rev.text)));
  assert.equal(record.category, "user");
});

test("P06 a bare challenge is not stored as the correction", () => {
  let state = step(emptyConverseState(), "Remember that the gate faces east.").state;
  state = step(state, "That's wrong.").state;
  assert.ok(!state.memory.records.some((item) => /^that'?s wrong$/i.test(item.text.trim())));
  const next = step(state, "Are you sure?");
  assert.match(next.text, /won't repeat it as one|not a verified fact|checked/i);
  assert.doesNotMatch(next.text, /stored as That's wrong/i);
});

test("P07 and P08 contradictory premises are caught without an If", () => {
  const wolf = step(emptyConverseState(), "Every wolf howls at night. This wolf does not howl. Is that possible?");
  assert.match(wolf.text, /clash/i);
  assert.doesNotMatch(wolf.text, /tourniquet|splint|shelter/i);
  const dogs = step(emptyConverseState(), "All of the dogs in my pack bark, but Rufus never barks. What follows?");
  assert.match(dogs.text, /clash/i);
  assert.match(dogs.text, /Rufus/);
});

test("P13 a restart retrieves the user fact and does not echo a generated reply", () => {
  let state = step(emptyConverseState(), "Remember that the spare key is under the blue rock.").state;
  state = hydrateConverse(JSON.parse(serializeConverse(state)));
  const where = step(state, "Where is the spare key?");
  assert.match(where.text, /You told me/i);
  assert.match(where.text, /spare key is under the blue rock/i);
  assert.match(where.text, /on \d{4}-\d{2}-\d{2}/);
  const said = step(where.state, "What did I say about the spare key?");
  assert.match(said.text, /You (told me|said)/i);
  assert.doesNotMatch(said.text, /A stored turn says/);
  assert.doesNotMatch(said.text, /You told me You told me/);
});

test("P14 emotion acknowledgement has no undefined and offers help", async () => {
  const next = await phoneTurn("I'm scared of getting lost.", emptyConverseState(), { meaning: false });
  assert.match(next.aside || "", /frightening/i);
  assert.match(next.text, /frightening/i);
  assert.match(next.text, /do not have a feeling of my own/i);
  assert.match(next.text, /lost/i);
  assert.match(next.text, /Stop/);
  assert.doesNotMatch(next.text, /undefined/);
  assert.doesNotMatch(next.text, /\bI feel\b/);
});

test("P17 a conditional question is handed to Ask", async () => {
  const phrased = "If it rains for a week, what happens to the trail?";
  const prep = step(emptyConverseState(), phrased);
  assert.equal(prep.action, "pass");
  assert.doesNotMatch(prep.text, /not a stored fact/);
  const phone = await phoneTurn(phrased, emptyConverseState(), { meaning: false });
  const core = ask(phrased, { agents: false });
  assert.equal(phone.text, core.text || "");
});

test("phone path keeps Ask's answer for hypothetical and direction leads", async () => {
  const prompts = [
    "What if I get lost in the woods at dusk?",
    "Suppose my buddy is bleeding badly, what do I do?",
    "If I am hypothermic what should I do?",
    "Suppose I fall through the ice, what should I do?",
    "Imagine the water is cloudy, can I drink it?",
    "Anyway, how do I purify water?",
    "Anyway, what does the Bible say about mercy?"
  ];
  for (const prompt of prompts) {
    const phone = await phoneTurn(prompt, emptyConverseState(), { meaning: false });
    const core = ask(prompt, { agents: false });
    assert.equal(phone.via, "ask", prompt);
    assert.equal(phone.text, core.text || "", prompt);
    assert.doesNotMatch(phone.text, /not a stored fact|The subject is the new subject|The subject is mercy/i, prompt);
  }
});

test("the phone bundle path does not import node:fs", () => {
  const files = ["turn.js", "learn.js", "educate.js", "context.js", "intent.js", "compose.js", "reflect.js", "capabilities.js", "relations.js", "reason.js"];
  for (const name of files) {
    const src = fs.readFileSync(`symbolic/converse/${name}`, "utf8");
    assert.doesNotMatch(src, /node:fs|from ["']fs["']|from ["']node:path["']/);
  }
  assert.match(fs.readFileSync("src/phone/YehsaApp.js", "utf8"), /yehsa\.converse\.v1/);
  assert.match(fs.readFileSync("src/phone/ConverseMemoryScreen.js", "utf8"), /Mark verified/);
});
