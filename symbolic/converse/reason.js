// Syllogisms, clashes, and cause/support distinctions.
// Premises the user types stay hypothetical. They are not written as verified.

import { sameStem } from "./text.js";

function stemVerb(word) {
  return String(word || "").toLowerCase().replace(/(?:es|s)$/, "");
}

export function readSyllogism(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const match = raw.match(/^(?:if|suppose|assuming)\s+(?:every|all)\s+(.+?)\s+(?:is(?:\s+an|\s+a)?|are)\s+(.+?),\s+and\s+(.+?)\s+is(?:\s+an|\s+a)?\s+(.+?),\s+is\s+(.+?)\s+(?:an|a)\s+(.+?)\??$/i);
  if (!match) return null;
  return { set: match[1], prop: match[2], name: match[3], nameIs: match[4], askName: match[5], askIs: match[6] };
}

export function syllogismClaim(text) {
  const read = readSyllogism(text);
  if (!read) return null;
  const applies = sameStem(read.nameIs, read.set) && sameStem(read.askName, read.name);
  const follows = applies && sameStem(read.askIs, read.prop);
  if (!applies) {
    return {
      subject: read.askName,
      verb: "is",
      complement: `not connected to ${read.set} by the premises given`,
      status: "hypothetical",
      evidence: []
    };
  }
  if (!follows) {
    return {
      subject: "The premises",
      verb: "do not support that",
      verbPlural: "do not support that",
      number: "plural",
      complement: `${read.askName} is a ${read.askIs}`,
      status: "hypothetical",
      evidence: []
    };
  }
  return {
    subject: read.askName,
    verb: "is",
    complement: `a ${read.askIs}, under the premise that every ${read.set} is a ${read.prop}`,
    status: "hypothetical",
    evidence: []
  };
}

const NEGATION = /\b(not|never|no|n't|cannot|can't|doesn't|does not|isn't|is not|aren't|are not|won't|without)\b/i;
const UNIVERSAL = /\b(all|every|each|none|nobody|never|always|no)\b/i;
const COUNTER = /\b(one of (?:them|those|these)|one of the|this|that|these|those|except)\b/i;

function nounNear(clause) {
  const words = String(clause || "").toLowerCase().match(/[a-z']+/g) || [];
  const skip = new Set("all every each none no the a an of my this that these those is are was were not never but and or to do does did can cannot always here there them one".split(" "));
  return words.find((word) => word.length > 2 && !skip.has(word)) || "";
}

function declarative(part) {
  const text = String(part || "").trim();
  if (text.length <= 3 || /\?\s*$/.test(text)) return false;
  if (/^(?:what|how|why|who|when|where|which|does|do|did|is|are|can|could|should|would|will)\b/i.test(text)) return false;
  return true;
}

function clausesOf(raw) {
  return raw
    .split(/\s*(?:[.;?]|\bbut\b|\bhowever\b|\byet\b|\bexcept\b)\s*/i)
    .map((part) => part.trim())
    .filter(declarative);
}

export function premiseClash(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (/^(?:no[, ]+|nope[, ]+)?(?:i meant|actually|correction)\b/i.test(raw)) return null;
  const pos = raw.match(/\b(?:every|each|all)\s+(?:of\s+the\s+)?(\w+)\s+(\w+)/i);
  const neg = raw.match(/\b(?:this|that|one)\s+(\w+)\s+(?:does not|doesn't|is not|isn't|never|cannot|can't)\s+(\w+)/i);
  if (pos && neg && sameStem(pos[1], neg[1]) && stemVerb(pos[2]) === stemVerb(neg[2])) {
    return { noun: pos[1], prop: stemVerb(pos[2]), kind: "every", universal: pos[0], counter: neg[0] };
  }
  const exception = raw.match(/\b(?:all|every|each)(?:\s+of\s+the)?\s+([a-z]+)\b[\s\S]{0,80}?\b([a-z]+),\s+but\s+([A-Za-z]+)\s+(?:never|does not|doesn't|cannot|can't)\s+([a-z]+)/i);
  if (exception && sameStem(exception[2], exception[4])) {
    return { noun: exception[1], prop: stemVerb(exception[2]), exception: exception[3], kind: "exception", universal: exception[0], counter: `${exception[3]} ${exception[4]}` };
  }
  const clauses = clausesOf(raw);
  const universal = clauses.find((clause) => UNIVERSAL.test(clause));
  const nameSkip = new Set("which what when where why how this that every all none is does should could would the but and".split(" "));
  const counter = clauses.find((clause) => {
    if (clause === universal || !declarative(clause)) return false;
    if (COUNTER.test(clause) || NEGATION.test(clause)) return true;
    if (/\bone\b/i.test(clause)) return true;
    const named = clause.match(/\b[A-Z][a-z]{2,}\b/g) || [];
    return named.some((word) => !nameSkip.has(word.toLowerCase()));
  });
  if (universal && counter) {
    const left = nounNear(universal);
    const right = nounNear(counter);
    const member = /\b(one of (?:them|those|these)|one of the|this|that|these|those)\b/i.test(counter);
    const oneOff = /\bone\b/i.test(counter);
    const named = counter.match(/\b([A-Z][a-z]+)\b/);
    if (left && (member || oneOff || (right && sameStem(left, right)) || named || NEGATION.test(counter))) {
      return {
        noun: left,
        prop: nounNear(universal.slice(universal.toLowerCase().indexOf(left) + left.length)) || "that",
        exception: named?.[1] || right,
        kind: "quantified",
        universal,
        counter
      };
    }
  }
  return null;
}

/** A real question Ask should hear, not a bare logic premise. */
export function hasAnswerableQuestion(text) {
  const raw = String(text || "").trim();
  if (!raw || readSyllogism(raw) || premiseClash(raw)) return false;
  if (/[?]/.test(raw)) return true;
  return /\b(what|how|who|where|when|why|should|can i|do i)\b/i.test(raw);
}

/**
 * Drop a conversational lead-in when the rest is a question Ask can answer.
 * Premise-only hypotheticals stay here.
 */
export function questionAfterLead(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (readSyllogism(raw) || premiseClash(raw)) return null;
  const match = raw.match(/^(?:anyway|new topic|never mind|nevermind|what if|suppose|supposing|assuming|assume|imagine|if)\b[,:]?\s+(.+)$/i);
  if (!match) return null;
  const rest = match[1].trim();
  return hasAnswerableQuestion(rest) ? rest : null;
}
