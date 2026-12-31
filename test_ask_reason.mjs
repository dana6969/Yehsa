// Ask reasoning and context: multi-book comparison, conversation context, and
// quotation vs interpretation. Symptoms from Dana's R15 request; root causes are
// tested here, not assumed.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { continueUtterance } from "./symbolic/chat_turn.js";
import { compareAnswer, compareQuestion, namedSources, topicOf } from "./symbolic/reasoning/compare_sources.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { libraryList } from "./symbolic/library/library.js";
import { scripturePassages } from "./symbolic/spiritual_answer.js";
import { quoteSpiritual, exactVerse } from "./symbolic/spiritual_quote.js";
import { ask } from "./symbolic/ask.js";
import { DOCS } from "./eval/dev_r8_flows.mjs";
import { buildQuestions } from "./eval/questions.mjs";
import { DEV_SET } from "./eval/dev_set.mjs";
import { PARAPHRASE_SET } from "./eval/paraphrase_set.mjs";
import { loadRegressionV1 } from "./eval/regression/v1/load.mjs";

const COMPARE_Q = "Compare the Tao Te Ching and the Gita on virtue";
const SAY_Q = "What do the Tao Te Ching and the Bhagavad Gita say about duty?";

test("a comparison question names each requested source and its topic", () => {
  const a = compareQuestion(COMPARE_Q);
  assert.ok(a, "compare the Tao Te Ching and the Gita should be a comparison");
  const ids = a.sources.map((s) => s.id).sort();
  assert.ok(ids.includes("book:tao") && ids.includes("book:gita"), ids.join(","));
  assert.match(a.topic, /virtue/);
  const b = compareQuestion(SAY_Q);
  assert.ok(b);
  assert.ok(b.sources.some((s) => s.id === "book:tao") && b.sources.some((s) => s.id === "book:gita"));
  assert.match(b.topic, /duty/);
  assert.equal(compareQuestion("What does the Gita say about duty?"), null, "one book is not a comparison");
  assert.equal(compareQuestion("deer and elk"), null);
  assert.equal(compareQuestion("Muslims and Romans"), null);
  assert.equal(compareQuestion("What is a watershed?"), null);
});

test("compare answers quote each source, or say which could not be retrieved, and keep interpretation apart", () => {
  const passages = scripturePassages();
  const got = compareAnswer(COMPARE_Q, { passages });
  assert.ok(got?.text);
  assert.equal(got.kind, "compare");
  assert.match(got.text, /Quotation \(/);
  assert.match(got.text, /Tao Te Ching/i);
  assert.match(got.text, /Gita/i);
  assert.match(got.text, /Yehsa's interpretation:/);
  // Two quotation blocks, each with a citation, before the interpretation.
  const qBlocks = got.text.split("\n\n").filter((b) => /^Quotation \(/.test(b));
  assert.equal(qBlocks.length, 2, got.text);
  for (const b of qBlocks) {
    assert.match(b, /"/, "each quotation is quoted verbatim");
    assert.match(b, /Quotation \(.+\)/, "each quotation carries a citation");
  }
  const interpAt = got.text.indexOf("Yehsa's interpretation:");
  const lastQuoteAt = got.text.lastIndexOf("Quotation (");
  assert.ok(interpAt > lastQuoteAt, "interpretation comes after the quotations");
  assert.doesNotMatch(got.text.slice(interpAt), /^Yehsa's interpretation:.*"/s, "interpretation is not a verbatim quotation block");
  // The quoted lines must come from the named books, not be swapped.
  const taoBlock = qBlocks.find((b) => /Tao Te Ching/i.test(b));
  const gitaBlock = qBlocks.find((b) => /Gita/i.test(b));
  assert.ok(taoBlock && gitaBlock, got.text);
});

test("a requested source that is not on the phone is stated, and the other is still quoted", () => {
  const passages = scripturePassages();
  const got = compareAnswer("Compare the Tao Te Ching and The Story of the Great War on virtue", { passages });
  assert.ok(got?.text);
  assert.match(got.text, /Quotation \(/);
  assert.match(got.text, /Tao Te Ching/i);
  assert.match(got.text, /Not retrieved:[\s\S]*Great War/i);
  assert.match(got.text, /Yehsa's interpretation:/);
  assert.equal((got.text.match(/Quotation \(/g) || []).length, 1);
});

test("conversation context does not let a previous book override a new one", () => {
  const prior = { utterance: "What does the Tao Te Ching say about virtue?" };
  const gita = continueUtterance("What about the Gita?", prior);
  assert.match(gita, /Gita/i);
  assert.match(gita, /virtue/i);
  assert.doesNotMatch(gita, /Tao Te Ching/i, gita);
  const duty = continueUtterance("What about the Gita on duty?", prior);
  assert.match(duty, /Gita/i);
  assert.match(duty, /duty/i);
  assert.doesNotMatch(duty, /virtue/i, duty);
  assert.doesNotMatch(duty, /Tao Te Ching/i, duty);
  // An explicit new comparison is used as written, not mixed with an unrelated prior question.
  const bite = { utterance: "How do I treat a mosquito bite?" };
  const fresh = continueUtterance("Compare the Gita and the Bible on love", bite);
  assert.equal(fresh, "Compare the Gita and the Bible on love");
  // A complete new question that does not look like a follow-up is unchanged.
  assert.equal(continueUtterance("What is a watershed?", prior), "What is a watershed?");
});

test("a short qualifier follow-up still keeps the previous question", () => {
  const next = continueUtterance("and for kids?", { utterance: "How do I treat a mosquito bite?" });
  assert.match(next, /mosquito bite/i);
  assert.match(next, /kids/i);
});

test("a new subject on the same book wins; the prior topic is dropped", () => {
  const prior = { utterance: "What does the Tao Te Ching say about virtue?" };
  const next = continueUtterance("What about compassion?", prior);
  assert.match(next, /Tao Te Ching/i);
  assert.match(next, /compassion/i);
  assert.doesNotMatch(next, /virtue/i, next);
});

test("an exact reference follow-up keeps the prior book so lookup can use it", () => {
  const prior = { utterance: "What does the Tao Te Ching say about virtue?" };
  const next = continueUtterance("what about chapter 59 paragraph 2?", prior);
  assert.match(next, /Tao Te Ching/i);
  assert.match(next, /chapter 59/i);
});

test("Ask routes a comparison to the compare path, not a single-book download", () => {
  const ctx = { entries: libraryList({ docs: DOCS }), docs: DOCS };
  const route = routeAsk(COMPARE_Q, ctx);
  assert.equal(route?.kind, "compare", JSON.stringify(route));
  assert.equal(route.compare.sources.length, 2);
  // Without the compare route, "what do A and B say about X" was a single about-request
  // whose target was the two titles joined, which then failed to match and tried to download.
  const say = routeAsk(SAY_Q, ctx);
  assert.equal(say?.kind, "compare", JSON.stringify(say));
  assert.equal(say.compare.sources.length, 2);
});

test("no eval, dev, paraphrase or frozen v1 question is routed as a comparison", () => {
  const ctx = { entries: libraryList({ docs: DOCS }), docs: DOCS };
  const all = [...buildQuestions().map((q) => q.prompt), ...DEV_SET.map((q) => q.prompt), ...PARAPHRASE_SET.map((q) => q.prompt), ...loadRegressionV1().questions.map((q) => q.prompt || q.question)].filter(Boolean);
  const hits = all.filter((q) => routeAsk(q, ctx)?.kind === "compare");
  assert.deepEqual(hits, []);
});

test("exact verse lookup is unchanged and still used for a single-book request", () => {
  const passages = scripturePassages();
  const hit = exactVerse("John 3:16", passages);
  assert.ok(hit);
  // Since the exact-citation work (#55) exactVerse returns the verified hit, whose place is `symbol`.
  assert.match(hit.ref || hit.symbol, /3:16/);
  assert.match(hit.text, /only begotten/i);
  const quoted = quoteSpiritual("John 3:16", passages);
  assert.match(quoted.text, /only begotten/i);
  // A one-book Ask still goes through the ordinary scripture path, not compare.
  assert.equal(compareQuestion("John 3:16"), null);
  assert.equal(routeAsk("John 3:16", { entries: libraryList(), docs: [] }), null);
});

test("the CLI Ask path returns a labeled comparison, and the reasoner stays off the hot path", () => {
  const result = ask(COMPARE_Q, { agents: false });
  assert.equal(result.kind, "compare");
  assert.match(result.text, /Quotation \(/);
  assert.match(result.text, /Yehsa's interpretation:/);
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  assert.match(app, /route\?\.kind === "compare"/);
  assert.match(app, /compareAnswer\(effective/);
  const hot = fs.readFileSync("symbolic/symbolic_dictionary.js", "utf8");
  assert.doesNotMatch(hot, /compare_sources|reasoning\//);
  for (const f of ["symbolic/reasoning/compare_sources.js", "symbolic/chat_turn.js", "symbolic/reasoning/ask_route.js"]) {
    assert.doesNotMatch(fs.readFileSync(f, "utf8"), /\bfetch\(|XMLHttpRequest|WebSocket|anthropic|openai/i, f);
  }
});

test("namedSources and topicOf stay stable for ordinary wording", () => {
  const named = namedSources("compare tao te ching and gita on humility");
  assert.deepEqual(named.map((s) => s.id).sort(), ["book:gita", "book:tao"]);
  assert.equal(topicOf("compare tao te ching and gita on humility", named), "humility");
});

test("R16 integration: an exact place stays with its own source in a comparison (exact refs are strict since #55)", () => {
  const passages = scripturePassages();
  const one = compareAnswer("Compare Tao Te Ching chapter 59 paragraph 2 and the Gita on moderation", { passages });
  const blocks = one.text.split("\n\n").filter((b) => /^Quotation \(/.test(b));
  assert.ok(blocks.length >= 1, one.text);
  assert.ok(blocks.some((b) => /Ch\. 59\.2\)/.test(b) && /early return/.test(b)), "Tao is quoted at 59:2 with its verified place");
  // v5: the Gita is not given the Tao's chapter 59; it is quoted only on the topic (no filler),
  // otherwise it gets a "couldn't find" line.
  assert.ok(blocks.some((b) => /Bhagavad Gita/.test(b) && /moderat/i.test(b)) || /I couldn't find a passage in Bhagavad Gita[^\n]* on moderation\./.test(one.text), one.text);
  assert.doesNotMatch(one.text, /Gita[^\n]*59/);
  assert.doesNotMatch(one.text, /undefined/);
  const both = compareAnswer("Compare the Gita chapter 2 stanza 3 with Tao Te Ching 59:2", { passages });
  assert.match(both.text, /Chapter II, stanza 3\)/);
  assert.match(both.text, /Ch\. 59\.2\)/);
});
