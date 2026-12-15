// The production Ask order, shared by the phone and by tests.
// Clock first, then the notes, then premise reasoning for a miss, then a document
// only when it actually bears on the question. A deadline is checked between stages.

import { readInputStructure } from "./converse/reason.js";

// A real date, time, weekday, or timezone question. "today" alone is not enough:
// "what is today's price" is not the clock, and "what weekday is it today" is.
const CLOCK = /\b(?:what(?:'s| is) the (?:time|date|day|weekday)(?: is it)?(?: today)?|what day is it(?: today)?|what time is it(?: now)?|what(?:'s| is) today(?:'s date)|what(?:'s| is) today(?!'s)|what weekday is it(?: today)?|what time ?zone(?: am i in)?|what timezone|which day is it(?: today)?)\b/i;
const SURVIVAL = /\b(lost|bleeding|bleed|hypotherm|ice|purify|snake|frostbite|dehydrat|tourniquet|woods|drown)\b/i;

export class AskTimeout extends Error {
  constructor() {
    super("That took too long, so I stopped. Nothing else was sent.");
    this.name = "AskTimeout";
  }
}

export function checkDeadline(deadline) {
  if (deadline && Date.now() > deadline) throw new AskTimeout();
}

/** Stop a single long step at the same deadline, so the UI is not stuck inside one await. */
export function withDeadline(work, deadline) {
  const promise = Promise.resolve().then(work);
  if (!deadline) return promise;
  const left = deadline - Date.now();
  if (left <= 0) return Promise.reject(new AskTimeout());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new AskTimeout()), left);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

export function answerClock(text, { now = new Date(), timeZone } = {}) {
  if (!CLOCK.test(String(text || ""))) return null;
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return null;
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const fmt = (options) => new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options }).format(date);
  const day = fmt({ weekday: "long" });
  const full = fmt({ year: "numeric", month: "long", day: "numeric" });
  const time = fmt({ hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  return `On this device it is ${day}, ${full}, ${time} (${zone}).`;
}

function tokens(text) {
  return String(text || "").toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
}

/** A downloaded document replaces the notes only when it is about the same question and cites a passage. */
export function docMayOverride(question, notes, doc) {
  if (!doc?.answered || !String(doc.text || "").trim()) return false;
  const q = new Set(tokens(question));
  const body = tokens(`${doc.text} ${doc.source || ""} ${(doc.citations || []).map((item) => item.sourceName || item.title || "").join(" ")}`);
  let shared = 0;
  for (const word of body) if (q.has(word)) shared += 1;
  const overlap = q.size ? shared / q.size : 0;
  const evidence = Array.isArray(doc.citations) ? doc.citations.length : 0;
  const named = tokens(doc.source).some((word) => q.has(word)) || /\b(in|from) the\b/i.test(question);
  if (notes?.answered && !named) return false;
  if (!named && (overlap < 0.34 || evidence < 1)) return false;
  if (named && notes?.answered && overlap < 0.2 && evidence < 1) return false;
  return overlap >= 0.2 || (named && evidence >= 1);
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
  const notes = typeof ask === "function" ? await ask(text) : null;
  checkDeadline(deadline);
  if (!notes?.answered) {
    const reasoned = structureReply(text);
    if (reasoned) return { engine: "reason", answered: true, text: reasoned.text, scratch: reasoned.scratch };
  }
  if (documents && typeof documents.answer === "function") {
    checkDeadline(deadline);
    let doc = null;
    try {
      doc = await documents.answer(text, { queryVector, notesAnswered: notes?.answered === true });
    } catch {
      doc = null;
    }
    checkDeadline(deadline);
    if (doc && docMayOverride(text, notes, doc)) return { ...doc, engine: "docs" };
  }
  if (notes?.answered) return { ...notes, engine: notes.engine || "ask" };
  return { engine: "abstain", answered: false, text: notes?.text || "" };
}
