// Native reasoning, step 1: read a question into intents and the sources it asks for.
//   "Compare what the Dhammapada and the Gita say about anger, and how does each say to overcome it?"
//   -> sources [Dhammapada, Gita]; intents [{ kind: compare, focus: anger }, { kind: how, focus: anger overcome }]
// Kinds: compare, agree, conflict, relate (X and Y), cause, define, how, ask.
// Returns null for anything that is not a reasoning question, so ordinary questions keep the
// existing core path untouched. Safety, medical, emergency, dose, plant, weather and arithmetic
// questions always return null: those stay core answers.
// Pure: no storage, no network, < 1 ms. Never on getMappedAction's path.
import { stem } from "../reasoning/bm25.js";
import { EXACT_REF, hasCompareCue, namedSources, refNearSource, topicOf } from "../reasoning/compare_sources.js";
import { scriptureContext } from "../scripture_guard.js";
import { isEmergency } from "../emergency_cue.js";
import { calculate } from "../calculator.js";
import { contentStems } from "./claims.js";

const SAFETY = /\b(?:bleed\w*|not breathing|unconscious|overdose|poison\w*|toxic|venom\w*|seiz\w*|chok\w*|heart attack|stroke|anaphyla\w*|sos|911|112|suicid\w*|mg|dose|dosage|medicat\w*|medicine|pills?|tablets?|wound\w*|fractur\w*|burns?|frostbite|hypotherm\w*|infect\w*|symptoms?|edible|eat (?:this|that|it)|safe to eat|mushroom\w*|berr(?:y|ies)|forecast|weather|storm|lightning|tornado|hurricane|flood\w*)\b/i;
const AGREE = /\b(?:agree\w*|agreement|consistent|in common|have in common|share[sd]?|same (?:view|thing|idea|teaching|point|lesson)|both (?:say|teach|hold|agree|warn|praise)|common ground|alike|similar\w*)\b/i;
const CONFLICT = /\b(?:disagree\w*|contradict\w*|conflict\w*|inconsisten\w*|at odds|in tension|tension|clash\w*|reconcil\w*)\b/i;
const CONTRAST = /\b(?:compar(?:e|es|ed|ing|ison)|contrast\w*|versus|vs\.?|side by side|differ(?:s|ed|ent|ence|ences)?|distinguish\w*|opposite\w*|oppos(?:e|ed|es|ing)|unlike)\b/i;
const RELATE = /\b(?:relat(?:e|ed|es|ion|ions|ionship)|connect(?:ed|ion|ions|s)?|link(?:ed|s)?|tied to|ties? (?:together|to)|bear on|bears on)\b/i;
const CAUSE = /\b(?:why|causes?|caused|leads? to|led to|results? in|because|effects? of|consequences?|what happens (?:if|when)|comes? from|arises? from|root of)\b/i;
const DEFINE = /^(?:what (?:is|are)|what does .{1,40} mean|define|meaning of|how (?:does|do) .{1,40} define)\b/i;
const HOW = /^(?:how (?:do|does|can|should|to|might)|what (?:should|can|must) (?:i|we|one|a person)|in what way)\b/i;
const LIBRARY = /\b(?:my (?:books|library|texts|sources|documents|manuals)|(?:the|these|all the|different|several|other) (?:books|texts|scriptures|sources|traditions|documents)(?: (?:on this phone|i have|you have|in (?:my|the) library))?|across (?:the |my |all |these |different |several )?(?:books|texts|library|sources|traditions|domains|fields)|in (?:my|the|your) library|on this phone|you have read|you've read)\b/i;
const ASK_START = /^(?:and\s+|also\s+|then\s+|but\s+)?(?:what|how|why|which|where|when|who|does|do|did|is|are|can|could|would|should|explain|compare|contrast|tell|show|list|describe|give|name|identify|summari[sz]e|find|quote|note|say)\b/i;
const FILLER = new Set(("compare comparing comparison contrast contrasting versus side both each text texts book books source sources say says said teach teaches teaching tell tells write writes mention mentions cover covers about regarding concerning please yehsa quote quotes passage passages line lines explain describe identify show list give find note agree agrees agreement disagree disagrees disagreement contradict contradicts contradiction contradictions conflict conflicts consistent inconsistent differ differs different difference differences similar similarity similarities common relate relates related relation relationship connection connections connect connected link linked view views idea ideas thing things way ways each other another library phone read think what how why which where when does do did is are can could would should whether there their them they it its this that these those across between among within same tension odds order well also just really anything something nothing everything anyone avoid avoiding overcome overcoming prevent stop handle deal achieve attain gain become get keep traditions tradition scriptures documents manuals domains fields treat treats treated regard regards approach approaches portray portrays depict depicts").split(" "));

const PLACE = /\b(?:chapter|ch\.?)\s+\d{1,3}(?:\s*,?\s*(?:paragraph|para|stanza|verse)\s+\d{1,3})?|\b\d{1,3}:\d{1,3}\b|\b(?:verse|paragraph|stanza)\s+\d{1,3}\b/i;

function clean(text) {
  return String(text || "").replace(/^(?:hey |ok(?:ay)? )?yehsa[,:]?\s+/i, "").replace(/\s+/g, " ").trim();
}

/** Clauses that each ask something: split at "?", at ", and how/why/what...", at ";". */
export function clausesOf(text) {
  const out = [];
  for (const sentence of clean(text).split(/(?<=\?)\s+|;\s+|\.\s+(?=[A-Z])/)) {
    const pieces = sentence.split(/,?\s+(?:and|also|then|but)\s+(?=(?:what|how|why|which|where|when|who|does|do|did|is|are|can|explain|compare|contrast|tell|show|list|describe|give|name|identify|note|say)\b)/i);
    for (const p of pieces) {
      const t = p.replace(/^[,\s]+|[,\s]+$/g, "").trim();
      if (t.length > 2) out.push(t);
    }
  }
  return out.length ? out : [clean(text)];
}

function kindOf(clause, multi) {
  if (CONFLICT.test(clause)) return "conflict";
  if (AGREE.test(clause)) return "agree";
  if (CONTRAST.test(clause) && multi) return "compare";
  if (RELATE.test(clause) && /\b(?:between|and|to|with)\b/i.test(clause)) return "relate";
  if (CAUSE.test(clause)) return "cause";
  if (HOW.test(clause)) return "how";
  if (DEFINE.test(clause)) return "define";
  return "ask";
}

function stripNames(text, sources) {
  let t = ` ${text} `;
  const aliases = sources.flatMap((s) => s.aliases || []).sort((a, b) => b.length - a.length);
  for (const a of aliases) t = t.replace(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig"), " ");
  return t;
}

/** The subject words of one clause (stems), source names and frame words removed. */
export function focusOf(clause, sources) {
  const text = stripNames(clause, sources).replace(EXACT_REF, " ").replace(/\b(?:chapter|verse|paragraph|stanza|page)\s+\d+\b|\b\d{1,3}:\d{1,3}\b/gi, " ");
  const words = text.toLowerCase().split(/[^a-z']+/).filter((w) => w && !FILLER.has(w) && !/^(?:the|a|an|of|on|in|to|and|or|for|with|from|by|as|at|into|than|then|me|my|i|you|your|we|our|us|he|she|his|her|him|one|any|all|more|most|less|least|very|so|such|not|no|nor)$/.test(w));
  const stems = [];
  for (const w of words) {
    const s = contentStems(w)[0];
    if (s && !stems.includes(s) && !FILLER.has(s)) stems.push(s);
  }
  return stems;
}

/** "between fear and courage", "how is fear related to courage" -> ["fear", "courage"] (stems), else null. */
export function pairOf(clause, sources) {
  const t = stripNames(clause, sources).replace(/\s+/g, " ");
  const m = /\bbetween\s+(?:the\s+)?([a-z][a-z' -]{1,40}?)\s+and\s+(?:the\s+)?([a-z][a-z' -]{1,40}?)(?:\s+(?:in|across|according|within|for|on)\b|[?.!,]|$)/i.exec(t)
    || /\b(?:how|in what way)\s+(?:is|are|does|do)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)\s+(?:related|connected|linked|tied)\s+(?:to|with)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)(?:\s+(?:in|across|according|within|for)\b|[?.!,]|$)/i.exec(t)
    || /\b(?:how|in what way)\s+(?:does|do)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)\s+(?:relate|connect|link)\s+(?:to|with)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)(?:\s+(?:in|across|according|within|for)\b|[?.!,]|$)/i.exec(t)
    || /\b(?:relates?|connects?|links?)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)\s+(?:and|to|with)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)(?:\s+(?:in|across|according|within|for)\b|[?.!,]|$)/i.exec(t)
    || /\b(?:are|is)\s+(?:the\s+)?([a-z][a-z'-]{2,30})\s+and\s+(?:the\s+)?([a-z][a-z'-]{2,30})\s+(?:related|connected|linked)\b/i.exec(t)
    || /\b(?:relationship|relation|connection|link)\s+of\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)\s+(?:to|with|and)\s+(?:the\s+)?([a-z][a-z' -]{1,30}?)(?:\s+(?:in|across|according|within|for)\b|[?.!,]|$)/i.exec(t);
  if (!m) return null;
  const a = focusOf(m[1], []);
  const b = focusOf(m[2], []);
  if (!a.length || !b.length || a[a.length - 1] === b[b.length - 1]) return null;
  return [a, b];
}

/** Questions that must stay with Yehsa's core answers (safety, medical, weather, numbers). */
export function coreOnly(text) {
  const q = String(text || "");
  return SAFETY.test(q) || isEmergency(q) || Boolean(calculate(q));
}

function resolve(raw, entries) {
  // A Bible book whose name is also an ordinary word ("Romans", "Acts", "Numbers") only with a
  // scripture cue or an exact place, not from "compare" alone ("what Wells writes about the Romans").
  const context = scriptureContext(raw) || EXACT_REF.test(raw);
  const named = namedSources(raw, { entries, includeAmbiguous: context });
  return context ? named : named.filter((s) => !s.ambiguous);
}

/**
 * { question, intents: [{ kind, text, focus, pair, sources }], sources, refs, scope, why } or null.
 * scope "named": only the named sources are read. scope "library": everything on the phone.
 */
export function planReasoning(text, { entries = [] } = {}) {
  const raw = clean(text);
  if (raw.length < 12 || raw.length > 600) return null;
  if (coreOnly(raw)) return null;
  const sources = resolve(raw, entries);
  const library = LIBRARY.test(raw);
  const clauses = clausesOf(raw);
  const multi = sources.length >= 2;
  const intents = [];
  for (const clause of clauses) {
    const own = resolve(clause, entries).filter((s) => sources.some((x) => x.id === s.id));
    const kind = kindOf(clause, multi || library);
    let focus = focusOf(clause, sources);
    const pair = kind === "relate" ? pairOf(clause, sources) : null;
    if (pair) focus = [...new Set([...pair[0], ...pair[1], ...focus])];
    // "and how do they differ?", "how does each say to overcome it?": about the last subject too.
    if (intents.length && (!focus.length || /\b(?:it|them|this|that|they|these|those|each|either)\b/i.test(clause))) {
      focus = [...new Set([...intents[intents.length - 1].focus, ...focus])];
    }
    let ids = (own.length ? own : sources).map((s) => s.id);
    // "how does that relate to what Wells writes": "that" is the previous part's source.
    if (intents.length && own.length && /\b(?:that|this|it|those|them)\b/i.test(clause) && /^(?:relate|compare|agree|conflict)$/.test(kind)) {
      ids = [...new Set([...intents[intents.length - 1].sources, ...ids])];
    }
    intents.push({ kind, text: clause, focus, pair, sources: ids });
  }
  // A clause that only names its sources ("Compare the Gita and the Tao") takes the subject of the next one.
  for (let i = 0; i < intents.length; i += 1) {
    if (!intents[i].focus.length) intents[i].focus = (intents.find((x) => x.focus.length)?.focus || []).slice();
  }
  const kinds = new Set(intents.map((i) => i.kind));
  const asked = intents.filter((i) => ASK_START.test(i.text) || i.kind !== "ask");
  const reasoningKind = kinds.has("compare") || kinds.has("agree") || kinds.has("conflict") || kinds.has("relate");
  let why = null;
  if (multi && (reasoningKind || hasCompareCue(raw) || asked.length >= 2)) why = "several named sources";
  else if ((kinds.has("agree") || kinds.has("conflict")) && (sources.length || library)) why = "agreement or conflict";
  else if (kinds.has("relate") && intents.some((i) => i.pair) && (sources.length || library || scriptureContext(raw))) why = "how two ideas relate";
  else if (asked.length >= 2 && (sources.length || library)) why = "several questions in one";
  else if (library && (reasoningKind || kinds.has("cause")) && intents.some((i) => i.focus.length)) why = "across the library";
  if (!why) return null;
  if (!intents.some((i) => i.focus.length) && !sources.some((s) => refNearSource(raw, s, sources.filter((o) => o !== s)))) return null;
  const refs = {};
  for (const s of sources) {
    const near = refNearSource(raw, s, sources.filter((o) => o !== s));
    const ref = near ? PLACE.exec(near)?.[0] : null;
    if (ref) refs[s.id] = ref.trim();
  }
  // One source and an exact place only: that is the exact-citation path, not reasoning.
  if (sources.length === 1 && refs[sources[0].id] && intents.length === 1) return null;
  return {
    question: raw,
    intents,
    sources,
    refs,
    scope: sources.length ? "named" : "library",
    why,
    topic: topicOf(raw, sources)
  };
}

export { stem };
