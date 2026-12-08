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

export function premiseClash(text) {
  const raw = String(text || "");
  const pos = raw.match(/\bevery\s+(\w+)\s+(\w+)/i);
  const neg = raw.match(/\bthis\s+(\w+)\s+(?:does not|doesn't|is not|isn't)\s+(\w+)/i);
  if (!pos || !neg) return null;
  if (!sameStem(pos[1], neg[1])) return null;
  if (stemVerb(pos[2]) !== stemVerb(neg[2])) return null;
  return { noun: pos[1], prop: stemVerb(pos[2]) };
}
