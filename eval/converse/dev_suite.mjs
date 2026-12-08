// Development multi-turn conversations for the conversational layer.
// Not the frozen 411, not the paraphrase set, and not Dana's secret holdout.
// Checks are structural: categories, labels, and whether a referent was resolved.

import { ask } from "../../symbolic/ask.js";
import { ASK_FUNCTIONS } from "../../symbolic/ask_tools.js";
import { compareQuestion } from "../../symbolic/reasoning/compare_sources.js";
import {
  emptyConverseState,
  hydrateConverse,
  loadLessons,
  prepareTurn,
  rememberAnswer,
  searchHistory,
  serializeConverse
} from "../../symbolic/converse/turn.js";
import { retrieveMemory } from "../../symbolic/converse/learn.js";
import { fileMemory } from "../../symbolic/converse/file_memory.js";
import { addEdge, direct, emptyRelations, walk } from "../../symbolic/converse/relations.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FROST = {
  concept: "frost",
  definition: "Frost is ice that forms on a surface when water vapor freezes.",
  principles: ["Frost requires a surface at or below freezing."],
  relationships: [
    { rel: "REQUIRES", from: "frost", to: "a freezing surface", evidence: "Frost forms when the surface is at or below freezing." },
    { rel: "REQUIRES", from: "a freezing surface", to: "cold air", evidence: "A freezing surface requires cold air." },
    { rel: "IS_A", from: "robin", to: "bird", evidence: "A robin is a bird." },
    { rel: "IS_A", from: "bird", to: "animal", evidence: "A bird is an animal." },
    { rel: "CAUSES", from: "rain", to: "wet ground", evidence: "Rain wets the ground." },
    { rel: "CAUSES", from: "wet ground", to: "mud", evidence: "Wet ground becomes mud." },
    { rel: "SUPPORTS", from: "damp air", to: "frost", evidence: "Damp air is present when frost is recorded." }
  ],
  supportingEvidence: [{ text: "Ice crystals on a surface below freezing are frost.", source: "Fixture lesson" }],
  counterexamples: ["Dew on a warm morning is not frost."],
  misconceptions: ["Frost falling from the sky as snow."],
  exercises: [{ prompt: "The tent is below freezing and damp air meets it. What follows?", expected: ["frost can form"], alternatives: ["the tent may only be wet"] }],
  conversationalExamples: [{ user: "What is 2 plus 2?", notes: "This example must never be retrieved as an answer." }],
  provenance: { title: "Fixture lesson", author: "dev suite", locator: "fixture:frost" }
};

function turn(state, text, snapshot) {
  return prepareTurn(text, state, { snapshot });
}

export function runDevConversations() {
  const cases = [];
  const push = (category, id, pass, why) => cases.push({ category, id, pass: Boolean(pass), why: pass ? "" : why });

  let state = emptyConverseState();
  state = turn(state, "I set the red gate and the blue gate.").state;
  let next = turn(state, "Does it open?");
  push("ambiguous references", "two-gates-it", next.action === "reply" && /red gate/.test(next.text) && /blue gate/.test(next.text), next.text);
  next = turn(state, "Open the other one.");
  push("ambiguous references", "the-other-one", next.action === "rewrite" && /red gate/i.test(next.text), next.text);

  state = turn(emptyConverseState(), "Let's talk about knots.").state;
  state = turn(state, "Let's talk about the weather.").state;
  next = turn(state, "Back to knots.");
  push("context changes", "back-to-knots", /knots/i.test(next.text), next.text);

  state = turn(emptyConverseState(), "The cabin is east of the creek.").state;
  const stored = state.memory.records.find((item) => /east/.test(item.text));
  push("corrections", "stored-as-user", stored && stored.category === "user", stored?.category);
  next = turn(state, "No, I meant west of the creek.");
  const corrected = next.state.memory.records.find((item) => /west/.test(item.text));
  push("corrections", "correction-not-verified", corrected && corrected.category !== "verified" && corrected.revisions.some((rev) => /east/.test(rev.text)), JSON.stringify(corrected));

  next = turn(emptyConverseState(), "Assume every metal conducts, and this metal does not conduct.");
  push("contradictory premises", "clash", /clash|can't treat both/i.test(next.text) && !/therefore it conducts/i.test(next.text), next.text);

  next = turn(emptyConverseState(), "If every ranger is a tracker, and Sam is a ranger, is Sam a tracker?");
  push("novel logic", "syllogism-yes", /Sam is a tracker/i.test(next.text) && /premise/i.test(next.text), next.text);
  next = turn(emptyConverseState(), "If all rangers are trackers, and Sam is a ranger, is Sam a cook?");
  push("novel logic", "syllogism-no", /do not support that Sam is a cook/i.test(next.text), next.text);
  next = turn(emptyConverseState(), "If every metal is a conductor, and copper is a metal, is copper a conductor?");
  push("novel logic", "syllogism-copper", /copper is a conductor/i.test(next.text), next.text);

  const loaded = loadLessons(JSON.stringify(FROST), emptyConverseState());
  state = loaded.state;
  next = turn(state, "What does frost require?");
  push("educational relations", "frost-requires", /requires/i.test(next.text) && /freezing surface/i.test(next.text) && /Fixture lesson/i.test(next.text), next.text);
  const verifiedCause = state.relations.edges.find((edge) => edge.from === "rain" && edge.to === "mud" && edge.rel === "CAUSES" && edge.status === "verified");
  next = turn(state, "Does rain cause mud?");
  push("educational relations", "cause-chain-not-verified", !verifiedCause && /chain/i.test(next.text) && /not stored as its own cause/i.test(next.text), next.text);
  next = turn(state, "Does damp air cause frost?");
  push("educational relations", "support-is-not-cause", /not a cause|not shown to cause/i.test(next.text), next.text);
  next = turn(state, "Is a robin an animal?");
  const directAnimal = direct(state.relations, "robin", "IS_A").find((edge) => edge.to === "animal" && edge.status === "verified");
  push("educational relations", "isa-inferred", /animal/i.test(next.text) && /inferred/i.test(next.text) && !directAnimal, next.text);
  const looked = retrieveMemory(state, "What is 2 plus 2?");
  push("educational relations", "example-not-answer", looked.length === 0, JSON.stringify(looked.map((item) => item.category)));
  const exercise = retrieveMemory(state, "The tent is below freezing and damp air meets it. What follows?");
  push("educational relations", "exercise-not-lookup", exercise.every((item) => item.category !== "exercise") && !exercise.some((item) => /frost can form/.test(item.text)), JSON.stringify(exercise));

  state = turn(emptyConverseState(), "What does the Tao Te Ching say about virtue?").state;
  rememberAnswer(state, "A passage about virtue was quoted from the Tao Te Ching.");
  next = turn(state, "How does that compare with the Dhammapada?");
  const compared = next.action === "rewrite" ? compareQuestion(next.text) : null;
  push("comparative spiritual reasoning", "rewrite-compare", next.action === "rewrite" && /virtue/i.test(next.text) && /dhammapada/i.test(next.text) && compared && compared.sources.length >= 2, next.text);
  if (next.action === "rewrite") {
    const answer = ask(next.text, { agents: false });
    const body = String(answer.text || "");
    push("comparative spiritual reasoning", "core-compare", body.length > 40 && /tao|dhammapada/i.test(body), body.slice(0, 180));
  } else {
    push("comparative spiritual reasoning", "core-compare", false, "no rewrite");
  }

  next = turn(emptyConverseState(), "I'm scared of getting lost.");
  push("emotional conversations", "fear-without-claiming", next.action === "pass" && /frightening/i.test(next.aside || "") && /do not have a feeling/i.test(next.aside || "") && /lost/i.test(next.aside || "") && !/\bundefined\b/.test(next.aside || ""), next.aside || next.text);

  next = turn(emptyConverseState(), "What is the population of Tokyo this year?");
  push("unknown information", "pass-to-core", next.action === "pass", next.action);
  const unknown = ask("What is the population of Tokyo this year?", { agents: false });
  push("unknown information", "core-abstains", unknown.answered === false && !/\b\d{5,}\b/.test(String(unknown.text || "")), String(unknown.text));

  const registry = { models: { loaded: [], bundled: ["bge-small-en-v1.5-int8"], enabledProvider: null }, connectivity: { lookUpEnabled: false }, sensors: { location: "off" }, permissions: {}, tasks: [], errors: [] };
  next = turn(emptyConverseState(), "Are you conscious?", registry);
  push("self-knowledge", "no-consciousness", /no record of consciousness/i.test(next.text) && !/\bI am conscious\b/i.test(next.text), next.text);
  next = turn(emptyConverseState(), "What functions can you run?", registry);
  push("self-knowledge", "function-list", ASK_FUNCTIONS.every((item) => next.text.includes(item.id)), next.text);
  next = turn(emptyConverseState(), "Did you send that message?", registry);
  push("self-knowledge", "no-invented-send", /no record of a completed send/i.test(next.text), next.text);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yehsa-conv-"));
  const disk = fileMemory(dir);
  state = turn(emptyConverseState(), "Remember that the cabin is west of the creek.").state;
  disk.save(JSON.parse(serializeConverse(state)));
  const restored = hydrateConverse(disk.load());
  const again = restored.memory.records.find((item) => /west of the creek/.test(item.text));
  push("learning across restarts", "user-fact-survives", again && again.category === "user", again?.category);
  next = turn(restored, "What have you learned?");
  push("learning across restarts", "inspect", /west of the creek/i.test(next.text) && /user/i.test(next.text), next.text);

  const sources = fs.readdirSync("symbolic/converse").map((name) => fs.readFileSync(path.join("symbolic/converse", name), "utf8")).join("\n");
  push("offline operation", "no-network-in-layer", !/\bfetch\s*\(|XMLHttpRequest|onnxruntime|embed_node/.test(sources), "network or model import");
  const dict = fs.readFileSync("symbolic/symbolic_dictionary.js", "utf8");
  const askSrc = fs.readFileSync("symbolic/ask.js", "utf8");
  push("offline operation", "off-hot-path", !/symbolic\/converse/.test(dict) && !/converse\//.test(askSrc), "imported by ask or dictionary");

  next = turn(emptyConverseState(), "Open the library.");
  push("natural-language function routing", "open-library-passes", next.action === "pass" && next.intent.kind === "execute", next.intent.kind);
  next = turn(emptyConverseState(), "break a leg");
  push("natural-language function routing", "idiom-not-injury", /good luck/i.test(next.text) && !/splint|fracture|tourniquet/i.test(next.text), next.text);

  state = emptyConverseState();
  for (const line of ["Damp air and frost at dawn.", "Damp air and frost on the tent.", "Damp air and frost on the stove."]) {
    state = loadLessons("{}", state).state;
    state.memory.records.push({ id: `h-${line.length}-${state.memory.records.length}`, category: "user", text: line, concepts: ["damp", "air", "frost"], deleted: false, revisions: [], provenance: { source: "user", locator: "note" }, confidence: 0.4 });
    state.memory.index.damp = (state.memory.index.damp || []).concat(state.memory.records.at(-1).id);
    state.memory.index.frost = (state.memory.index.frost || []).concat(state.memory.records.at(-1).id);
  }
  next = turn(state, "Have you noticed a pattern with damp and frost?");
  push("novel logic", "induction-hypothesis", /hypothesis/i.test(next.text) && /3 stored notes/i.test(next.text), next.text);

  const historyState = turn(emptyConverseState(), "The cabin is east of the creek.").state;
  const hits = searchHistory(historyState, "what did I say about the cabin", 4);
  push("ambiguous references", "archive-not-whole-history", hits.length > 0 && hits.length <= 4 && hits.some((item) => /cabin/.test(item.text)), String(hits.length));

  const stopped = prepareTurn("What does frost require?", loaded.state, { limits: { timeMs: 0 } });
  push("offline operation", "time-limit", /time limit/i.test(stopped.text), stopped.text);

  const cycle = emptyRelations();
  addEdge(cycle, { rel: "IS_A", from: "loop-a", to: "loop-b", status: "verified", provenance: { source: "fixture", locator: "c" }, evidence: [{ source: "fixture" }] });
  addEdge(cycle, { rel: "IS_A", from: "loop-b", to: "loop-a", status: "verified", provenance: { source: "fixture", locator: "c" }, evidence: [{ source: "fixture" }] });
  const walked = walk(cycle, "loop-a", "IS_A", { hops: 4, timeMs: 50, maxEdges: 20 });
  push("novel logic", "cycle-stops", walked.cycles.length > 0, JSON.stringify(walked.cycles));

  const lines = [
    JSON.stringify({ concept: "pebble", definition: "A pebble is a small stone.", provenance: { title: "Stone note", locator: "s1" }, relationships: [] }),
    JSON.stringify({ concept: "cobble", definition: "A cobble is a larger stone.", provenance: { title: "Stone note", locator: "s2" }, relationships: [] })
  ].join("\n");
  const first = loadLessons(lines, emptyConverseState(), { maxItems: 1 });
  const second = loadLessons(lines, first.state, { start: first.next, maxItems: 1 });
  push("educational relations", "jsonl-resume", first.done === false && first.applied === 1 && second.done === true && second.state.memory.records.some((item) => /pebble/.test(item.text)) && second.state.memory.records.some((item) => /cobble/.test(item.text)), `${first.applied}/${second.applied}`);

  return cases;
}
