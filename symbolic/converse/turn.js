import { shortProblem } from "./reason.js";
import { companionTurn } from "./companion.js";
import { copyConversation } from "./copy.js";
// One conversational turn. Plain questions return action "pass" so the existing
// Ask path is unchanged. References, corrections, relations, and self-knowledge
// are answered here. getMappedAction does not import this file.

import { compose } from "./compose.js";
import { buildRegistry, answerSelf } from "./capabilities.js";
import { compareRewrite, emptyArchive, emptySession, noteReply, noteUser, resolveReference, retrieveArchive, unresolvedPronoun } from "./context.js";
import { importLessons } from "./educate.js";
import { hasQuestion, interpret, materiallyAmbiguous } from "./intent.js";
import { correctionBody, reviseFact } from "./facts.js";
import { correctRecord, deleteRecord, emptyMemory, indexAdd, inductiveHints, learnCycle, retrieveMemory, rollbackRecord } from "./learn.js";
import { limitsOf } from "./limits.js";
import { direct, emptyRelations, findNode, labelOf, walk } from "./relations.js";
import { inferPremises } from "./premises.js";
import { modusPonens, premiseClash, questionAfterLead, syllogismClaim } from "./reason.js";
import { reflect } from "./reflect.js";
import { spokenFeeling } from "../emotion_read.js";
import { clip, contentTokens, stem, titleCase } from "./text.js";

const VERB = {
  IS_A: ["is", "are"],
  PART_OF: ["is part of", "are part of"],
  CAUSES: ["causes", "cause"],
  REQUIRES: ["requires", "require"],
  CONTRADICTS: ["contradicts", "contradict"],
  SUPPORTS: ["supports", "support"],
  PRECEDES: ["precedes", "precede"],
  IMPLIES: ["implies", "imply"],
  RESEMBLES: ["resembles", "resemble"],
  DIFFERS_FROM: ["differs from", "differ from"],
  DEPENDS_ON: ["depends on", "depend on"]
};

export function emptyConverseState() {
  return {
    seq: 0,
    session: emptySession(),
    memory: emptyMemory(),
    relations: emptyRelations(),
    archive: emptyArchive()
  };
}

export function serializeConverse(state) {
  const current = state || emptyConverseState();
  if (!current.session?.support) return JSON.stringify(current);
  const { support, ...session } = current.session;
  return JSON.stringify({ ...current, session });
}

export function hydrateConverse(raw) {
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!data || typeof data !== "object" || !data.memory || !data.relations) return emptyConverseState();
    data.session = data.session || emptySession();
    data.archive = data.archive || emptyArchive();
    data.seq = data.seq || 0;
    return data;
  } catch {
    return emptyConverseState();
  }
}

export function prepareTurn(text, state, opts = {}) {
  const current = copyConversation(state || emptyConverseState());
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const limits = limitsOf(opts.limits);
  if (!raw) return { action: "pass", text: raw, state: current, intent: { kind: "empty" }, meta: { stages: [], passes: 0 } };
  if (limits.timeMs <= 0) {
    return deliver(current, raw, { kind: "limit" }, { claims: [], missing: "I stopped because the time limit was reached.", stopped: "time" }, "reply", limits);
  }
  const intent = interpret(raw);
  const companion = companionTurn(raw, current.session, opts.snapshot);
  if (companion) {
    const meta = stage("companion");
    if (!companion.transient) {
      noteUser(current, raw, intent, limits);
      noteReply(current, companion.text, meta, limits);
    }
    return { action: "reply", ...companion, state: current, intent, meta };
  }
  const solution = shortProblem(raw);
  if (solution) {
    const meta = stage("reason");
    noteUser(current, raw, intent, limits);
    noteReply(current, solution, meta, limits);
    return { action: "reply", text: solution, state: current, intent, meta };
  }
  // Read only current personal facts. Archived answers can predate a correction or deletion.
  const color = /^what colou?r is (my [a-z][a-z -]{0,60})[?.!]*$/i.exec(raw);
  if (color) {
    const subject = color[1].toLowerCase().trim();
    const matches = (current.memory?.records || []).filter(r => !r.deleted && r.category === "user" &&
      r.fact?.verb === "is" && String(r.fact.subject).toLowerCase().replace(/^remember (?:that )?/, "") === subject);
    const values = new Set(matches.map(r => String(r.fact.value).toLowerCase()));
    const [value] = values;
    const known = values.size === 1 && /^(?:(?:dark|light) )?(?:blue|orange|red|green|purple|yellow|pink|black|white|gr[ae]y|brown|teal|violet|gold|silver)$/.test(value);
    const item = subject.slice(3);
    return { action: "reply", transient: true, state: current, intent, meta: stage("recall"),
      text: known ? "You told me your " + item + " is " + value + "." : "I'm unsure what color your " + item + " is." };
  }
  if (inferPremises(raw) || premiseClash(raw) || modusPonens(raw) || questionAfterLead(raw) || recallUser(current, raw) || isPlacedFact(raw) || correctionBody(raw) || unresolvedPronoun(raw, current.session)) {
    return runTurn(raw, current, { ...opts, limits, intent, alreadyCloned: true });
  }
  const compared = compareRewrite(raw, current.session);
  if (compared && compared !== raw) {
    noteUser(current, raw, intent, limits);
    return { action: "rewrite", text: compared, state: current, intent, meta: stage("resolve") };
  }
  const aboutMemory = /\bwhat did (?:i|we) (?:say|discuss)\b/i.test(raw) || /\bhave you noticed\b|\ba pattern\b|\btend to\b/i.test(raw);
  const known = mentionsStored(current, raw);
  const plain = intent.kind === "explicit_question" || intent.kind === "statement" || intent.kind === "implied_question" || intent.kind === "capability" || intent.kind === "execute";
  if (plain && !aboutMemory && !known && !intent.anaphor && !intent.relational && !intent.hypothetical && !intent.self && !intent.owner && intent.kind !== "trace") {
    noteUser(current, raw, intent, limits);
    return { action: "pass", text: raw, state: current, intent, meta: stage("interpret") };
  }
  return runTurn(raw, current, { ...opts, limits, intent, alreadyCloned: true });
}

export function runTurn(text, state, opts = {}) {
  const current = opts.alreadyCloned ? state : copyConversation(state || emptyConverseState());
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const limits = opts.limits || limitsOf(opts.limits);
  const started = Date.now();
  const intent = opts.intent || interpret(raw);
  const clock = startClock();
  clock.mark("interpret");
  const inferred = inferPremises(raw);
  if (inferred && !/\b(how do i|what should i|what do i|which way)\b/i.test(raw)) {
    noteUser(current, raw, intent, limits);
    clock.mark("infer");
    const meta = { stages: clock.stages, passes: 1, elapsedMs: clock.stages.reduce((sum, item) => sum + item.ms, 0) };
    noteReply(current, inferred.text, meta, limits);
    return { action: "reply", text: inferred.text, state: current, intent, meta };
  }
  if (questionAfterLead(raw)) {
    noteUser(current, raw, intent, limits);
    clock.mark("resolve");
    return { action: "pass", text: raw, state: current, intent, meta: { stages: clock.stages, passes: 0, elapsedMs: clock.stages.reduce((sum, item) => sum + item.ms, 0) } };
  }
  if ((modusPonens(raw) || premiseClash(raw)) && !/\b(how do i|what should i|what do i|which way)\b/i.test(raw)) return replyHypothetical(current, raw, intent, limits, clock);
  if (isPlacedFact(raw)) return replyAck(current, raw, intent, limits, clock);
  if (correctionBody(raw)) return replyCorrection(current, raw, intent, limits, clock);
  if (unresolvedPronoun(raw, current.session)) {
    noteUser(current, raw, intent, limits);
    return deliver(current, raw, intent, { claims: [], clarify: "What does that refer to?" }, "reply", limits, clock);
  }
  if (materiallyAmbiguous(intent)) {
    noteUser(current, raw, intent, limits);
    return deliver(current, raw, intent, { claims: [], clarify: "That can be read more than one way, and the two readings would not get the same answer. Do you want a correction, or a question?" }, "reply", limits, started);
  }
  if (intent.kind === "trace") return replyTrace(current, raw, intent, limits, started);
  if (intent.kind === "owner") return replyOwner(current, raw, intent, limits, started);
  if (intent.kind === "self") return replySelf(current, raw, intent, opts, limits, started);
  if (intent.kind === "correction") return replyCorrection(current, raw, intent, limits, started);
  if (intent.kind === "figurative" && intent.figurative) return replyFigurative(current, raw, intent, limits, started);
  if (intent.kind === "emotional" && intent.emotional) {
    noteUser(current, raw, intent, limits);
    clock.mark("emotion");
    // Keep the practical concern when acknowledging fear, without quoting the user.
    const worriedAboutGettingLost = intent.emotional.emotion === "fear"
      && /\b(?:getting|becoming|being|get|am) lost\b/i.test(raw);
    const aside = worriedAboutGettingLost
      ? "That sounds frightening. I do not have a feeling of my own. Worried you might be lost? Stop somewhere safe and take a moment to get oriented."
      : feelingAside(intent.emotional, raw);
    if (feelingOnly(raw)) {
      noteReply(current, aside, { stages: clock.stages, passes: 0 }, limits);
      return { action: "reply", text: aside, state: current, intent, meta: { stages: clock.stages, passes: 0 } };
    }
    return { action: "pass", text: raw, aside, state: current, intent, meta: { stages: clock.stages, passes: 0 } };
  }
  if (intent.kind === "direction") return replyDirection(current, raw, intent, limits, started);
  if (intent.kind === "clarification") return replyClarify(current, raw, intent, limits, started);
  if (intent.kind === "challenge") return replyChallenge(current, raw, intent, limits, started);
  if (intent.kind === "hypothetical") return replyHypothetical(current, raw, intent, limits, started);
  if (intent.anaphor || intent.kind === "reference") {
    const resolved = resolveReference(raw, current.session);
    const compared = compareRewrite(raw, current.session);
    if (compared) {
      noteUser(current, raw, intent, limits);
      return { action: "rewrite", text: compared, state: current, intent, meta: stage("resolve", started) };
    }
    if (resolved.clarify) {
      current.session.unresolved.push({ text: resolved.clarify, at: new Date().toISOString() });
      noteUser(current, raw, intent, limits);
      return deliver(current, raw, intent, { claims: [], clarify: resolved.clarify }, "reply", limits, started);
    }
    if (resolved.why) {
      noteUser(current, raw, intent, limits);
      clock.mark("resolve");
      const answer = current.session.lastAnswer;
      if (!answer || answer.answered === false || !String(answer.text || "").trim()) {
        return deliver(current, raw, intent, { claims: [], missing: "There was no answer to that, so there is nothing to explain." }, "reply", limits, clock);
      }
      return deliver(current, raw, intent, { claims: [], missing: explainWhy(answer) }, "reply", limits, clock);
    }
    if (resolved.text && resolved.text !== raw) {
      noteUser(current, raw, intent, limits);
      return { action: "rewrite", text: resolved.text, state: current, intent, meta: stage("resolve", started) };
    }
  }
  if (intent.relational || intent.kind === "explicit_question") {
    const fromRelations = relationMeaning(raw, current, limits);
    if (fromRelations) {
      noteUser(current, raw, intent, limits);
      return deliver(current, raw, intent, fromRelations, "reply", limits, started);
    }
  }
  if (intent.kind === "acknowledgment" && isPersonalFact(raw)) return replyAck(current, raw, intent, limits, started);
  const told = recallUser(current, raw);
  if (told) {
    noteUser(current, raw, intent, limits);
    const day = String(told.updatedAt || told.createdAt || "").slice(0, 10);
    const body = recallPhrase(told.text);
    return deliver(current, raw, intent, { claims: [], missing: `You told me ${body}${day ? ` on ${day}` : ""}.` }, "reply", limits, clock, true);
  }
  if (/\bwhat did (?:i|we) (?:say|discuss)\b/i.test(raw)) {
    noteUser(current, raw, intent, limits);
    const hits = retrieveArchive(current, raw, limits.retrieveK).filter((item) => item.role === "user" && item.generated !== true);
    if (!hits.length) return deliver(current, raw, intent, { claims: [], missing: "I don't have anything you said about that." }, "reply", limits, clock, true);
    return deliver(current, raw, intent, {
      claims: [],
      missing: hits.map((item) => `You said ${clip(item.text, 160)}${item.at ? ` on ${String(item.at).slice(0, 10)}` : ""}.`).join(" ")
    }, "reply", limits, clock, true);
  }
  const hinted = /\btend to\b|\bhave you noticed\b|\ba pattern\b/i.test(raw) ? inductiveHints(current, limits.inductiveMin) : [];
  if (hinted.length) {
    noteUser(current, raw, intent, limits);
    const pair = hinted[0];
    return deliver(current, raw, intent, {
      claims: [{
        subject: titleCase(pair.pair[0]),
        verb: "has been mentioned with",
        complement: `${pair.pair[1]} in ${pair.count} stored notes`,
        status: "hypothesis",
        evidence: []
      }]
    }, "reply", limits, started);
  }
  const remembered = retrieveMemory(current, raw, limits.retrieveK).filter((item) => item.category === "verified" && (item.concepts || []).some((word) => contentTokens(raw).includes(word)));
  if (remembered.length && /\bwhat is\b/i.test(raw)) {
    noteUser(current, raw, intent, limits);
    return deliver(current, raw, intent, memoryToMeaning(remembered), "reply", limits, started, true);
  }
  noteUser(current, raw, intent, limits);
  const memoryHits = retrieveMemory(current, raw, limits.retrieveK).filter((item) => item.category !== "verified" || item.provenance);
  if (intent.kind === "explicit_question" && memoryHits.length && /\bwhat did i say\b/i.test(raw)) {
    return deliver(current, raw, intent, memoryToMeaning(memoryHits), "reply", limits, started);
  }
  return { action: "pass", text: raw, state: current, intent, meta: stage("interpret", started) };
}

function replyTrace(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const meta = state.session.lastMeta;
  const text = meta?.stages?.length
    ? `Recorded steps: ${meta.stages.map((item) => `${item.name} ${item.ms} ms`).join(", ")}. Passes: ${meta.passes}.`
    : "No execution record is stored for the previous turn.";
  noteReply(state, text, meta, limits);
  return { action: "reply", text, state, intent, meta: meta || stage("trace", started) };
}

function replyOwner(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const prefer = raw.match(/\bi prefer (concise|short|brief|detailed|longer)\b/i);
  if (prefer) {
    const mode = /detail|long/i.test(prefer[1]) ? "detailed" : "concise";
    state.session.preferences.mode = mode;
    learnCycle(state, { text: `Preference: ${mode} answers`, category: "preference" });
    return deliver(state, raw, intent, { claims: [{ subject: "Answer length", verb: "is", complement: mode, status: "preference", evidence: [] }] }, "reply", limits, started, true);
  }
  const remember = raw.match(/^(?:please\s+)?(?:remember|keep|note) that\s+(.+)$/i);
  if (remember) {
    const saved = learnCycle(state, { text: remember[1], category: "user", provenance: { source: "user", locator: "remember" } });
    return deliver(state, raw, intent, { claims: [{ subject: "That", verb: "is stored as", complement: saved.record?.text || remember[1], status: "user", evidence: [] }] }, "reply", limits, started, true);
  }
  if (/\bwhat have you learned|what have you stored|what did you learn|show (?:me )?what you learned\b/i.test(raw)) {
    const rows = state.memory.records.filter((item) => !item.deleted);
    if (!rows.length) {
      return deliver(state, raw, intent, { claims: [], missing: "Nothing is stored in conversational memory on this phone yet." }, "reply", limits, started, true);
    }
    return deliver(state, raw, intent, {
      claims: rows.slice(-6).map((item) => ({
        subject: item.category,
        verb: "holds",
        complement: item.text,
        status: item.category === "verified" ? "verified" : item.category,
        evidence: item.provenance?.source ? [{ source: item.provenance.source, locator: item.provenance.locator }] : []
      }))
    }, "reply", limits, started, true);
  }
  const forget = raw.match(/(?:what i said about|the note about)\s+(.+?)[?.!]*$/i) || (/\bforget that\b/i.test(raw) ? ["", ""] : null);
  if (forget) {
    const query = forget[1] || "";
    const hits = query
      ? state.memory.records.filter((item) => !item.deleted && item.category === "user" && contentTokens(query).some((word) => item.concepts?.includes(word) || item.text.toLowerCase().includes(word)))
      : state.memory.records.filter((item) => !item.deleted && item.category === "user").slice(-1);
    if (!hits.length) return deliver(state, raw, intent, { claims: [], missing: "I found no stored note matching that." }, "reply", limits, started, true);
    const removed = hits.map((item) => (deleteRecord(state, item.id).record?.text)).filter(Boolean);
    return deliver(state, raw, intent, { claims: [], missing: `Deleted from conversational memory: ${removed.join(" ")}` }, "reply", limits, started, true);
  }
  const back = raw.match(/roll back\s+(.+?)[?.!]*$/i);
  if (back) {
    const hits = state.memory.records.filter((item) => !item.deleted && contentTokens(back[1]).some((word) => (item.concepts || []).includes(word) || item.text.toLowerCase().includes(word)));
    const target = hits.at(-1);
    if (!target) return deliver(state, raw, intent, { claims: [], missing: "I found no stored note to roll back." }, "reply", limits, started, true);
    const result = rollbackRecord(state, target.id);
    return deliver(state, raw, intent, {
      claims: [],
      missing: result.ok ? `Restored an earlier revision: ${result.record.text}` : result.reason
    }, "reply", limits, started, true);
  }
  return deliver(state, raw, intent, { claims: [], missing: "I didn't find an inspect, correct, delete, or rollback in that." }, "reply", limits, started, true);
}

function replySelf(state, raw, intent, opts, limits, started) {
  noteUser(state, raw, intent, limits);
  const registry = buildRegistry(opts.snapshot || {});
  const text = answerSelf(raw, registry);
  if (!text) return { action: "pass", text: raw, state, intent, meta: stage("self", started) };
  noteReply(state, text, stage("self", started), limits);
  return { action: "reply", text, state, intent, meta: stage("self", started) };
}

function replyCorrection(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const next = correctionBody(raw) || "";
  if (!next) return replyChallenge(state, raw, intent, limits, started);
  const revised = reviseFact(state.memory.records, next);
  if (!revised) {
    return deliver(state, raw, intent, { claims: [], missing: "I don't have a stored note that this correction fits." }, "reply", limits, started, true);
  }
  const saved = correctRecord(state, revised.record.id, revised.text, "user", revised.fact).record;
  return deliver(state, raw, intent, {
    claims: [{ subject: "The correction", verb: "is stored as", complement: saved?.text || revised.text, status: "user", evidence: [] }]
  }, "reply", limits, started, true);
}

function replyFigurative(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const idiom = intent.figurative;
  return deliver(state, raw, intent, {
    claims: [{ subject: "That wording", verb: "reads as", complement: `${idiom.gloss}, ${idiom.literal}`, status: "inferred", evidence: [] }]
  }, "reply", limits, started, true);
}

const FEELING_WORDS = new Set("feel feeling felt feels really very tonight today overwhelmed overwhelm scared afraid fear fearful anxious anxiety panic sad sadness angry anger mad lonely heartbroken grateful glad hopeful curious wondering love loving i'm im i've ive it's its".split(" "));

function feelingOnly(raw) {
  return contentTokens(raw).filter((word) => !FEELING_WORDS.has(word)).length === 0;
}

function feelingAside(emotion, raw) {
  const acknowledgement = spokenFeeling(emotion);
  return emotion?.emotion === "fear" && /\b(?:getting|being|become|be) lost\b/i.test(raw)
    ? acknowledgement + " Let's address the risk of getting lost."
    : acknowledgement;
}

const MEASURE = /\b(finger|fingers|width|widths|mile|miles|meter|meters|kilometer|km|degree|degrees|hour|hours|minute|minutes|percent|pace|paces|cup|cups|contour|contours|gram|grams|ounce|ounces)\b/i;
const URGENT = /\b(chok|bleed|breath|hypotherm|drown|unconscious|tourniquet|fracture)\b/i;

function isPlacedFact(text) {
  if (/^(?:no[, ]+|nope[, ]+)?(?:i meant|actually|correction)\b/i.test(text)) return false;
  if (hasQuestion(text)) return false;
  return /^(?:i|we)\s+(?:set|put|left|placed|camped|parked|stored|kept|moved)\b/i.test(text);
}

function isPersonalFact(text) {
  if (isPlacedFact(text)) return true;
  if (/^(?:no[, ]+|nope[, ]+)?(?:i meant|actually|correction|that's wrong|i disagree)\b/i.test(text)) return false;
  if (hasQuestion(text) || /\b(what|how|why|where|when|who|should|tell me)\b/i.test(text)) return false;
  if (MEASURE.test(text) || URGENT.test(text)) return false;
  const numbers = String(text || "").match(/\d+/g) || [];
  if (numbers.length > 1) return false;
  return /\b(?:is|are|was|were)\b/i.test(text);
}

function replyDirection(state, raw, intent, limits, started) {
  const before = state.session.subject?.label || null;
  noteUser(state, raw, intent, limits);
  if (/never mind|nevermind|forget that topic/i.test(raw)) {
    state.session.unresolved = [];
    return deliver(state, raw, intent, { claims: [], missing: "All right. I set that question aside." }, "reply", limits, started, true);
  }
  const label = state.session.subject?.label || before || "the new subject";
  return deliver(state, raw, intent, {
    claims: [{ subject: "The subject", verb: "is", complement: label, status: "conversation", evidence: [] }]
  }, "reply", limits, started, true);
}

function replyClarify(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const pending = state.session.unresolved.at(-1);
  const subject = state.session.subject?.label;
  const text = pending?.text || (subject ? `We are on ${subject}.` : "I don't have an open question in this conversation.");
  return deliver(state, raw, intent, { claims: [], clarify: text }, "reply", limits, started, true);
}

function replyChallenge(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const last = state.session.lastAnswer;
  if (!last || last.answered === false || !String(last.text || "").trim()) {
    return deliver(state, raw, intent, { claims: [], missing: "I don't have a previous answer in this conversation to check." }, "reply", limits, started, true);
  }
  const line = challengeLine(last);
  return deliver(state, raw, intent, { claims: [], missing: line }, "reply", limits, started, true);
}

function replyHypothetical(state, raw, intent, limits, started) {
  if (questionAfterLead(raw)) {
    const began = nowMs();
    noteUser(state, raw, intent, limits);
    return { action: "pass", text: raw, state, intent, meta: { stages: [{ name: "resolve", ms: nowMs() - began }], passes: 0 } };
  }
  noteUser(state, raw, intent, limits);
  const follows = modusPonens(raw);
  if (follows) {
    const [verb, ...rest] = follows.prop.split(/\s+/);
    return deliver(state, raw, intent, {
      claims: [{
        subject: `The ${follows.name}`,
        verb,
        complement: rest.join(" ") || "under those premises",
        status: "hypothetical",
        evidence: []
      }]
    }, "reply", limits, started, true);
  }
  const clash = premiseClash(raw);
  if (clash && !/\b(how do i|what should i|what do i|which way)\b/i.test(raw)) {
    const universal = clash.universal ? `"${clip(clash.universal, 140)}"` : `every ${clash.noun} ${clash.prop}`;
    const counter = clash.counter ? `"${clip(clash.counter, 140)}"` : (clash.exception ? `${clash.exception} does not` : `this ${clash.noun} does not`);
    const noun = /^(?:our|the|a|an|my|your|this|that)$/i.test(String(clash.noun || "")) ? "general" : clash.noun;
    const line = `Those premises clash. ${universal} does not agree with ${counter}. One of them would have to give: either the ${noun} claim, or the exception. I can't treat both as true.`;
    return deliver(state, raw, intent, { claims: [], contradiction: line, missing: "Nothing follows as a fact." }, "reply", limits, started, true);
  }
  const claim = syllogismClaim(raw);
  if (claim) return deliver(state, raw, intent, { claims: [claim] }, "reply", limits, started, true);
  return deliver(state, raw, intent, {
    claims: [{ subject: "That hypothetical", verb: "is", complement: "not a stored fact", status: "hypothetical", evidence: [] }]
  }, "reply", limits, started, true);
}

function replyAck(state, raw, intent, limits, started) {
  noteUser(state, raw, intent, limits);
  const saved = learnCycle(state, { text: raw.replace(/[?.!]+$/, ""), category: "user", provenance: { source: "user", locator: "statement" } });
  return deliver(state, raw, intent, {
    claims: [{ subject: "What you said", verb: "is stored as", complement: saved.record.text, status: "user", evidence: [] }]
  }, "reply", limits, started, true);
}

function relationMeaning(text, state, limits) {
  const graph = state.relations;
  if (!graph.edges.length) return null;
  const nodes = graph.nodes.filter((node) => contentTokens(text).some((word) => word === node.id || node.id.split(" ").includes(word)));
  if (!nodes.length) return null;
  const asked = text.match(/\b(?:does|do|did)\s+(.+?)\s+(?:cause|require|imply|depend)/i);
  const focus = (asked && nodes.find((node) => asked[1].toLowerCase().includes(node.id))) || nodes[0];
  const causeAsked = /\bcause/.test(text.toLowerCase());
  const supportOnly = direct(graph, focus.name, "SUPPORTS");
  const causes = causeAsked ? walk(graph, focus.name, "CAUSES", limits) : null;
  if (causeAsked && causes && !causes.paths.length && supportOnly.length) {
    return {
      claims: [{
        subject: titleCase(focus.name),
        subjectId: focus.id,
        verb: "is not shown to cause",
        complement: labelOf(graph, supportOnly[0].to),
        status: "unresolved",
        rel: "SUPPORTS",
        evidence: supportOnly[0].evidence || [],
        fromGraph: true
      }],
      contradiction: "The stored relation is support, not a cause."
    };
  }
  if (causes?.paths.length) {
    const claims = [];
    for (const path of causes.paths.slice(0, limits.maxCandidates)) {
      if (path.length === 1) claims.push(edgeClaim(graph, path[0]));
      else {
        claims.push({
          subject: titleCase(focus.name),
          subjectId: focus.id,
          verb: "reaches",
          complement: `${labelOf(graph, path[path.length - 1].to)} by a chain of ${path.length} cause links`,
          status: "inferred",
          rel: "CAUSES",
          evidence: [],
          fromGraph: true
        });
      }
    }
    const storedDirect = graph.edges.some((edge) => edge.rel === "CAUSES" && edge.from === focus.id && edge.to === causes.paths.find((path) => path.length > 1)?.at(-1)?.to && edge.status === "verified" && !edge.inferredBy);
    return { claims, contradiction: storedDirect ? null : (causes.paths.some((path) => path.length > 1) ? "A chain of causes is not stored as its own cause." : null), cycles: causes.cycles };
  }
  const isa = text.match(/\bis\s+(?:a|an)\s+.+?\s+(?:a|an)\s+/i);
  if (isa || /\bis\b/i.test(text)) {
    const walked = walk(graph, focus.name, "IS_A", limits);
    if (walked.paths.length) {
      const wanted = nodes[1];
      const paths = wanted ? walked.paths.filter((path) => path.at(-1)?.to === wanted.id) : walked.paths;
      if (paths.length) {
        return { claims: paths.slice(0, 3).map((path) => path.length === 1 ? edgeClaim(graph, path[0]) : chainClaim(graph, focus, path, "IS_A")), cycles: walked.cycles };
      }
    }
  }
  for (const rel of ["REQUIRES", "DEPENDS_ON", "PART_OF", "IMPLIES", "DIFFERS_FROM", "RESEMBLES", "CONTRADICTS"]) {
    if (!new RegExp(rel.replace("_", " ").toLowerCase().slice(0, 6), "i").test(text) && !/\b(require|depend|part|imply|differ|contradict|resembl)/i.test(text)) continue;
    const walked = walk(graph, focus.name, rel, limits);
    if (!walked.paths.length) continue;
    return {
      claims: walked.paths.slice(0, limits.maxCandidates).map((path) => path.length === 1 ? edgeClaim(graph, path[0]) : chainClaim(graph, focus, path, rel)),
      cycles: walked.cycles,
      followUp: state.session.unresolved.at(-1)?.text || ""
    };
  }
  return null;
}

function edgeClaim(graph, edge) {
  const verbs = VERB[edge.rel] || ["is", "are"];
  return {
    subject: titleCase(labelOf(graph, edge.from)),
    subjectId: edge.from,
    verb: verbs[0],
    verbPlural: verbs[1],
    complement: labelOf(graph, edge.to),
    status: edge.status,
    rel: edge.rel,
    evidence: edge.evidence || [],
    fromGraph: true
  };
}

function chainClaim(graph, focus, path, rel) {
  const verbs = VERB[rel] || ["is", "are"];
  return {
    subject: titleCase(focus.name),
    subjectId: focus.id,
    verb: verbs[0],
    complement: `${labelOf(graph, path[path.length - 1].to)} through ${path.length} ${rel} links`,
    status: "inferred",
    rel,
    evidence: [],
    fromGraph: true,
    inferredBy: { rule: "path", fromIds: path.map((edge) => edge.id) }
  };
}

function memoryToMeaning(records) {
  return {
    claims: records.map((item) => ({
      subject: item.category,
      verb: "holds",
      complement: item.text,
      status: item.category,
      evidence: item.provenance?.source ? [{ source: item.provenance.source, locator: item.provenance.locator }] : []
    }))
  };
}

function deliver(state, raw, intent, meaning, action, limits, timing = Date.now(), noted = false) {
  const clock = timing && typeof timing === "object" && Array.isArray(timing.stages) ? timing : null;
  const began = nowMs();
  const last = state.session.turns.at(-1);
  if (!noted && !(last?.role === "user" && last.text === raw)) noteUser(state, raw, intent, limits);
  const mode = state.session.preferences?.mode || "concise";
  const composed = compose(meaning, state.session, mode);
  const checked = reflect({
    text: composed.text,
    intent: intent.kind,
    claims: meaning.claims || [],
    clarify: meaning.clarify,
    contradiction: meaning.contradiction
  }, { concepts: contentTokens(raw) }, limits);
  let text = meaning.clarify || checked.text;
  if (checked.notes?.some((note) => note.startsWith("inference-labeled")) && !/inferred|hypothesis/i.test(text)) {
    text = `${text} That step is inferred, not a statement from a source.`.trim();
  }
  const composeMs = nowMs() - began;
  if (clock?.mark) clock.mark("compose");
  if (clock?.mark) clock.mark("reflect");
  const stages = completePipeline(clock?.stages?.length ? clock.stages : [{ name: "compose", ms: composeMs }, { name: "reflect", ms: 0 }]);
  const meta = {
    stages,
    passes: checked.meta.passes,
    elapsedMs: stages.reduce((sum, item) => sum + item.ms, 0),
    stopped: meaning.stopped || null,
    cycles: meaning.cycles || [],
    checks: checked.notes
  };
  state.session.lastMeta = meta;
  const evidence = (meaning.claims || []).flatMap((claim) => claim.evidence || []);
  noteReply(state, text, meta, limits, evidence);
  return { action, text, state, intent, meta };
}

function nowMs() {
  const perf = globalThis.performance;
  if (perf && typeof perf.now === "function") return perf.now();
  return Date.now();
}

export const PIPELINE_STAGES = ["interpret", "resolve", "concepts", "memory", "contradictions", "evidence", "compose", "reflect"];

function completePipeline(stages) {
  const seen = new Set((stages || []).map((item) => item.name));
  const out = [...(stages || [])];
  for (const name of PIPELINE_STAGES) {
    if (seen.has(name)) continue;
    out.push({ name, ms: 0, skipped: true, reason: "not needed for this turn" });
  }
  return out;
}

function startClock() {
  const stages = [];
  let last = nowMs();
  return {
    stages,
    mark(name) {
      const now = nowMs();
      stages.push({ name, ms: now - last });
      last = now;
    }
  };
}

export function recallPhrase(text) {
  let body = String(text || "").replace(/[.?!]+$/, "").trim();
  body = body.replace(/\b(the|a|an)\s+\1\b/gi, "$1");
  body = body.replace(/\bI'm\b/g, "you're").replace(/\bI've\b/g, "you've").replace(/\bI'd\b/g, "you'd");
  body = body.replace(/\bI\b/g, "you").replace(/\bmy\b/gi, "your").replace(/\bme\b/gi, "you").replace(/\bmine\b/gi, "yours");
  body = body.replace(/\b(at|in|on)\s+(?!the\b|a\b|an\b|your\b)([a-z][a-z]+(?:\s+[a-z][a-z]+)?)\b/gi, "$1 the $2");
  if (/^(The|A|An|This|That|These|Those|Your|Our)\b/.test(body)) body = body.charAt(0).toLowerCase() + body.slice(1);
  body = body.replace(/\b(the|a|an)\s+\1\b/gi, "$1");
  return body;
}

function recallUser(state, text) {
  if (!/\b(where|what did i say|what did i tell|where is|where's)\b/i.test(text)) return null;
  const skip = new Set(["where", "what", "say", "said", "tell", "told", "about"]);
  const words = contentTokens(text).filter((word) => !skip.has(word));
  if (!words.length) return null;
  const hits = (state.memory?.records || []).filter((record) => !record.deleted && record.category === "user" && words.some((word) => (record.concepts || []).includes(word) || record.text.toLowerCase().includes(word)));
  hits.sort((a, b) => words.filter((word) => a.text.toLowerCase().includes(word)).length - words.filter((word) => b.text.toLowerCase().includes(word)).length);
  return hits.at(-1) || null;
}

function mentionsStored(state, text) {
  const words = new Set(contentTokens(text));
  if (!words.size) return false;
  if ((state.relations?.nodes || []).some((node) => words.has(node.id) || node.id.split(" ").some((part) => words.has(part)))) return true;
  return (state.memory?.records || []).some((record) => !record.deleted && record.category === "verified" && (record.concepts || []).some((word) => words.has(word)));
}

function stage(name, started = Date.now()) {
  return { stages: [{ name, ms: Math.max(0, Date.now() - started) }], passes: 0, elapsedMs: Math.max(0, Date.now() - started) };
}

function sentencesOf(text) {
  return String(text || "").split(/(?<=[.!;])\s+|\n+/).map((part) => part.trim()).filter((part) => part.length > 12 && !/^sources?:/i.test(part));
}

const CAUSE = /\b(because|so that|kills?|kill|germs?|pathogen|prevents?|causes?|therefore|in order to|due to|as a result|which means|this is why|that is why|that's why|leads to|results in|keeps?|stops?|avoids?|since)\b/i;

function causalSentence(text) {
  const parts = sentencesOf(text);
  return parts.find((part) => CAUSE.test(part)) || "";
}

function plainLabel(value) {
  return String(value || "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function sourceLabel(item) {
  const generic = /^(?:reference|field|note|symbol|kind)$/i;
  const candidates = [item?.title, item?.source, item?.locator].map(plainLabel);
  const name = candidates.find((value) => value && !generic.test(value) && !/\.json$|\.txt$|\//.test(value)) || "";
  if (!name) return "";
  const shown = name.split(";")[0].replace(/\s+also\s+.*/i, "").trim();
  return shown.charAt(0).toUpperCase() + shown.slice(1);
}

function softStem(word) {
  return stem(word).replace(/(?:ing|ed)$/, "");
}

function sameTopic(answerText, item) {
  const bag = new Set(contentTokens(answerText).map(softStem));
  const words = contentTokens(`${item?.text || ""} ${item?.title || ""}`).map(softStem);
  return words.some((word) => word.length > 2 && bag.has(word));
}

function citationIn(text) {
  const raw = String(text || "");
  const sources = raw.match(/Sources?:\s*([^\n]+)/i);
  if (sources) return sources[1].split(/[;]/)[0].trim();
  const note = raw.match(/([A-Z][^.\n]{2,70}? — a field note)/);
  if (note) return note[1].trim();
  const from = raw.match(/\bFrom (?:downloaded document )?"([^"]{3,80})"/i) || raw.match(/\bFrom ([A-Z][^.\n]{2,60})/);
  return from ? from[1].trim() : "";
}

export function explainWhy(answer) {
  if (!answer || answer.answered === false || !String(answer.text || "").trim()) {
    return "There was no answer to that, so there is nothing to explain.";
  }
  const cited = citationIn(answer.text);
  const related = (answer.evidence || []).filter((item) => item?.text && sameTopic(answer.text, item));
  const sourceOf = (item) => (item ? sourceLabel(item) : "") || cited;
  const own = causalSentence(answer.text);
  const fromNote = related
    .map((item) => ({ item, reason: causalSentence(item.text) || sentencesOf(item.text)[0] || "" }))
    .find((row) => row.reason);
  if (own) {
    const source = cited || sourceOf(fromNote?.item);
    return source ? `From ${source}: ${clip(own, 180)}` : clip(own, 180);
  }
  if (fromNote?.reason) {
    const source = sourceOf(fromNote.item);
    return source ? `From ${source}: ${clip(fromNote.reason, 180)}` : clip(fromNote.reason, 180);
  }
  const source = cited || sourceOf(related[0]);
  if (source) return `${source} is the note that answer used, and it does not state a further reason.`;
  return "That answer did not state a reason I can point to, and no source note was attached.";
}

export function challengeLine(answer) {
  const evidence = (answer?.evidence || []).filter((item) => item?.source || item?.text || item?.title);
  const quoted = evidence.find((item) => item.text) || null;
  const source = sourceLabel(quoted) || sourceLabel(evidence[0]) || citationIn(answer?.text);
  if (source || quoted?.text) {
    const said = clip(quoted?.text || causalSentence(answer?.text) || answer?.text || "", 160);
    const from = source || "the notes on this phone";
    return `That came from ${from}, which says "${said}". I'm keeping it unless you have a source that says otherwise. What do you think is wrong?`;
  }
  return "I checked that last answer again. Nothing stored backs it as a verified fact, so I won't repeat it as one.";
}

export function evidenceFromAnswer(extra = {}) {
  const out = [];
  for (const hit of extra.hits || []) {
    if (!hit) continue;
    out.push({
      source: hit.title || "",
      locator: hit.symbol || hit.ref || "",
      text: String(hit.text || "").slice(0, 220),
      title: hit.title || ""
    });
  }
  for (const passage of extra.passages || []) {
    if (!passage) continue;
    out.push({ source: passage.title || "", locator: passage.where || "", text: String(passage.text || passage.quote || "").slice(0, 220), title: passage.title || "" });
  }
  if (!out.length && extra.source) {
    const source = typeof extra.source === "string" ? extra.source : (extra.source.title || extra.source.name || "");
    out.push({ source, locator: "", text: "", title: source });
  }
  return out.filter((item) => item.source || item.text).slice(0, 4);
}

export function rememberAnswer(state, text, extra = {}) {
  const current = state || emptyConverseState();
  const evidence = evidenceFromAnswer(extra);
  const answered = extra.answered !== false && String(text || "").trim().length > 0;
  current.session.lastAnswer = { text: String(text || ""), answered, evidence, at: new Date().toISOString() };
  if (!answered) return current;
  return noteReply(current, text, { status: evidence.length ? "sourced" : "conversation" }, limitsOf(), evidence);
}

export function rebuildMemoryIndex(memory) {
  const index = {};
  for (const record of memory?.records || []) {
    if (record?.deleted) continue;
    indexAdd(index, record.id, record.concepts || []);
  }
  return index;
}

export function exportConverseMemory(state) {
  const current = state || emptyConverseState();
  return JSON.stringify({
    schema: "yehsa.converse.v1",
    seq: current.seq || 0,
    records: current.memory?.records || [],
    deleted: current.memory?.deleted || [],
    relations: current.relations || emptyRelations(),
    archive: current.archive || emptyArchive(),
    preferences: current.session?.preferences || null
  });
}

function recordStamp(record) {
  const at = Date.parse(record?.updatedAt || record?.createdAt);
  return Number.isFinite(at) ? at : 0;
}

/** Merge an exported memory file into the phone's store. Unrelated local records stay. */
export function mergeConverseMemory(local, incoming, { replace = false } = {}) {
  const current = copyConversation(local || emptyConverseState());
  const data = typeof incoming === "string" ? JSON.parse(incoming) : incoming;
  if (!data || typeof data !== "object") return current;
  if (replace) {
    const next = emptyConverseState();
    next.seq = data.seq || 0;
    next.memory.records = Array.isArray(data.records) ? data.records : (data.memory?.records || []);
    next.memory.deleted = Array.isArray(data.deleted) ? data.deleted : (data.memory?.deleted || []);
    next.memory.index = rebuildMemoryIndex(next.memory);
    next.relations = data.relations || emptyRelations();
    next.archive = data.archive || emptyArchive();
    if (data.preferences) next.session.preferences = data.preferences;
    return next;
  }
  const incomingRecords = data.records || data.memory?.records || [];
  const incomingDeleted = data.deleted || data.memory?.deleted || [];
  const byId = new Map((current.memory.records || []).map((record) => [record.id, record]));
  for (const record of incomingRecords) {
    if (!record?.id) continue;
    const existing = byId.get(record.id);
    if (!existing) {
      byId.set(record.id, record);
      continue;
    }
    if (String(existing.text || "") === String(record.text || "")) {
      if (recordStamp(record) >= recordStamp(existing)) byId.set(record.id, record);
      continue;
    }
    // Another phone can reuse r-1 for a different note. Keep both.
    let nextId = `${record.id}-import`;
    let n = 2;
    while (byId.has(nextId)) {
      nextId = `${record.id}-import-${n}`;
      n += 1;
    }
    byId.set(nextId, { ...record, id: nextId });
  }
  current.memory.records = [...byId.values()];
  const deleted = new Map((current.memory.deleted || []).map((item) => [item.id || item, item]));
  for (const item of incomingDeleted) deleted.set(item.id || item, item);
  current.memory.deleted = [...deleted.values()];
  current.memory.index = rebuildMemoryIndex(current.memory);
  const edges = [...(current.relations?.edges || [])];
  for (const edge of data.relations?.edges || []) {
    const same = edges.find((item) => item.rel === edge.rel && item.from === edge.from && item.to === edge.to);
    if (!same) edges.push(edge);
  }
  const nodes = [...(current.relations?.nodes || [])];
  for (const node of data.relations?.nodes || []) {
    if (!nodes.some((item) => item.id === node.id)) nodes.push(node);
  }
  current.relations = { nodes, edges };
  current.seq = Math.max(current.seq || 0, data.seq || 0);
  return current;
}

export function loadLessons(text, state, options) {
  const raw = String(text || "").trim();
  try {
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.schema === "yehsa.converse.v1" || Array.isArray(parsed.records))) {
      const next = mergeConverseMemory(state || emptyConverseState(), parsed, { replace: options?.replace === true });
      return { state: next, applied: (parsed.records || []).length, warnings: [], done: true, next: (parsed.records || []).length, total: (parsed.records || []).length };
    }
  } catch {
    // Lesson JSONL is not a single JSON object.
  }
  return importLessons(text, state || emptyConverseState(), options);
}

export function searchHistory(state, query, limit) {
  return retrieveArchive(state || emptyConverseState(), query, limit);
}

export { buildRegistry, retrieveMemory };
