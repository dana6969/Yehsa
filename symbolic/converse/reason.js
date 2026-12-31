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

/** Universal plus an instance of it: "every zibble glows when wet; this narf is a zibble." */
export function modusPonens(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const universal = raw.match(/\b(?:if\s+)?(?:every|each|all)\s+([a-z][a-z'-]*)\s+(.+?)(?=\s*(?:\.|;|,?\s+and\s+(?:this|that|the|a)\b)|$)/i);
  const instance = raw.match(/\b(?:this|that|a|the)\s+([a-z][a-z'-]*)\s+is(?:\s+an|\s+a)?\s+([a-z][a-z'-]*)\b/i);
  if (!universal || !instance || NEGATION.test(instance[0])) return null;
  const set = universal[1].toLowerCase();
  const kind = instance[2].toLowerCase();
  if (!sameStem(kind, set)) return null;
  let prop = universal[2].replace(/^(?:a|an|the)\s+/i, "").replace(/[?.!,]+$/, "").trim();
  prop = prop.replace(/^(?:is|are)\s+(?:a|an)\s+/i, "").replace(/^(?:is|are)\s+/i, "");
  if (!prop || prop.split(/\s+/).length > 12) return null;
  return { name: instance[1].toLowerCase(), set, prop };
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
  const skip = new Set("all every each none no the a an of my our your their his her its this that these those is are was were not never but and or to do does did can cannot always here there them one".split(" "));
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
    // "This narf is a zibble" affirms the set. A counterexample has to deny the property ("but one is open").
    const affirmsSet = new RegExp(`\\bis(?:\\s+an|\\s+a)?\\s+(?:an\\s+|a\\s+)?${left}\\b`, "i").test(counter);
    const properties = [universal, counter].map((clause) => clause.match(/\b(?:is|are|was|were)\s+([a-z]+)[,.]?$/i)?.[1]?.toLowerCase());
    const colors = new Set(["red", "blue", "green", "yellow", "black", "white", "orange", "purple", "brown", "gray", "grey"]);
    const opposites = [["sharp", "dull"], ["dry", "wet"], ["dry", "soaked"], ["charged", "flat"], ["current", "outdated"], ["open", "closed"], ["lit", "unlit"]];
    const incompatible = properties.every(Boolean) && properties[0] !== properties[1] &&
      (properties.every((word) => colors.has(word)) || opposites.some((pair) => properties.every((word) => pair.includes(word))));
    const sameMember = sameStem(left, right) || /\bone of (?:them|those|these)\b/i.test(counter);
    const denies = NEGATION.test(counter) || /\b(?:but|however|yet|except)\b/i.test(raw) || (incompatible && sameMember && /^(?:all|every|each)\b/i.test(universal));
    if (left && denies && !affirmsSet && (member || oneOff || (right && sameStem(left, right)) || named)) {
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
const STOP_NOUN = new Set("the a an of to for and or in on at by from with is are was were it this that if then what how why when where who should would could about into after before".split(" "));

function cleanClause(text) {
  return String(text || "").replace(/\s+/g, " ").replace(/[?.!]+$/, "").trim();
}

function questionClause(text) {
  return /^(?:what|how|why|who|when|where|which|does|do|did|is|are|can|could|should|would|will)\b/i.test(String(text || "").trim());
}

/**
 * Split "if … then …" on the word then, or on a comma when the part after it is a statement.
 * A question ("what happens") is not a consequent. The if-clause is never a single letter.
 */
function readConditionals(raw) {
  const out = [];
  const re = /\bif\s+/gi;
  let match;
  while ((match = re.exec(raw))) {
    const rest = raw.slice(match.index + match[0].length);
    const thenSplit = rest.match(/^([\s\S]+?)\s*,\s*then\s+([\s\S]+)/i) || rest.match(/^([\s\S]+?)\s+then\s+([\s\S]+)/i);
    let iff = "";
    let then = "";
    let consumed = 0;
    if (thenSplit) {
      iff = cleanClause(thenSplit[1]);
      then = cleanClause(String(thenSplit[2]).replace(/\s+(?:what|how|why|who|when|where|which)\b[\s\S]*$/i, ""));
      consumed = thenSplit[0].length;
    } else {
      const comma = rest.match(/^([^,?;]{3,}?)\s*,\s+([^.;?]{3,}?)(?=[.;?]|$)/);
      if (comma && !questionClause(comma[2])) {
        iff = cleanClause(comma[1]);
        then = cleanClause(comma[2]);
        consumed = comma[0].length;
      }
    }
    if (iff.split(/\s+/).filter(Boolean).length >= 2 && then.split(/\s+/).filter(Boolean).length >= 2 && !questionClause(then) && !questionClause(iff)) {
      out.push({ if: iff, then });
    }
    if (consumed > 0) re.lastIndex = match.index + match[0].length + consumed;
  }
  return out;
}

/** Entities, premises, causes, constraints, conditionals, and unknowns taken from the words themselves. */
export function readInputStructure(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const clauses = raw.split(/\s*(?:[.;]|\bbut\b|\band\b|\bso\b)\s*/i).map((part) => part.trim()).filter((part) => part.length > 2);
  const entities = [];
  const seen = new Set();
  for (const match of raw.matchAll(/\b(?:the|a|an)\s+([a-z][a-z'-]{2,}(?:\s+[a-z][a-z'-]{2,})?)/gi)) {
    const name = match[1].toLowerCase();
    if (STOP_NOUN.has(name) || seen.has(name)) continue;
    seen.add(name);
    entities.push(name);
  }
  for (const match of raw.matchAll(/\b([A-Z][a-z]{2,})\b/g)) {
    const name = match[1];
    if (STOP_NOUN.has(name.toLowerCase()) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    entities.push(name);
  }
  const causes = [];
  for (const match of raw.matchAll(/\b(?:because|so that|due to)\s+([^.;]+)/gi)) causes.push(match[1].trim());
  for (const match of raw.matchAll(/\b([a-z][^,;.]{2,80})\s+(?:causes|cause|leads to)\s+([^.;]+)/gi)) causes.push(`${match[1].trim()} → ${match[2].trim()}`);
  const constraints = [...raw.matchAll(/\b(?:must|cannot|can't|only if|never|at most|at least)\b[^.;]*/gi)].map((match) => match[0].trim());
  const conditionals = readConditionals(raw);
  const unknowns = [...raw.matchAll(/\b(?:unknown|not known|we don't know|do not know)\b[^.;]*/gi)].map((match) => match[0].trim());
  const premises = clauses.filter((clause) => !/^(?:what|how|why|who|when|where|which|does|do|is|are)\b/i.test(clause) && !/\?\s*$/.test(clause));
  return { entities, premises, causes, constraints, conditionals, unknowns, hypothetical: /\b(if|suppose|assuming|assume|what if|imagine)\b/i.test(raw) };
}

export function questionAfterLead(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (readSyllogism(raw) || premiseClash(raw) || modusPonens(raw)) return null;
  const match = raw.match(/^(?:anyway|new topic|never mind|nevermind|what if|suppose|supposing|assuming|assume|imagine|if)\b[,:]?\s+(.+)$/i);
  if (!match) return null;
  const rest = match[1].trim();
  return hasAnswerableQuestion(rest) ? rest : null;
}

// Match only complete problems. The repeated unit or middle name must agree.
export function shortProblem(raw) {
  const groups = /^(?:i|we) (?:packed|have|bought) (\d{1,7}) (?:bags?|boxes|box|packs?|baskets?|crates?) with (\d{1,7}) ([a-z]+) each\. how many \3 (?:in total|altogether)\??$/i.exec(raw);
  if (groups) {
    const [, count, size, unit] = groups;
    return count + " × " + size + " = " + Number(count) * Number(size) + " " + unit + ".";
  }
  const order = /^if ([a-z]+) is (taller|shorter) than ([a-z]+) and \3 is \2 than ([a-z]+),? who is (?:the )?(tallest|shortest)\??$/i.exec(raw);
  if (!order) return null;
  const [, first, direction, middle, last, target] = order;
  if (new Set([first, middle, last].map(name => name.toLowerCase())).size !== 3) return null;
  const tallestFirst = direction.toLowerCase() === "taller";
  const answer = tallestFirst === (target.toLowerCase() === "tallest") ? first : last;
  return answer + " is the " + target.toLowerCase() + ".";
}
