// Native reasoning layer (symbolic/reason): planning, claim reading, grounding, alignment, routing,
// and end-to-end answers on the bundled library (words only, no model, so it runs in the test suite).
// No question here has a stored answer: every check is a property any reasoned answer must have.
import assert from "node:assert/strict";
import test from "node:test";
import { planReasoning } from "./symbolic/reason/reason.js";
import { readClaim, statedRelation, phraseBetween, contentStems } from "./symbolic/reason/claims.js";
import { negatedSpan, mastered, alignIntent } from "./symbolic/reason/align.js";
import { ungrounded } from "./symbolic/reason/synthesize.js";
import { sameFamily } from "./symbolic/reason/evidence.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";
import { universalProblems } from "./eval/reasoning/checks.mjs";

const entries = libraryList({ docs: [] });
const S = (w) => contentStems(w)[0];

test("a compound question becomes several intents, each with the sources it names", () => {
  const p = planReasoning("What do the Bhagavad Gita and the Dhammapada say about anger, and how does the Bible treat forgiveness?", { entries });
  assert.equal(p.intents.length, 2);
  assert.deepEqual(p.intents[0].sources, ["book:gita", "book:dhammapada"]);
  assert.deepEqual(p.intents[0].focus, ["anger"]);
  assert.deepEqual(p.intents[1].sources, ["book:kjv"]);
  assert.deepEqual(p.intents[1].focus, ["forgiveness"]);
});

test("a back-reference ('do they agree on that?') carries the previous clause's sources", () => {
  const p = planReasoning("What does the Tao Te Ching say about water, and does the Bible agree with that?", { entries });
  const last = p.intents[p.intents.length - 1];
  assert.ok(last.sources.includes("book:kjv"));
  assert.ok(last.sources.includes("book:tao"), JSON.stringify(last.sources));
});

test("claim reading: stated relations, cause cues, and a capitalised noun 'Causes' is not a cause", () => {
  assert.equal(statedRelation("The fear of the LORD is the beginning of wisdom").rel, "beginning");
  assert.equal(readClaim("Pride causes destruction.").cause.cue, "causes");
  assert.equal(readClaim("Causes are found everywhere.").cause, null);
  assert.ok(phraseBetween("There is no fear in love; but perfect love casteth out fear", "fear", "love"));
});

test("negation: a near negator counts; a second negation in the same clause makes it unsure", () => {
  assert.equal(negatedSpan("He is free from desire.", S("desire")), "free from desire");
  assert.equal(negatedSpan("When there is this abstinence from action, good order is universal.", S("action")), "abstinence from action");
  assert.equal(negatedSpan("No man shall 'scape from act By shunning action", S("action")), null);
  assert.equal(negatedSpan("Anger is a fire.", S("anger")), null);
  assert.ok(mastered("Let a man overcome anger by love", S("anger")));
});

test("word families stay tight (elect is not electricity)", () => {
  assert.equal(sameFamily(S("elect"), S("electricity")), false);
  assert.equal(sameFamily(S("desire"), S("desires")), true);
});

test("grounding check flags an analysis word that no cited quote or template contains", () => {
  const quotes = "Dhammapada Let a man overcome anger by love"; // titles are allowed words too
  assert.deepEqual(ungrounded("Dhammapada [1] names a way: \"overcome anger by love\".", quotes), []);
  assert.ok(ungrounded("Dhammapada [1] says anger causes cancer.", quotes).includes("cancer"));
});

test("alignment with one-sided evidence makes no cross-source claim", () => {
  const claimOf = (id, sourceId, text) => ({ id, sourceId, title: sourceId, text, claim: readClaim(text) });
  const intent = { kind: "agree", focus: ["anger"], sources: ["a", "b"] };
  const groups = [{ source: { id: "a", title: "A" }, items: [claimOf(1, "a", "Let a man overcome anger by love.")] }, { source: { id: "b", title: "B" }, items: [] }];
  const f = alignIntent(intent, groups).findings;
  assert.equal(f.filter((x) => x.type === "agree" || x.type === "tension").length, 0);
  assert.ok(f.some((x) => x.type === "gap" && x.sourceId === "b"), "the silent source is reported as a gap");
});

test("routing: safety, calculator, exact references and single-source questions keep the core path", () => {
  for (const q of ["How do I stop severe bleeding?", "Is this mushroom safe to eat?", "what is 12 * 7", "John 3:16", "What does the Bible say about love?", "Will it rain tonight?"]) {
    const r = routeAsk(q, { entries, docs: [] });
    assert.ok(!r || (r.kind !== "reason" && !r.plan), `${q} -> ${r?.kind}`);
  }
  const c = routeAsk("Compare the Tao Te Ching and the Kybalion on balance", { entries, docs: [] });
  assert.equal(c.kind, "compare");
  assert.ok(c.plan);
  const r = routeAsk("Where do the Dhammapada and the Bible disagree about the self?", { entries, docs: [] });
  assert.ok(r && r.plan, "two named sources get a reasoning plan");
});

test("end to end (words only): numbered quotes are verbatim and verified, analysis cites only them, gaps are stated", async () => {
  const engine = await makeEngine({ meaning: false });
  const titles = [...new Set([...engine.lib.verses.values(), ...engine.lib.plain].map((s) => s.title))];
  const qs = [
    "Do the Bhagavad Gita and the Dhammapada agree about anger?",
    "How do the Kybalion and Thrice-Greatest Hermes relate vibration and motion?",
    "What do the Tao Te Ching and the Home Canning Manual say about quantum entanglement?"
  ];
  for (const q of qs) {
    // eslint-disable-next-line no-await-in-loop
    const got = await engine.answer(q);
    const res = got.result;
    assert.ok(res, q);
    assert.deepEqual(universalProblems(res, titles), [], q);
    if (res.reasoning.analysis.length) {
      assert.match(res.text, /Yehsa's analysis \(my reading of the numbered quotes/);
      const quotesAt = res.text.indexOf("From the sources");
      assert.ok(quotesAt >= 0 && quotesAt < res.text.indexOf("Yehsa's analysis"), "quotes come before and apart from the analysis");
    }
    for (const c of res.citations) assert.equal(c.verified, true, `${q}: citation ${c.n} verified`);
  }
  const none = (await engine.answer(qs[2])).result;
  assert.equal(none.reasoning.confidence.level, "Low");
  assert.equal(none.passages.length, 0, "no quote is invented");
  assert.equal(none.reasoning.analysis.length, 0);
  // Both books are in the library: a search that found nothing is said as that, never as an absence.
  assert.match(none.text, /I couldn't find a passage in Tao Te Ching on quantum entanglement/);
  assert.doesNotMatch(none.text, /Not enough evidence/);
});
