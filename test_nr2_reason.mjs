// nr2 native reasoning: stance (negation, prohibition vs command, reversal markers, speakers), means
// conflicts, references bound to their own book, named sources the library lacks, and the
// "not enough evidence" answer. Properties of any input, not stored answers. Words only (no model).
import assert from "node:assert/strict";
import test from "node:test";
import { planReasoning, probePlan, probeSaysNone } from "./symbolic/reason/reason.js";
import { stanceOn, meansOf, NEW_RULE, OLD_RULE, wordIs } from "./symbolic/reason/stance.js";
import { verdictOf } from "./symbolic/reason/verdict.js";
import { absentNames, bibleBooksIn } from "./symbolic/reason/names.js";
import { contentStems } from "./symbolic/reason/claims.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";

const entries = libraryList({ docs: [] });
const S = (w) => contentStems(w)[0];
const item = (id, text, sourceId = "s") => ({ id, text, sourceId, score: 1 });

test("stance: a refusal, an order, a prohibition and a protection are told apart", () => {
  assert.deepEqual([stanceOn("I will not fight!", S("fight")).pol, stanceOn("I will not fight!", S("fight")).how], [-1, "refuse"]);
  assert.equal(stanceOn("Fight! vanquish foes", S("fight")).how, "command");
  assert.equal(stanceOn("Swear not at all", S("swear")).how, "forbid");
  assert.equal(stanceOn("Thou shalt not kill.", S("kill")).how, "forbid");
  assert.equal(stanceOn("But I say unto you, Love your enemies", S("love")).how, "command");
  assert.equal(stanceOn("the right of the people to keep and bear Arms, shall not be infringed.", S("weapons")).how, "protect");
  assert.equal(stanceOn("Those sharp weapons are instruments of evil omen", S("weapons")).pol, -1);
  // future tense is not an order; a noun before its verb is not an order
  assert.notEqual(stanceOn("A man's pride shall bring him low", S("pride")).pol, 1);
  assert.notEqual(stanceOn("but love covereth all sins", S("love")).how, "command");
  // a concession is not said of the subject
  assert.equal(stanceOn("Now arms, however beautiful, are instruments of evil omen", S("arms")).pol, -1);
});

test("means: 'by faith, not by works' against 'by works, not by faith only'", () => {
  const r = meansOf("Therefore we conclude that a man is justified by faith without the deeds of the law.");
  const j = meansOf("Ye see then how that by works a man is justified, and not by faith only.");
  assert.ok(r.pos.includes(S("faith")) && r.neg.includes(S("deeds")));
  assert.ok(j.pos.includes(S("works")) && j.neg.includes(S("faith")));
  const v = verdictOf([{ label: "Romans", sourceId: "a", items: [item("a1", "Therefore we conclude that a man is justified by faith without the deeds of the law.", "a")] }, { label: "James", sourceId: "b", items: [item("b1", "Ye see then how that by works a man is justified, and not by faith only.", "b")] }], [S("faith"), S("works")]);
  assert.equal(v.verdict, "disagree");
  assert.equal(v.how, "means");
});

test("reversal: 'it hath been said ... But I say unto you' is a disagreement, quoted both ways", () => {
  assert.ok(OLD_RULE.test("Ye have heard that it hath been said, An eye for an eye, and a tooth for a tooth:"));
  assert.ok(NEW_RULE.test("But I say unto you, That ye resist not evil"));
  const v = verdictOf([
    { label: "Exodus", sourceId: "x", items: [item("x1", "Eye for eye, tooth for tooth, hand for hand, foot for foot,", "x")] },
    { label: "Matthew", sourceId: "m", items: [item("m1", "Ye have heard that it hath been said, An eye for an eye, and a tooth for a tooth:", "m"), item("m2", "But I say unto you, That ye resist not evil: but whosoever shall smite thee on thy right cheek, turn to him the other also.", "m")] }
  ], [S("retaliation")]);
  assert.equal(v.how, "reversal");
  assert.deepEqual([v.oldId, v.newId, v.ruleId], ["m1", "m2", "x1"]);
});

test("speakers: Arjuna refusing and Krishna ordering disagree; two blames agree; no stance is unclear", () => {
  const d = verdictOf([{ label: "Arjuna", items: [item("g1", "And sighing, 'I will not fight!' held silence then.")] }, { label: "Krishna", items: [item("g2", "Therefore, O Prince! Fight! vanquish foes!")] }], [S("fight")], { against: true });
  assert.equal(d.verdict, "disagree");
  const a = verdictOf([{ label: "A", sourceId: "a", items: [item("a", "Let a man overcome anger by love", "a")] }, { label: "B", sourceId: "b", items: [item("b", "A soft answer turneth away wrath", "b")] }], [S("anger")]);
  assert.equal(a.verdict, "agree");
  const u = verdictOf([{ label: "A", sourceId: "a", items: [item("a", "The river runs to the sea", "a")] }, { label: "B", sourceId: "b", items: [item("b", "The sea is wide", "b")] }], [S("sea")]);
  assert.equal(u.verdict, "unclear");
});

test("references are bound to their own book", () => {
  const p = planReasoning("Compare Proverbs 16:18 and the Tao Te Ching on pride", { entries });
  assert.deepEqual(Object.keys(p.refs), ["scripture:proverbs"]);
  const q = planReasoning("Compare Tao Te Ching chapter 8 and chapter 78 on water.", { entries });
  assert.deepEqual(q.refs["book:tao"].map((r) => r.chapter), [8, 78]);
  const m = planReasoning("What does ATP 4-02.11 say about splints, and what does Proverbs 3:5 say about trust?", { entries });
  assert.ok(!m || !Object.values(m.refs).flat().some((r) => r.n === 11));
  assert.deepEqual(bibleBooksIn("Do Paul in Romans and James agree about faith?").map((b) => b.id).sort(), ["scripture:james", "scripture:romans"]);
});

test("a named book the library lacks is reported, and 'who wrote Hamlet?' is not a library question", () => {
  assert.ok(absentNames("What does the Quran say about charity?").some((a) => /quran/i.test(a.name)));
  const p = planReasoning("What does the Quran say about charity, and does the Bible agree?", { entries });
  assert.ok(p.absent.some((a) => /quran/i.test(a.name)));
  assert.equal(planReasoning("Who wrote the play Hamlet?", { entries }), null);
  assert.equal(routeAsk("Who wrote the play Hamlet?", { entries }), null);
});

test("not enough evidence: an absent book, a quoted line no book has, and a one-source probe", async () => {
  const engine = await makeEngine({ meaning: false });
  const a = await engine.answer("What does the Quran say about charity, and does the Bible agree?");
  const body = a.result.sections.slice(1).map((s) => s.text).join("\n");
  assert.match(body, /Not enough evidence in your library: (?:the )?Quran is not in your library/i);
  assert.doesNotMatch(a.result.text, /Every source you named was quoted/);
  assert.equal(a.result.answered, true);
  assert.equal(a.result.confident, false);
  const b = await engine.answer("What does the Bible say about dinosaurs?");
  // v5: a one-source question is read by reasoning ("single"); "probe" when the source has nothing.
  assert.match(b.route, /^(?:probe|single)$/);
  assert.ok(probeSaysNone(b.result));
  // The Bible is in the library: "I couldn't find a passage", never "not enough evidence" (conservative).
  assert.match(b.result.text, /I couldn't find a passage in the Bible on dinosaurs/);
  assert.doesNotMatch(b.result.text, /Not enough evidence/);
  // a one-source question the source does answer stays on its ordinary path
  const c = await engine.answer("What does the Dhammapada say about anger?");
  assert.notEqual(c.route, "probe");
  assert.ok(probePlan("What does the Dhammapada say about anger?", { entries }));
  assert.equal(probePlan("Tao Te Ching chapter 8", { entries }), null);
});

test("a stance word family: 'Arms' are weapons, 'slay' is kill, but 'harm' is not 'arm'", () => {
  assert.ok(wordIs("Arms", S("weapons")));
  assert.ok(wordIs("slay", S("kill")));
  assert.ok(!wordIs("harm", "arm"));
});
