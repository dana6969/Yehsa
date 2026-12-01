// nr4 conservative mode (the reasoning default) and the "Reasoning across books (experimental)" switch.
// Conservative: no stance labels, a verdict line only from a high-precision rule (reversal, means, an
// explicit order pair on the same thing), never "Verdict: not clear" or a merged "Both ..." line,
// "not enough evidence" only for what the library lacks ("I couldn't find a passage in X" otherwise),
// and High only when every named source and place was quoted. Words only (no model).
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { ruleBacked, DEFAULT_REASON_MODE } from "./symbolic/reason/synthesize.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";
import * as nav from "./src/phone/nav_model.js";

const entries = libraryList({ docs: [] });
const LABELS = /\b(?:urges|forbids|refuses|protects|negates|with approval|with disapproval|as the way|get the better of|being without|is needed|it is not by|keep away from|warns of what)\b/;
let engine;
const ask = async (q) => {
  engine = engine || (await makeEngine({}));
  return engine.answer(q);
};

test("conservative is the default mode", () => {
  assert.equal(DEFAULT_REASON_MODE, "conservative");
});

test("ruleBacked: only reversal, means and an explicit order pair on the same thing", () => {
  const stance = (verdict, a, b, cross = false) => ({ type: "verdict", how: "stance", verdict, lead: { a: { how: a }, b: { how: b }, cross } });
  assert.ok(ruleBacked({ type: "verdict", how: "reversal" }));
  assert.ok(ruleBacked({ type: "verdict", how: "means" }));
  assert.ok(ruleBacked(stance("disagree", "command", "forbid")));
  assert.ok(ruleBacked(stance("agree", "forbid", "forbid")));
  assert.ok(ruleBacked(stance("agree", "overcome", "overcome")));
  assert.equal(ruleBacked(stance("agree", "warn", "blame")), false, "a label pair is not a rule");
  assert.equal(ruleBacked(stance("disagree", "praise", "blame")), false);
  assert.equal(ruleBacked(stance("disagree", "command", "forbid", true)), false, "different subjects");
  assert.equal(ruleBacked(stance("partly", "command", "forbid")), false);
  assert.equal(ruleBacked({ type: "verdict", how: null, verdict: "unclear" }), false);
  assert.equal(ruleBacked({ type: "together" }), false);
});

test("answers carry no labels, no 'not clear' verdict and no merged lines", async () => {
  for (const q of [
    "Do the Tao Te Ching, the Dhammapada and the Bhagavad Gita agree about desire?",
    "Do the Tao Te Ching and Proverbs agree about pride and arrogance?",
    "Do Ecclesiastes 1:18 and Proverbs 3:13 agree about wisdom?",
    "Does the Bhagavad Gita's teaching on fighting agree with what the Tao Te Ching says about weapons?",
    "How does the Kybalion connect vibration and mind?"
  ]) {
    const r = (await ask(q)).result;
    if (!r) continue;
    const said = r.reasoning.analysis.map((a) => a.text).join("\n");
    assert.doesNotMatch(said, LABELS, q);
    assert.doesNotMatch(r.text, /Verdict: not clear/, q);
    assert.doesNotMatch(said, /^Both\b/m, q);
    for (const a of r.reasoning.analysis) assert.equal(a.type, "verdict", `${q}: only verdict lines`);
  }
});

test("a high-precision rule still gives its verdict", async () => {
  const rev = (await ask("Does Matthew 5:38-39 agree with Exodus 21:24 about an eye for an eye?")).result;
  assert.match(rev.text, /Verdict: they disagree/);
  const same = (await ask("Do Leviticus 19:18 and Matthew 22:39 agree about loving your neighbour?")).result;
  assert.match(same.text, /Verdict: they agree/);
  assert.doesNotMatch(same.text, LABELS);
});

test("not enough evidence only for what the library lacks; a missed search says so plainly", async () => {
  const absent = (await ask("What do the Quran and the Bhagavad Gita say about charity?")).result;
  assert.match(absent.text, /Not enough evidence in your library: (?:the )?Quran is not in your library/i);
  const missed = (await ask("Do the Tao Te Ching and the Gita agree about electricity?")).result;
  assert.doesNotMatch(missed.text, /Not enough evidence/);
  assert.match(missed.text, /I couldn't find a passage in Tao Te Ching on electricity/);
  assert.equal(missed.reasoning.confidence.level, "Low");
});

test("High only when every named source and place was quoted", async () => {
  for (const q of ["What does Matthew 5:9 say about peacemakers, and what does the Book of Mormon say about peace?", "Does the Constitution agree with Romans 13:1 about rulers?"]) {
    const r = (await ask(q)).result;
    assert.notEqual(r.reasoning.confidence.level, "High", q);
  }
});

test("switch off: Ask routes exactly as before reasoning (no plan anywhere)", () => {
  for (const q of [
    "Compare the Tao Te Ching and the Bhagavad Gita on desire",
    "Do Proverbs and the Dhammapada agree about anger?",
    "What does the Constitution say about how long a President serves, and how can a President be removed from office?",
    "What does the Bible say about dinosaurs?"
  ]) {
    const off = routeAsk(q, { entries, reasoning: false });
    assert.ok(!off || !off.plan, `${q}: no plan when off`);
    assert.notEqual(off?.kind, "reason", q);
  }
  // on (the eval and bench default): the same question reaches reasoning
  assert.ok(routeAsk("Do Proverbs and the Dhammapada agree about anger?", { entries }).plan);
});

test("the switch: on by default (v5), persisted, under Intelligence & Learning on the Helpers screen", () => {
  const setting = fs.readFileSync("src/phone/reasoning_setting.js", "utf8");
  assert.match(setting, /REASONING_SETTING_LABEL = "Reasoning across books \(experimental\)"/);
  assert.match(setting, /^let on = true;$/m, "on by default since v5");
  assert.match(setting, /AsyncStorage\.setItem\(REASONING_SETTING_KEY/, "persisted");
  assert.match(setting, /on = raw !== "off"/, "only a saved 'off' turns it off");
  const intel = nav.SETTINGS_CATEGORIES.find((c) => c.id === "intelligence");
  const item = intel.items.find((i) => i.id === "reasoning");
  assert.equal(item.label, "Reasoning across books (experimental)");
  assert.deepEqual(item.go, { kind: "screen", screen: "helpers" });
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  const helpers = app.slice(app.indexOf("function HelpersPane"), app.indexOf("function AnswerBody"));
  assert.match(helpers, /useReasoningSetting\(\)/);
  assert.match(helpers, /<Switch accessibilityLabel=\{REASONING_SETTING_LABEL\} value=\{reasoningOn\} onValueChange=\{setReasoningOn\}/);
  const run = app.slice(app.indexOf("function runAsk"), app.indexOf("function runAsk") + 6000);
  assert.match(run, /reasoning: reasoningOn/);
  assert.match(run, /const probe = reasoningOn &&/);
});
