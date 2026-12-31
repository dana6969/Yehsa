// Verified wording failures, covered with more than the original sentences.
import assert from "node:assert/strict";
import test from "node:test";
import { emptyConverseState, explainWhy, challengeLine, prepareTurn, rememberAnswer } from "./symbolic/converse/turn.js";

function step(state, text) {
  return prepareTurn(text, state);
}

function stored(state, pattern) {
  return state.memory.records.find((item) => !item.deleted && pattern.test(item.text));
}

test("a plural subject keeps a plural verb when the place changes", () => {
  let state = step(emptyConverseState(), "The spare tent pegs are in the red pouch.").state;
  const next = step(state, "No, I meant the blue pouch.");
  const record = stored(next.state, /pegs/i);
  assert.match(record.text, /pegs are in the blue pouch/i);
  assert.doesNotMatch(record.text, /pegs is /i);
  state = step(emptyConverseState(), "The spare batteries are under the bench.").state;
  const again = step(state, "Actually, they're in the crate.");
  assert.match(stored(again.state, /batter/).text, /batteries are in the crate/i);
});

test("a possessive, a proper name, and a month do not grow an article", () => {
  let state = step(emptyConverseState(), "Jo's birthday is in April.").state;
  const next = step(state, "Correction: Jo's birthday is in May.");
  const record = stored(next.state, /birthday/i);
  assert.match(record.text, /Jo's birthday is in May/i);
  assert.doesNotMatch(record.text, /The Jo|the May/i);
  state = step(emptyConverseState(), "Sam's radio is on channel 4.").state;
  const fixed = step(state, "No, channel 9.");
  assert.match(stored(fixed.state, /radio/i).text, /channel 9|is 9/i);
  assert.equal(fixed.action, "reply");
  assert.doesNotMatch(fixed.text, /dictionary|headword/i);
});

test("a correction keeps the determiner the user just said", () => {
  let state = step(emptyConverseState(), "The canoe is at the south dock.").state;
  const moved = step(state, "No, the canoe is south dock.");
  assert.match(stored(moved.state, /canoe/i).text, /^The canoe is south dock/i);
  assert.doesNotMatch(stored(moved.state, /canoe/i).text, /\bat south\b/i);
  state = step(emptyConverseState(), "The dog's name is Rex.").state;
  const named = step(state, "Correction: the dog's name is Baxter.");
  assert.match(stored(named.state, /name/i).text, /The dog's name is Baxter/i);
  assert.doesNotMatch(stored(named.state, /name/i).text, /^Dog's name/i);
});

test("the user's own determiner stays on the place", () => {
  const state = step(emptyConverseState(), "The canoe is at the south dock.").state;
  const record = stored(state, /canoe/i);
  assert.match(record.text, /at the south dock/i);
  const next = step(state, "Actually, it's at the north pier.");
  assert.match(stored(next.state, /canoe/i).text, /at the north pier/i);
});

test("a pronoun or a short phrase revises the latest note", () => {
  let state = step(emptyConverseState(), "The trail snack is dried fruit.").state;
  const food = step(state, "Actually, it's beef jerky.");
  assert.match(stored(food.state, /snack/i).text, /beef jerky/i);
  assert.doesNotMatch(food.text, /don't have a stored note/i);
  state = step(emptyConverseState(), "The spare coil is in the cabin.").state;
  const place = step(state, "Actually, it's in the trunk.");
  assert.match(stored(place.state, /coil/i).text, /in the trunk/i);
});

test("the other one is the member that is not the current focus", () => {
  let state = step(emptyConverseState(), "What does the Tao Te Ching say about virtue?").state;
  state = step(state, "How does that compare with the Dhammapada?").state;
  const other = step(state, "And the other one?");
  assert.match(other.text, /dhammapada/i);
  assert.match(other.text, /virtue/i);
  assert.doesNotMatch(other.text, /tao te ching/i);
  state = step(emptyConverseState(), "Compare the Kybalion and the Bible on cause.").state;
  state = step(state, "How does the Bible compare on that?").state;
  const next = step(state, "And the other one?");
  assert.match(next.text, /kybalion/i);
  assert.doesNotMatch(next.text, /bible/i);
});

test("why uses a cause in the answer or the source, and says so when there is none", () => {
  const caused = explainWhy({
    answered: true,
    text: "Bring water to a rolling boil. Heat is what matters here.",
    evidence: [{ source: "Water note", text: "Boiling works because it kills germs in the water." }]
  });
  assert.match(caused, /because it kills germs/i);
  assert.match(caused, /Water note/);
  assert.doesNotMatch(caused, /did not state a reason/i);
  const onlyAnswer = explainWhy({
    answered: true,
    text: "A rolling boil kills germs. Let it cool covered.",
    evidence: []
  });
  assert.match(onlyAnswer, /kills germs/i);
  const none = explainWhy({ answered: true, text: "These lines are what the texts say about virtue.", evidence: [] });
  assert.match(none, /did not state a reason/i);
});

test("a challenge uses a citation that is only in the answer text", () => {
  const line = challengeLine({
    answered: true,
    text: "Hold the boil for one minute.\n\nSources: CDC; EPA.",
    evidence: []
  });
  assert.match(line, /came from CDC/i);
  assert.match(line, /what do you think is wrong/i);
  assert.doesNotMatch(line, /Nothing stored backs it/);
  const backed = challengeLine({ answered: true, text: "That is stored as the gate faces east.", evidence: [] });
  assert.match(backed, /Nothing stored backs it/);
});

test("a contradiction is between claims, not the question that follows", () => {
  const asked = step(emptyConverseState(), "Every jar on the shelf is sealed, but one is open. What does that mean?");
  assert.match(asked.text, /clash/i);
  assert.doesNotMatch(asked.text, /What does that mean/);
  const quiet = step(emptyConverseState(), "All of the canteens are full, however one is empty.");
  assert.equal(quiet.action, "reply");
  assert.match(quiet.text, /clash|would have to give/i);
  const ours = step(emptyConverseState(), "All our dogs bark, but this one never barks.");
  assert.match(ours.text, /clash/i);
  assert.doesNotMatch(ours.text, /the our claim/i);
});

test("an unresolved drink question asks what it refers to, and a survival lead still passes", async () => {
  const { ask } = await import("./symbolic/ask.js");
  const bare = step(emptyConverseState(), "Is that safe to drink?");
  assert.equal(bare.action, "reply");
  assert.match(bare.text, /what does that refer to/i);
  const lasting = step(emptyConverseState(), "How long will it last?");
  assert.equal(lasting.action, "reply");
  assert.match(lasting.text, /what does that refer to/i);
  const those = step(emptyConverseState(), "Should I bring those?");
  assert.equal(those.action, "reply");
  assert.match(those.text, /what does that refer to/i);
  const led = step(emptyConverseState(), "What if I get lost in the woods at dusk?");
  assert.equal(led.action, "pass");
  assert.equal(led.text, "What if I get lost in the woods at dusk?");
  const direct = ask("What if I get lost in the woods at dusk?", { agents: false });
  assert.equal(led.text, "What if I get lost in the woods at dusk?");
  assert.match(direct.text || "", /stop|stay/i);
});

test("a stored answer can be challenged after rememberAnswer keeps the citation", async () => {
  const state = rememberAnswer(emptyConverseState(), "Strain it, then boil it, because heat kills germs.", {
    source: "Making water safe — a field note",
    hits: [{ title: "Making water safe", text: "A rolling boil kills germs.", symbol: "water" }]
  });
  const next = step(state, "That's wrong.");
  assert.match(next.text, /Making water safe/i);
  assert.match(next.text, /kills germs/i);
  assert.doesNotMatch(next.text, /Nothing stored backs it/);
  const sure = step(state, "Are you sure?");
  assert.match(sure.text, /Making water safe|field note/i);
  assert.doesNotMatch(sure.text, /Nothing stored backs it/);
  const sound = step(state, "That doesn't sound right to me.");
  assert.equal(sound.action, "reply");
  assert.match(sound.text, /Making water safe|field note/i);
  const chips = (await import("./symbolic/chat_turn.js")).sourceChips({
    kind: "reference",
    symbol: "bee_wasp_sting",
    hits: [{ title: "Bee and wasp stings", symbol: "bee_wasp_sting", text: "Scrape the stinger." }]
  });
  assert.deepEqual(chips, ["Bee and wasp stings"]);
  const wrongNote = explainWhy({
    answered: true,
    text: "Cook the mushroom thoroughly before you eat it.",
    evidence: [{ source: "Fridge note", title: "Fridge outage", text: "The fridge failed because the power was out." }]
  });
  assert.doesNotMatch(wrongNote, /fridge|power was out/i);
  assert.match(wrongNote, /did not state a reason/i);
});

test("the other thing is not asked as a source, and a bare compare uses the two books", () => {
  let state = step(emptyConverseState(), "The lantern is brighter than the headlamp.").state;
  const other = step(state, "What about the other one?");
  assert.equal(other.action, "rewrite");
  assert.match(other.text, /lantern/i);
  assert.doesNotMatch(other.text, /what does/i);
  state = step(emptyConverseState(), "What does the Tao Te Ching say about patience?").state;
  state = step(state, "What does the Dhammapada say about patience?").state;
  const compared = step(state, "compare them");
  assert.equal(compared.action, "rewrite");
  assert.match(compared.text, /Tao/i);
  assert.match(compared.text, /Dhammapada/i);
  assert.match(compared.text, /patience/i);
  const swapped = step(state, "What about the other one?");
  assert.equal(swapped.action, "rewrite");
  assert.match(swapped.text, /Tao/i);
  assert.match(swapped.text, /patience/i);
  assert.doesNotMatch(swapped.text, /what does dhammapada say about patience/i);
});

test("a challenge is not rewritten, a short correction lands, and a dangling it asks", () => {
  let state = step(emptyConverseState(), "A nosebleed stops with pressure.").state;
  const doubt = step(state, "Hmm, I don't think that's right.");
  assert.equal(doubt.action, "reply");
  assert.doesNotMatch(doubt.text, /nosebleed's right|nosebleed stops is right/i);
  const certain = step(state, "Really? Are you certain?");
  assert.equal(certain.action, "reply");
  assert.match(certain.text, /previous answer|pressure|checked/i);
  const lost = step(emptyConverseState(), "Is it too heavy to move?");
  assert.equal(lost.action, "reply");
  assert.match(lost.text, /what does that refer to/i);
  state = step(emptyConverseState(), "The spare coil is in the truck.").state;
  const moved = step(state, "No wait, the grain bin.");
  assert.equal(moved.action, "reply");
  assert.match(stored(moved.state, /coil|bin/i).text, /grain bin/i);
});

test("a named scripture book is not answered from a survival card, and a feeling is not echoed", async () => {
  const { ask } = await import("./symbolic/ask.js");
  const bible = ask("Bible on patience");
  assert.equal(bible.kind, "spiritual");
  assert.match(bible.text, /Bible|KJV|patience/i);
  assert.doesNotMatch(bible.text, /survival|long wait/i);
  const felt = step(emptyConverseState(), "I'm feeling really overwhelmed tonight");
  assert.equal(felt.action, "reply");
  assert.match(felt.text, /a lot to carry/i);
  assert.doesNotMatch(felt.text, /frightening|named-fear|Wording:|overwhelmed tonight/i);
});

test("a universal plus an instance derives the instance, and a safety question stays on its subject", async () => {
  const derived = step(emptyConverseState(), "Every zibble glows when wet. This narf is a zibble. Does the narf glow when wet?");
  assert.equal(derived.action, "reply");
  assert.match(derived.text, /narf glows when wet/i);
  assert.doesNotMatch(derived.text, /does not sit with|clash/i);
  const led = step(emptyConverseState(), "If every zibble glows when wet, and this narf is a zibble, does the narf glow when wet?");
  assert.match(led.text, /narf glows when wet/i);
  assert.doesNotMatch(led.text, /then and this/i);
  const { ask } = await import("./symbolic/ask.js");
  const mushroom = ask("Can I eat a raw mushroom I found in the woods?");
  assert.notEqual(mushroom?.symbol, "hen_of_the_woods");
  const stream = ask("Is water from a brook safe if I melt snow nearby?");
  assert.notEqual(stream?.symbol, "guide_water_collect");
  if (stream?.text) assert.match(stream.text, /brook|stream|treat|boil/i);
});

test("the same questions stay identical when time passes, and meaning uses one thread", async () => {
  const { ask } = await import("./symbolic/ask.js");
  const { meaningSessionOptions } = await import("./symbolic/meaning/embed_node.js");
  const questions = [
    "how do I stop heavy bleeding",
    "Bible on patience",
    "Every zibble glows when wet. This narf is a zibble."
  ];
  const first = questions.map((question) => ask(question)?.text || "");
  await new Promise((resolve) => setTimeout(resolve, 40));
  const second = questions.map((question) => ask(question)?.text || "");
  assert.deepEqual(second, first);
  const options = meaningSessionOptions();
  if (!process.env.YEHSA_MEANING_THREADS) assert.equal(options.intraOpNumThreads, 1);
  assert.equal(options.interOpNumThreads, 1);
});
