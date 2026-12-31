// The production Ask order, shared by the phone and by tests.
// Clock first, then the notes, then premise reasoning for a miss, then a document
// only when it actually bears on the question. A deadline is checked between stages.

import { readInputStructure } from "./converse/reason.js";
import { inferPremises } from "./converse/premises.js";

// A real date, time, weekday, or timezone question. "today" alone is not enough:
// "what is today's price" is not the clock, and "what weekday is it today" is.
const CLOCK = /^(?:please\s+)?(?:what(?:'s| is) the (?:time|date|day|weekday)(?: today| now| is it)?|what (?:day|time|weekday) is it(?: today| now)?|what(?:'s| is) today's date|what(?:'s| is) today|what time ?zone(?: am i in)?|what(?:'s| is) the time ?zone|which day is it(?: today)?)(?:\s+please)?[?!.]*$/i;
const SURVIVAL = /\b(lost|bleeding|bleed|hypotherm|ice|purify|snake|frostbite|dehydrat|tourniquet|woods|drown)\b/i;

export class AskTimeout extends Error {
  constructor() {
    super("That took too long, so I stopped waiting for the answer.");
    this.name = "AskTimeout";
  }
}

export function checkDeadline(deadline) {
  if (deadline && Date.now() >= deadline) throw new AskTimeout();
}

/** Stop a single long step at the same deadline, so the UI is not stuck inside one await. */
export function withDeadline(work, deadline) {
  if (deadline && deadline <= Date.now()) return Promise.reject(new AskTimeout());
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const promise = Promise.resolve().then(() => {
    checkDeadline(deadline);
    return work(controller?.signal);
  });
  if (!deadline) return promise;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      controller?.abort();
      reject(new AskTimeout());
    }, Math.max(0, deadline - Date.now()));
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

export function answerClock(text, { now = new Date(), timeZone } = {}) {
  if (!CLOCK.test(String(text || "").trim().replace(/’/g, "'"))) return null;
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return null;
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const fmt = (options) => new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options }).format(date);
  const day = fmt({ weekday: "long" });
  const full = fmt({ year: "numeric", month: "long", day: "numeric" });
  const time = fmt({ hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  return `On this device it is ${day}, ${full}, ${time} (${zone}).`;
}

const COMMON = new Set("the and for from what does how long should would could will which where when about this that with into can you your have has was were its say says tell please document downloaded guide book manual according".split(" "));
function tokens(text) {
  return String(text || "").toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
}
function content(text) {
  return new Set(tokens(text).filter((word) => !COMMON.has(word)));
}
function phrase(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Only a cited passage, not the title or repeated words, counts as evidence of relevance. */
export function docMayOverride(question, notes, doc) {
  if (!doc?.answered || !String(doc.text || "").trim() || (!Array.isArray(doc.citations) || !doc.citations.length)) return false;
  const q = phrase(question);
  const titles = [String(doc.source || "").replace(/^Downloaded document:\s*/i, ""), ...doc.citations.map((item) => item.sourceName || item.title || "")].map(phrase).filter(Boolean);
  const explicitlyNamed = titles.some((title) => title.length >= 4 && (" " + q + " ").includes(" " + title + " ") &&
    /\b(?:according to|from|within|inside|in|per|does|says?)\b/i.test(question));
  if (notes?.answered && !explicitlyNamed) return false;
  const titleTerms = new Set(titles.flatMap((title) => [...content(title)]));
  const questionTerms = [...content(question)].filter((word) => !explicitlyNamed || !titleTerms.has(word));
  const quotedBody = doc.sections?.find((section) => !section.title)?.text || String(doc.text).split(/\n\s*Sources:/i)[0].replace(/^From downloaded document[^\n]*\n+/i, "");
  const body = content(quotedBody);
  const shared = questionTerms.filter((word) => body.has(word)).length;
  if (!questionTerms.length) return explicitlyNamed;
  return shared >= Math.min(2, questionTerms.length) && shared / questionTerms.length >= 0.4;
}

function enoughWords(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length >= 2;
}

/** Premise reasoning only when the user stated a real if/then, not a list of premises and not a how-to. */
export function structureReply(text) {
  const raw = String(text || "").trim();
  if (!raw || SURVIVAL.test(raw)) return null;
  if (/\b(how do i|what should i|what do i|which way)\b/i.test(raw)) return null;
  const read = readInputStructure(raw);
  const inference = inferPremises(raw);
  if (inference) return { text: inference.text, scratch: { ...read, inference } };
  const stated = (read.conditionals || []).filter((item) => enoughWords(item.if) && enoughWords(item.then) && !/^(?:and|or|but)\b/i.test(item.then));
  if (!stated.length) return null;
  const lines = [stated.slice(0, 3).map((item) => `If ${item.if}, then ${item.then}.`).join(" ")];
  if (read.causes.length) lines.push(`The stated cause is ${read.causes.slice(0, 2).join("; ")}.`);
  if (read.constraints.length) lines.push(`The constraint is ${read.constraints.slice(0, 2).join("; ")}.`);
  if (read.unknowns.length) lines.push(`Still unknown: ${read.unknowns.slice(0, 2).join("; ")}.`);
  lines.push("That follows only from what you just said. It is not stored as a verified fact.");
  return { text: lines.join(" "), scratch: read };
}

/**
 * Order the phone uses once a turn is not a pure conversational reply:
 * device clock, the notes, premise reasoning on a miss, then a document if it qualifies.
 */
export async function productionAsk(text, {
  ask,
  documents = null,
  now = new Date(),
  timeZone,
  deadline = 0,
  queryVector = null
} = {}) {
  checkDeadline(deadline);
  const clock = answerClock(text, { now, timeZone });
  if (clock) return { engine: "date-time", answered: true, text: clock };
  checkDeadline(deadline);
  const notes = typeof ask === "function" ? await withDeadline((signal) => ask(text, { signal }), deadline) : null;
  checkDeadline(deadline);
  if (!notes?.answered) {
    const reasoned = structureReply(text);
    if (reasoned) return { engine: "reason", answered: true, text: reasoned.text, scratch: reasoned.scratch };
  }
  if (documents && typeof documents.answer === "function") {
    checkDeadline(deadline);
    let doc = null;
    try {
      doc = await withDeadline((signal) => documents.answer(text, { queryVector, notesAnswered: notes?.answered === true, signal }), deadline);
    } catch (error) {
      if (error instanceof AskTimeout) throw error;
      doc = null;
    }
    checkDeadline(deadline);
    if (doc && docMayOverride(text, notes, doc)) return { ...doc, engine: "docs" };
  }
  if (notes?.answered) return { ...notes, engine: notes.engine || "ask" };
  return { engine: "abstain", answered: false, text: notes?.text || "" };
}
