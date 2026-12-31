// Section checks for the native conversational layer. Unseen turns, not the frozen 411.
import assert from "node:assert/strict";
import test from "node:test";
import { importLessons, lessonSupported, sourceOnDevice } from "./symbolic/converse/educate.js";
import { RELATIONS, addEdge, emptyRelations } from "./symbolic/converse/relations.js";
import { buildRegistry } from "./symbolic/converse/capabilities.js";
import { emptyConverseState, prepareTurn } from "./symbolic/converse/turn.js";
import { reflect as reflectDirect } from "./symbolic/converse/reflect.js";

test("a book title does not verify a lesson until a passage supports the words", () => {
  const named = {
    concept: "duty",
    definition: "Bhagavad Gita",
    provenance: { title: "Bhagavad Gita" }
  };
  assert.equal(sourceOnDevice(named.provenance), true);
  assert.equal(lessonSupported(named, []), false);
  const copied = {
    concept: "duty",
    definition: "work done without clinging to its fruit remains a duty",
    provenance: { title: "Bhagavad Gita" }
  };
  const passages = [{ title: "Bhagavad Gita", text: "Work done without clinging to its fruit remains a duty of the soul." }];
  assert.equal(lessonSupported(copied, passages), true);
  const bare = importLessons(JSON.stringify(named), emptyConverseState());
  assert.equal(bare.state.memory.records.at(-1).category, "imported");
  const backed = importLessons(JSON.stringify(copied), emptyConverseState(), { passages });
  assert.equal(backed.state.memory.records.at(-1).category, "verified");
});

test("all eleven relations can be stored, and an inferred edge stays distinct", () => {
  assert.equal(RELATIONS.length, 11);
  const graph = emptyRelations();
  for (const rel of RELATIONS) {
    const added = addEdge(graph, { rel, from: "alpha", to: `${rel}-beta`, status: "verified", provenance: { source: "note", locator: "1" } });
    assert.equal(added.ok, true, rel);
    assert.equal(added.edge.status, "verified");
    assert.ok(added.edge.provenance);
  }
  const inferred = addEdge(graph, { rel: "CAUSES", from: "smoke", to: "heat", status: "inferred", inferredBy: { rule: "lesson", fromIds: [] }, provenance: { source: "lesson", locator: "" } });
  assert.equal(inferred.edge.status, "inferred");
  assert.equal(inferred.edge.inferredBy.rule, "lesson");
  assert.notEqual(inferred.edge.status, "verified");
});

test("the capability registry is runtime data and does not claim a mind", () => {
  const registry = buildRegistry({ resources: ["notes"], models: { loaded: [] }, sensors: { gps: false } });
  assert.ok(registry.functions.length > 0);
  assert.ok(registry.unavailable.includes("consciousness"));
  assert.ok(registry.unavailable.includes("emotions of its own"));
  const text = JSON.stringify(registry);
  assert.doesNotMatch(text, /I am conscious|I feel happy/i);
});

test("reflection only reports checks that ran", () => {
  const checked = reflectDirect({ text: "Boil the water.", intent: "explicit_question", claims: [] }, { concepts: ["boil"] }, { passes: 2 });
  assert.ok(checked.meta.passes >= 1);
  assert.ok(checked.meta.elapsedMs >= 0);
  assert.ok(Array.isArray(checked.meta.stages));
  for (const stage of checked.meta.stages) assert.equal(typeof stage.pass, "number");
});

test("an unseen multi-turn correction and a pronoun with no subject", () => {
  let state = prepareTurn("The spare coil is in the cabin.", emptyConverseState()).state;
  state = prepareTurn("No, the spare coil is in the truck.", state).state;
  const kept = state.memory.records.filter((item) => !item.deleted).at(-1)?.text || "";
  assert.match(kept, /truck/i);
  const hanging = prepareTurn("How long will it last?", emptyConverseState());
  assert.match(hanging.text, /what does that refer to/i);
});

test("imported lessons keep provenance.title or top-level source, and relations or relationships", () => {
  const titled = importLessons(JSON.stringify({
    concept: "tinder",
    definition: "dry inner bark catches a spark",
    provenance: { title: "Camp notes" },
    relationships: [{ rel: "CAUSES", from: "spark", to: "flame", evidence: "a spark lights tinder" }]
  }), emptyConverseState());
  assert.equal(titled.state.memory.records.at(-1).provenance.source, "Camp notes");
  assert.equal(titled.state.relations.edges.some((edge) => edge.rel === "CAUSES"), true);

  const sourced = importLessons(JSON.stringify({
    concept: "tinder",
    definition: "dry inner bark catches a spark",
    source: "Field handbook",
    relations: [{ rel: "REQUIRES", from: "tinder", to: "spark" }]
  }), emptyConverseState());
  assert.equal(sourced.state.memory.records.at(-1).provenance.source, "Field handbook");
  assert.notEqual(sourced.state.memory.records.at(-1).provenance.source, "user");
  assert.equal(sourced.state.relations.edges.some((edge) => edge.rel === "REQUIRES"), true);
});

test("recall phrasing stays mid-sentence and pipeline stages are recorded", () => {
  let state = prepareTurn("The spare coil is at south dock.", emptyConverseState()).state;
  const recalled = prepareTurn("Where is the spare coil?", state);
  assert.match(recalled.text, /You told me the spare coil is at the south dock/i);
  assert.doesNotMatch(recalled.text, /You told me The /);
  const names = (recalled.meta?.stages || []).map((item) => item.name);
  for (const stage of ["interpret", "resolve", "concepts", "memory", "contradictions", "evidence", "compose", "reflect"]) {
    assert.ok(names.includes(stage), stage);
  }
});

test("JSONL import builds a concept, not a stored question and answer", () => {
  const line = JSON.stringify({
    concept: "tinder",
    definition: "dry inner bark catches a spark",
    conversationalExamples: [{ user: "How do I start a fire?" }]
  });
  const result = importLessons(line, emptyConverseState());
  const texts = result.state.memory.records.map((item) => item.text).join(" ");
  assert.match(texts, /dry inner bark/);
  assert.match(texts, /Example only/);
  assert.equal(result.state.memory.records.some((item) => item.category === "example" && /How do I start a fire/.test(item.text)), true);
});

test("a similar but contradictory lesson remains imported", () => {
  const lesson = { concept: "duty", definition: "work done without clinging to its fruit remains a duty", provenance: { title: "Bhagavad Gita" } };
  assert.equal(lessonSupported(lesson, [{ title: "Bhagavad Gita", text: "Work done without clinging to its fruit does not remain a duty." }]), false);
  assert.equal(lessonSupported(lesson, [{ title: "Bhagavad Gita", text: "It is false that work done without clinging to its fruit remains a duty." }]), false);
});
