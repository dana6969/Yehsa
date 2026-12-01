// Native reasoning, step 3: read one evidence sentence into a small structured claim.
// Rule-based and deterministic. Nothing here writes words: it only labels what a sentence already
// says (its content words, negation and its scope, modality, quantifier, an if/then, a cause and
// effect, a definition) so align.js can compare sentences from different books.
// Pure: no storage, no network, no clock. Never on getMappedAction's path.
import { STOP, stem } from "../reasoning/bm25.js";

// Words that carry no subject of their own in these books (archaic function words included).
const EXTRA_STOP = new Set(("shalt hast doth dost art wilt canst unto thereof therein thereby whereof wherefore whereby yea nay lo behold "
  + "said saith says say spake also even yet still thus hence therefore every everything things thing men man one ones like unless "
  + "whoever whosoever whatsoever whatever wherever though although whilst amongst toward towards").split(" "));

export function contentStems(text) {
  const out = [];
  for (const raw of String(text || "").toLowerCase().split(/[^a-z']+/)) {
    const w = raw.replace(/'s$/, "").replace(/'/g, "");
    if (w.length < 3 || STOP.has(w) || EXTRA_STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

const NEGATOR = new Set(["not", "no", "never", "nor", "neither", "none", "nothing", "nought", "naught", "without", "cannot", "nowise", "nobody", "nowhere", "lest"]);
const PROHIBIT = /\b(?:do not|don't|thou shalt not|shalt not|shall not|must not|should not|let not|ought not|never|avoid|refrain from|beware of|beware|forbid\w*)\b/i;
const COMMAND = /\b(?:must|shall|shalt|should|ought to|let (?:him|her|them|us|the|a|every|each)|be sure to|always|it is (?:necessary|required|essential) to|requires?|need to|needs to)\b/i;
const PERMIT = /\b(?:may|is permitted|is allowed|can be)\b/i;
const ALL = /\b(?:all|every|each|always|whoever|whosoever|whatsoever|everyone|everything|any man|no one|none|never|nothing)\b/i;
const NONE = /\b(?:no one|none|never|nothing|no man|nobody|neither)\b/i;
const SOME = /\b(?:some|many|often|sometimes|most|few|several|usually|generally|may|can|might|perhaps)\b/i;

// Cause and effect cues. "X leads to Y", "Y comes from X", "because X", "X, therefore Y".
const FORWARD = /\b(?:[Ll]eads? to|led to|leadeth to|causes?|caused|causeth|results? in|resulted in|brings? (?:about|forth|on)|bringeth (?:forth|on)|brought (?:about|forth|on)|produces?|produced|begets?|begetteth|gives? rise to|breeds?)\b/; // case-sensitive: a capitalised "Causes" is a noun (the Kybalion)
const BACKWARD = /\b(?:comes? from|came from|springs? from|sprang from|arises? from|arose from|is born of|are born of|born of|proceeds? from|grows? from|stems? from|results? from|is due to|are due to|due to|because of|on account of|caused by)\b/i;
const BECAUSE = /\b(?:because|for this reason|for that reason)\b/i;
// Only a "therefore" that joins two clauses of this sentence ("X; therefore Y"), not one that points
// back to an earlier sentence ("The citizen was therefore poor").
const THEREFORE = /[,;:]\s*(?:and\s+)?(?:therefore|hence|consequently|so that)\b/i;
const FROM_COMES = /^\s*(?:and\s+)?from\s+([^,;]{2,60}?)\s+(?:comes?|come|springs?|arises?|grows?|proceeds?|is born|are born)\s+([^,;.]{2,80})/i;

// If/when ... then. "Whoever / he who / they that ..." reads as a condition too.
const IF = /^\s*(?:and\s+|but\s+)?(?:if|when|whenever|unless|once|as long as|whoever|whosoever|he who|he that|they who|they that|those who|one who|a man who|the man who)\b/i;

// "X is Y", "X means Y", "X is called Y", "by X is meant Y".
const DEFINE = /^\s*(?:the\s+)?([a-z][a-z'-]+(?:\s+[a-z][a-z'-]+){0,2}?)\s+(?:is|are|means|signifies|is called|are called|is named|is defined as|consists? (?:of|in))\s+((?:the|a|an)\s+)?(.{4,160})$/i;

function tokens(text) {
  return String(text || "").toLowerCase().replace(/n't\b/g, " not").split(/[^a-z']+/).filter(Boolean);
}

/** The stems a negator governs: the next four content words after "not", "no", "never"... (to a comma). */
function negationScope(text) {
  const scope = new Set();
  const parts = String(text || "").toLowerCase().replace(/n't\b/g, " not").split(/[,;:.!?]/);
  for (const part of parts) {
    const words = part.split(/[^a-z']+/).filter(Boolean);
    for (let i = 0; i < words.length; i += 1) {
      if (!NEGATOR.has(words[i])) continue;
      let taken = 0;
      for (let j = i + 1; j < words.length && taken < 4; j += 1) {
        const w = words[j];
        if (NEGATOR.has(w)) break;
        if (w.length < 3 || STOP.has(w) || EXTRA_STOP.has(w)) continue;
        scope.add(stem(w));
        taken += 1;
      }
    }
  }
  return scope;
}

function span(text) {
  return String(text || "").replace(/^[\s,;:]+|[\s,;:.!?]+$/g, "").trim();
}

// "When pride cometh, then cometh shame", "by pride cometh contention": archaic cause and effect.
const WHEN_THEN = /\bwhen\s+([^,;]{2,50}?)\s+(?:cometh|comes|arises|ariseth),?\s+then\s+(?:cometh|comes|ariseth|arises)\s+([^,;:.]{2,60})/i;
const BY_COMETH = /\b(?:by|of|out of)\s+([^,;]{2,40}?)\s+(?:cometh|comes|ariseth|springeth)\s+([^,;:.]{2,60})/i;

function causeOf(text) {
  const t = String(text || "");
  const wt = WHEN_THEN.exec(t) || BY_COMETH.exec(t);
  if (wt && contentStems(wt[1]).length && contentStems(wt[2]).length) return { cause: span(wt[1]), effect: span(wt[2]), cue: "cometh" };
  const fc = FROM_COMES.exec(t);
  if (fc) return { cause: span(fc[1]), effect: span(fc[2]), cue: "from ... comes" };
  let m = BACKWARD.exec(t);
  if (m) {
    const effect = span(t.slice(0, m.index));
    const cause = span(t.slice(m.index + m[0].length).split(/[;.!?]/)[0]);
    if (effect && cause) return { cause, effect, cue: m[0].toLowerCase() };
  }
  m = BECAUSE.exec(t);
  if (m && m.index > 8) {
    const effect = span(t.slice(0, m.index));
    const cause = span(t.slice(m.index + m[0].length).split(/[;.!?]/)[0]);
    if (effect && cause) return { cause, effect, cue: m[0].toLowerCase() };
  }
  m = THEREFORE.exec(t);
  if (m && m.index > 8) {
    const cause = span(t.slice(0, m.index));
    const effect = span(t.slice(m.index + m[0].length).split(/[;.!?]/)[0]);
    if (effect && cause) return { cause, effect, cue: m[0].toLowerCase() };
  }
  m = FORWARD.exec(t);
  if (m && m.index > 3 && !/\b(?:the|of|its|their|his|a)\s*$/i.test(t.slice(0, m.index))) {
    const cause = span(t.slice(0, m.index));
    const effect = span(t.slice(m.index + m[0].length).split(/[;.!?]/)[0]);
    if (effect && cause && contentStems(cause).length && contentStems(effect).length) return { cause, effect, cue: m[0].toLowerCase() };
  }
  return null;
}

function conditionOf(text) {
  const t = String(text || "");
  if (!IF.test(t)) return null;
  const cut = t.search(/,\s*(?:then\s+)?|\s+(?:then|shall|will|is|are|becomes?|finds?|attains?|goes|obtains?)\s+/i);
  if (cut < 6) return null;
  const head = span(t.slice(0, cut));
  const rest = span(t.slice(cut).replace(/^,\s*(?:then\s+)?/i, ""));
  return head && rest ? { if: head, then: rest } : null;
}

function definitionOf(text) {
  const m = DEFINE.exec(String(text || "").split(/[;:]/)[0]);
  if (!m) return null;
  const term = m[1].trim();
  if (term.split(/\s+/).length > 4 || /^(?:it|this|that|he|she|they|there|which|who|what|here)$/i.test(term)) return null;
  // "For self is ...", "And he is ...": a sentence that starts mid-thought is not a definition.
  if (/^(?:for|and|but|if|when|then|so|yet|now|therefore|thus|or|nor|as|because|while|with|in|on|at|by|to|of)\b/i.test(term)) return null;
  // "X include are discussed", "X is used": a verb in the term, or a passive after it, is not "X is Y".
  if (/\b(?:include|includes|including|has|have|had|was|were|will|shall|can|may|must|should|would|could|do|does|did)\b/i.test(term)) return null;
  const is = span(m[3]);
  if (/^(?:\w+ed|being|been|done|made|used|given|seen|known|found|shown)\b/i.test(is)) return null;
  return { term, is };
}

/** One sentence -> claim. */
export function readClaim(text) {
  const t = String(text || "");
  const stems = contentStems(t);
  const toks = tokens(t);
  const neg = toks.some((w) => NEGATOR.has(w));
  let modality = "statement";
  if (/\?\s*$/.test(t)) modality = "question";
  else if (PROHIBIT.test(t)) modality = "prohibition";
  else if (COMMAND.test(t)) modality = "command";
  else if (PERMIT.test(t)) modality = "permission";
  let quant = null;
  if (NONE.test(t)) quant = "none";
  else if (ALL.test(t)) quant = "all";
  else if (SOME.test(t)) quant = "some";
  return {
    text: t,
    stems,
    set: new Set(stems),
    neg,
    negScope: negationScope(t),
    modality,
    quant,
    cause: causeOf(t),
    cond: conditionOf(t),
    def: definitionOf(t)
  };
}

/** Whether a stem is affirmed (+1), negated (-1) or absent (0) in a claim. */
export function polarityOf(claim, s) {
  if (!claim?.set?.has(s)) return 0;
  return claim.negScope.has(s) ? -1 : 1;
}

/** The shortest verbatim piece holding both words (<= maxWords), or null. */
export function phraseBetween(text, a, b, maxWords = 12) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const at = (s) => words.map((w, i) => [i, w.toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "")]).filter(([, w]) => w && stem(w) === s).map(([i]) => i);
  const A = at(a);
  const B = at(b);
  let best = null;
  for (const i of A) for (const j of B) {
    const lo = Math.min(i, j);
    const hi = Math.max(i, j);
    if (hi - lo + 1 <= maxWords && (!best || hi - lo < best[1] - best[0])) best = [lo, hi];
  }
  if (!best) return null;
  // A word of context either side when it fits ("by works was faith made perfect").
  let [lo, hi] = best;
  if (hi - lo + 1 < maxWords && lo > 0 && !/[.;:!?]$/.test(words[lo - 1])) lo -= 1;
  for (let k = 0; k < 2 && hi - lo + 1 < maxWords && hi < words.length - 1 && !/[.;:!?,]$/.test(words[hi]); k += 1) hi += 1;
  return words.slice(lo, hi + 1).join(" ").replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "");
}

// "X is the beginning of Y", "X is the root of Y": a stated relation.
const REL_OF = /\b(?:is|are|was|be|becomes?)\s+(?:the\s+)?(beginning|root|source|end|fruit|mother|father|path|way|gate|door|cause|enemy|friend|foundation|crown|seed|first|chief|instruction|opposite|fulfilling|fulfilment|key|sign|price|reward|wages)\s+of\b/i;

/** { rel, before, after } when the sentence states "A is the <rel> of B". */
export function statedRelation(text) {
  const m = REL_OF.exec(String(text || ""));
  if (!m) return null;
  return { rel: m[1].toLowerCase(), before: String(text).slice(0, m.index), after: String(text).slice(m.index + m[0].length) };
}

/** A short verbatim piece of the sentence around a word (for quoting in the analysis), <= maxWords. */
export function phraseAround(text, s, maxWords = 9) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  let at = -1;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i].toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "");
    if (w && stem(w) === s) {
      at = i;
      break;
    }
  }
  if (at < 0) return null;
  let a = Math.max(0, at - Math.floor((maxWords - 1) / 2));
  let b = Math.min(words.length, a + maxWords);
  a = Math.max(0, b - maxWords);
  // Stay inside the clause the word is in.
  for (let i = at - 1; i >= a; i -= 1) if (/[,;:.!?]$/.test(words[i])) { a = i + 1; break; }
  for (let i = at; i < b; i += 1) if (/[,;:.!?]$/.test(words[i])) { b = i + 1; break; }
  return words.slice(a, b).join(" ").replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9'.!?]+$/g, "").replace(/[,;:]$/, "");
}
