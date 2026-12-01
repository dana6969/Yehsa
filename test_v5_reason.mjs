// v5 reasoning: on by default, one-source questions read by reasoning (first aid stays core), the
// subject as written in "couldn't find" lines, a relevance floor (no filler quotes), the side-by-side
// fallback without a shared-word reading, documents that share a name, described books, Mead's notes.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { probePlan, singleSourceReads, subjectText } from "./symbolic/reason/plan.js";
import { namesSubject, isPrimary } from "./symbolic/reason/evidence.js";
import { withSectionRefs } from "./symbolic/reason/names.js";
import { onTopic } from "./symbolic/reasoning/compare_sources.js";
import { planBookRequest } from "./symbolic/library/book_request.js";
import { libraryList } from "./symbolic/library/library.js";
import { makeEngine } from "./eval/reasoning/box_engine.mjs";

const docs = [
  { id: "wells-history", title: "A Short History of the World (Wells)" },
  { id: "wells-islam", title: "Wells on the Rise of Islam" },
  { id: "canning", title: "Home Canning Manual" }
];
const entries = libraryList({ docs });
let engine;
const ask = async (q) => {
  engine = engine || (await makeEngine({}));
  return engine.answer(q);
};
const text = (r) => String(r?.result?.text || r?.result?.answer || "");

test("the reasoning switch is on by default", () => {
  const src = fs.readFileSync("src/phone/reasoning_setting.js", "utf8");
  assert.match(src, /let on = true/);
  assert.match(src, /raw !== "off"/);
});

test("one-source subject questions are read by reasoning; the first-aid manual stays core", () => {
  const tao = probePlan("What does the Tao Te Ching say about water?", { entries });
  assert.ok(singleSourceReads(tao));
  const fa = probePlan("What does the first aid manual say about tourniquets?", { entries });
  assert.ok(fa && !singleSourceReads(fa));
  const doc = probePlan("In the canning manual, what does it say about altitude?", { entries });
  assert.equal(doc?.sources?.[0]?.id, "doc:canning");
});

test("a name two saved documents share is not matched to one of them by score", () => {
  const amb = planBookRequest("What does the Wells book say about Rome?", { entries });
  assert.equal(amb?.ambiguous?.length, 2);
  const one = planBookRequest("What does my Wells document say about Islam?", { entries });
  assert.equal(one?.entry?.id, "doc:wells-islam");
  assert.equal(probePlan("What does the Wells book say about Rome?", { entries }), null);
});

test("subject as written, without the question frame", () => {
  assert.equal(subjectText("What does the Tao Te Ching say about the valley spirit?", [], ["Tao Te Ching"]).toLowerCase(), "the valley spirit");
});

test("relevance: the word, its family or an old-translation word; a synonym only with meaning", () => {
  assert.ok(namesSubject("Take therefore no thought for the morrow", ["worry"]));
  assert.ok(namesSubject("The wounds were bound", ["wound"]));
  assert.ok(!namesSubject("There is no calamity greater than lightly engaging in war.", ["storm"], 0.50));
  assert.ok(!namesSubject("but violence covereth the mouth of the wicked.", ["storm"], 0.505));
  assert.ok(onTopic("A merry heart doeth good like a medicine", "medicine"));
  assert.ok(!onTopic("Him I call indeed a Brahmana who fosters no desires", "medicine"));
});

test("Mead's notes and essays are not quoted as the Hermetica", () => {
  const src = { id: "book:hermetica" };
  assert.equal(isPrimary(src, { ref: "THRICE-GREATEST HERMES, part 7" }, "1 That is, of the mind manifested in man as distinguished from the general Mind."), false);
  assert.equal(isPrimary(src, { ref: "THRICE-GREATEST HERMES, part 6" }, "The idea of the Logos was the central concept of Hellenistic theology."), false);
  assert.equal(isPrimary(src, { ref: "THE SECRET SERMON ON THE MOUNTAIN 221, part 4" }, "Keep it not, father, back from me. I am a true-born son; explain to me the manner of Rebirth."), true);
});

test("a described book is read as that book; an unresolved description blocks the completeness line", async () => {
  assert.match(withSectionRefs("What does the old Chinese classic of the Way say about water?").text, /\(Tao Te Ching\)/);
  assert.deepEqual(withSectionRefs("What does the old Egyptian text say about the soul?").described, ["the old Egyptian text"]);
  const r = await ask("What does the old Egyptian text say about the soul, and what does the Gita say about the soul?");
  assert.doesNotMatch(text(r), /Every source you named was quoted/);
  assert.match(text(r), /couldn't tell which book or saved document you meant by "the old Egyptian text"/);
});

test("side-by-side fallback: no shared-word reading, no off-topic quote", async () => {
  const r = await ask("Compare the Bible and the Dhammapada on medicine.");
  const t = text(r);
  assert.doesNotMatch(t, /both speak of/);
  assert.match(t, /I couldn't find a passage in Dhammapada on medicine\./);
  assert.match(t, /merry heart doeth good like a medicine/);
});

test("reasoning: no filler quotes; the couldn't-find line names the subject as written", async () => {
  const t = text(await ask("Compare the Tao Te Ching and Proverbs on storms."));
  assert.doesNotMatch(t, /calamity|violence covereth/);
  assert.match(t, /I couldn't find a passage in Tao Te Ching on storms\./);
});
