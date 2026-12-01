// Yehsa's integrated answer (symbolic/integrated): one message, core answer unchanged, plus verified
// library passages; the speed test's shared runner; the small-model output check.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { composeGrounded, groundedCandidates, groundedEligible, namedTitle, paragraphNumber, subjectWords, verbatimIn, verifyQuotes, withoutWords } from "./symbolic/integrated/grounded_answer.js";
import { runBench, judgeQuotes, coreCorrect } from "./symbolic/integrated/bench_core.js";
import { BENCH_QUESTIONS } from "./symbolic/integrated/bench_questions.js";
import { checkFused, fusionMessages, fusionPassages } from "./symbolic/integrated/fusion.js";
import { loadLibrary } from "./eval/integrated/library_node.mjs";

const lib = loadLibrary();

test("safety, medical, numbers and urgent questions stay exactly as the core answered", () => {
  for (const kind of ["medical", "calculator", "weather", "herbology", "emergency", "about"]) {
    assert.equal(groundedEligible("how do I do this thing", { answered: true, text: "x", kind }).ok, false, kind);
  }
  assert.equal(groundedEligible("he is bleeding badly what do I do", { answered: true, text: "x", kind: "survival" }).ok, false);
  assert.equal(groundedEligible("how do I make a snare", { answered: true, text: "Snares...", kind: "survival", settled: true }).ok, true);
  const out = composeGrounded("how much is 2 mg per kg", { answered: true, text: "Core.", kind: "calculator" }, { sources: lib });
  assert.equal(out.text, "Core.");
  assert.equal(out.added, 0);
});

test("subject words drop ask words and book names; 'without X' is kept apart", () => {
  assert.deepEqual(subjectWords("what does the tao say about water"), ["water"]);
  assert.ok(subjectWords("how do I find north without a compass").includes("north"));
  assert.deepEqual(withoutWords("how do I find north without a compass"), ["compass"]);
  assert.ok(namedTitle("what does the dhammapada say about anger")("Dhammapada (Muller)"));
  assert.equal(namedTitle("how do I make a snare"), null);
});

test("library passages are quoted word for word from the book they cite, with the page", () => {
  const core = { answered: true, text: "Snares are wire or cord loops. (field note)", kind: "survival", source: "Snares - a field note" };
  const step = groundedCandidates("how do I make a snare", core, { sources: lib });
  assert.ok(step.candidates.length > 0, "the survival manual has snare passages");
  for (const c of step.candidates) {
    assert.equal(c.verified, true);
    assert.match(c.title, /^ATP /);
  }
  // Without vectors only passages that hold every subject word are kept.
  const out = composeGrounded("how do I make a snare", core, { candidates: step.candidates });
  assert.ok(out.text.startsWith(core.text), "the core answer leads, unchanged");
  for (const q of verifyQuotes(out.quotes, { sources: lib })) assert.equal(q.ok, true, q.text);
  for (const q of out.quotes) assert.match(q.where, /^page \d+/);
});

test("a field question never draws on the history or law books unless they are named", () => {
  const core = { answered: true, text: "Build the fire on a dry platform.", kind: "survival" };
  const step = groundedCandidates("how do I build a fire in the rain", core, { sources: lib });
  assert.ok(step.candidates.every((c) => /^ATP /.test(c.title)), JSON.stringify(step.candidates.map((c) => c.title)));
  const named = groundedCandidates("what does the constitution say about the president", { answered: true, text: "x", kind: "general" }, { sources: lib });
  assert.ok(named.candidates.every((c) => /Constitution/.test(c.title)));
});

test("manual paragraph numbers are found for the sentence", () => {
  const chunk = "6-38. For warmth, the debris hut is one of the best. 6-39. Build it small. It holds heat.";
  assert.equal(paragraphNumber(chunk, "It holds heat."), "6-39");
  assert.equal(paragraphNumber(chunk, "For warmth, the debris hut is one of the best."), "6-38");
  assert.ok(verbatimIn("debris hut is one", chunk));
  assert.equal(verbatimIn("debris hut is two", chunk), false);
});

test("the fixed speed-test set has 24 questions and the runner counts network use and the 2 s target", async () => {
  assert.equal(BENCH_QUESTIONS.length, 24);
  assert.equal(new Set(BENCH_QUESTIONS.map((q) => q.id)).size, 24);
  let t = 0;
  let net = 0;
  const io = {
    now: () => t,
    memory: () => ({ rssBytes: 100 * 1048576 }),
    network: () => net,
    core: async () => { t += 10; return { answered: true, text: "fire", kind: "survival", symbol: "fire" }; },
    ground: async () => { t += 2500; net += 1; return { quotes: [{ title: "ATP 3-50.21 Survival", where: "page 1", text: "fire is good", verified: true }], text: "x" }; }
  };
  const r = await runBench(BENCH_QUESTIONS.slice(0, 2), io);
  assert.equal(r.questions, 2);
  assert.equal(r.under2s, 0);
  assert.equal(r.firstUnder2s, 2);
  assert.equal(r.networkRequests, 2);
  assert.equal(r.coldFirstMs, 10);
});

test("bench judging: core labels and on-topic passages", () => {
  const item = BENCH_QUESTIONS.find((q) => q.id === "tao-water");
  assert.equal(coreCorrect(item, { answered: true, text: "Tao Te Ching (Legge), Ch. 8.1", kind: "spiritual" }), true);
  assert.deepEqual(judgeQuotes(item, { quotes: [{ title: "Tao Te Ching (Legge)", text: "nothing softer than water" }, { title: "Bible (KJV)", text: "water" }] }), { added: 2, onTopic: 1, wrong: 1 });
});

test("small-model output keeps only grounded sentences", () => {
  const passages = fusionPassages({ lead: "Boil water for 1 minute.", quotes: [{ title: "ATP 3-50.21 Survival", where: "page 9", text: "Boiling kills germs in water." }] });
  assert.equal(passages.length, 2);
  const msgs = fusionMessages("how do I purify water", passages);
  assert.match(msgs[1].content, /\[1\] \(Yehsa's notes\) Boil water/);
  const got = checkFused("Boil water for 1 minute [1]. Boil it for 10 minutes [2]. Add iodine tablets from the store [3].", "how do I purify water", passages);
  assert.equal(got.kept, 1);
  assert.equal(got.dropped, 2);
});

test("getMappedAction's path and Ask's core never load the integrated layer", () => {
  for (const f of ["symbolic/symbolic_dictionary.js", "symbolic/ask.js", "symbolic/phone_field.js"]) {
    assert.doesNotMatch(fs.readFileSync(f, "utf8"), /integrated\//, f);
  }
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  assert.match(app, /attachLibrary\(answerId, text, result, generation\)/);
  assert.match(app, /onOpen\("bench"\)/);
  assert.doesNotMatch(fs.readFileSync("src/phone/grounded_provider.js", "utf8"), /fetch\(/);
});
