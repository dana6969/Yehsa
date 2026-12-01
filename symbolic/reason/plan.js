// Native reasoning, step 1: read a question into intents and the sources it asks for.
//   "Compare what the Dhammapada and the Gita say about anger, and how does each say to overcome it?"
//   -> sources [Dhammapada, Gita]; intents [{ kind: compare, focus: anger }, { kind: how, focus: anger overcome }]
// Kinds: compare, agree, conflict, relate (X and Y), cause, define, how, ask.
// nr2: every Bible book is a source; works the library does not hold are listed in plan.absent; a book
// named only by a quoted line becomes a "quote:k" source found later by searching the text; people who
// speak in a book ("Arjuna", "Jesus") point at it; every exact place (ranges, two places, a Constitution
// part inside a two-book question) is bound to its own book and its own clause (intent.refs); one clause
// that gives each source its own subject ("what A says about X and what B says about Y") keeps them apart
// (intent.focusBy); a later clause that answers or reverses an earlier one ("and what does Jesus say
// instead?") is compared with it (intent.against).
// Returns null for anything that is not a reasoning question, so ordinary questions keep the existing
// core path untouched. Safety, medical, emergency, dose, plant, weather and arithmetic questions always
// return null: those stay core answers. Pure: no storage, no network, < 1 ms. Never on getMappedAction's path.
import { stem } from "../reasoning/bm25.js";
import { EXACT_REF, hasCompareCue, namedSources, topicOf } from "../reasoning/compare_sources.js";
import { scriptureContext } from "../scripture_guard.js";
import { isEmergency } from "../emergency_cue.js";
import { calculate } from "../calculator.js";
import { parseExactRefs } from "../library/exact_ref.js";
import { matchTitle, sameNameDocs } from "../library/library.js";
import { parseSectionRef } from "../docs/section_ref.js";
import { contentStems } from "./claims.js";
import { BIBLE_NAMES, WHICH_BOOK, absentNames, authorsIn, bibleBooksIn, quotedLines, speakersIn, withSectionRefs } from "./names.js";

const SAFETY = /\b(?:bleed\w*|not breathing|unconscious|overdose|poison\w*|toxic|venom\w*|seiz\w*|chok\w*|heart attack|stroke|anaphyla\w*|sos|911|112|suicid\w*|mg|dose|dosage|medicat\w*|medicine|pills?|tablets?|wound\w*|fractur\w*|burns?|frostbite|hypotherm\w*|infect\w*|symptoms?|edible|eat (?:this|that|it)|safe to eat|mushroom\w*|berr(?:y|ies)|forecast|weather|storm|lightning|tornado|hurricane|flood\w*)\b/i;
const AGREE = /\b(?:agree\w*|agreement|consistent|in common|have in common|share[sd]?|same (?:view|thing|idea|teaching|point|lesson)|both (?:say|teach|hold|agree|warn|praise)|common ground|alike|similar\w*|echo\w*|support\w*)\b/i;
const CONFLICT = /\b(?:disagree\w*|contradict\w*|conflict\w*|inconsisten\w*|at odds|in tension|tension|clash\w*|reconcil\w*|revers\w*|overturn\w*|instead|replace[sd]?|chang(?:e|es|ed) (?:the|that|this|it)|opposite (?:view|position|side)s?|oppos(?:e|es|ed) (?:it|this|that|him|her))\b/i;
const ANSWERS = /\b(?:answer\w*|respond\w*|repl(?:y|ies|ied)|rebut\w*|object\w*|counter\w*|instead|revers\w*|in response)\b/i;
const CONTRAST = /\b(?:compar(?:e|es|ed|ing|ison)|contrast\w*|versus|vs\.?|side by side|differ(?:s|ed|ent|ence|ences)?|distinguish\w*|opposite\w*|oppos(?:e|ed|es|ing)|unlike)\b/i;
const RELATE = /\b(?:relat(?:e|ed|es|ion|ions|ionship)|connect(?:ed|ion|ions|s)?|link(?:ed|s)?|tied to|ties? (?:together|to)|bear on|bears on)\b/i;
const CAUSE = /\b(?:why|causes?|caused|leads? to|led to|results? in|because|effects? of|consequences?|what happens (?:if|when)|comes? from|arises? from|root of)\b/i;
const DEFINE = /^(?:what (?:is|are)|what does .{1,40} mean|define|meaning of|how (?:does|do) .{1,40} define)\b/i;
const HOW = /^(?:how (?:do|does|can|should|to|might)|what (?:should|can|must) (?:i|we|one|a person)|in what way)\b/i;
const LIBRARY = /\b(?:my (?:books|library|texts|sources|documents|manuals)|(?:the|these|all the|different|several|other) (?:books|texts|scriptures|sources|traditions|documents)(?: (?:on this phone|i have|you have|in (?:my|the) library))?|across (?:the |my |all |these |different |several )?(?:books|texts|library|sources|traditions|domains|fields)|in (?:my|the|your) library|on this phone|you have read|you've read|of my books|any of (?:my|the) books)\b/i;
const QWORD = /\b(?:what|how|why|which|where|when|who|whom|does|do|did|is|are|can|could|would|should|explain|compare|contrast|describe|list|name|identify|quote|tell)\b/i;
const ASK_START = /^(?:and\s+|also\s+|then\s+|but\s+)?(?:(?:in|according to|within|for|from)\s+[^,]{2,60},\s*)?(?:what|how|why|which|where|when|who|does|do|did|is|are|can|could|would|should|explain|compare|contrast|tell|show|list|describe|give|name|identify|summari[sz]e|find|quote|note|say)\b/i;
const FILLER = new Set(("epistle epistles gospel gospels letter happened happen happens around make made call calls called also anything similar compare comparing comparison contrast contrasting versus side both each text texts book books source sources say says said teach teaches teaching tell tells write writes wrote mention mentions cover covers about regarding concerning please yehsa quote quotes passage passages line lines explain explains describe describes identify show list give find note agree agrees agreement disagree disagrees disagreement contradict contradicts contradiction contradictions conflict conflicts consistent inconsistent differ differs different difference differences similar similarity similarities common relate relates related relation relationship connection connections connect connected link linked view views idea ideas thing things way ways each other another library phone read think what how why which where when does do did is are can could would should whether there their them they it its this that these those across between among within same tension odds order well also just really anything something nothing everything anyone avoid avoiding overcome overcoming prevent stop handle deal achieve attain gain become get keep traditions tradition scriptures documents manuals domains fields treat treats treated regard regards approach approaches portray portrays depict depicts instead answer answers answered respond responds reply replies reverse reverses reversed reversing according anything else teaching teachings view position positions stance claim claims hold holds argue argues mean means meaning talk talks talked talking speak speaks spoke kind kinds sort sorts type types goeth cometh saith hath doth unto thee thou thy thine ye shalt wilt art").split(" "));
// Broad words that are a subject only when nothing else is asked ("what kind of powers" -> the book's own word).
const GENERIC = new Set(["power", "use", "part", "word", "thought", "say"]);
const MINOR = /^(?:the|a|an|of|on|in|to|and|or|for|with|from|by|as|at|into|than|then|me|my|i|you|your|we|our|us|he|she|his|her|him|one|any|all|more|most|less|least|very|so|such|not|no|nor|cannot|can't|never|whose|own|other|others)$/;
const WEAK = new Set(["time", "day", "ever", "always", "thing", "way", "old", "rule", "everi", "manner"]);
const isFiller = (w) => FILLER.has(w) || FILLER.has(w.replace(/(?:ing|ed|es|s)$/, "")) || FILLER.has(w.replace(/(?:ing|ed)$/, "e"));
const PLACE = /\b(?:chapter|ch\.?)\s+\d{1,3}(?:\s*,?\s*(?:paragraph|para|stanza|verse)\s+\d{1,3})?|\b\d{1,3}:\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b|\b(?:verse|paragraph|stanza)\s+\d{1,3}\b/i;
// Manual and form numbers ("ATP 4-02.11", "FM 21-76") are names, never chapter:verse places.
const MANUAL_NO = /\b(?:ATP|FM|TC|TM|AR|DA|ADP|ADRP|GTA|MCRP|MCWP|NAVEDTRA|AFH|AFMAN|JP)\s*\d{1,3}(?:[-–.]\d{1,3}){1,3}(?:\.\d+)?\b/gi;
const EXACT_ID = { tao: "book:tao", gita: "book:gita", dhammapada: "book:dhammapada", kybalion: "book:kybalion" };
const CONSTITUTION_ID = "book:us-constitution";

function clean(text) {
  return String(text || "").replace(/^(?:hey |ok(?:ay)? )?yehsa[,:]?\s+/i, "").replace(/\s+/g, " ").trim();
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const maskManuals = (t) => String(t || "").replace(MANUAL_NO, (m) => m.replace(/[0-9.:–-]/g, "#"));

/** Clauses that each ask something: split at "?", at ", and how/why/what...", at ";". */
export function clausesOf(text) {
  const out = [];
  const t = clean(text);
  // A quoted line is never split inside.
  const shield = [];
  const safe = t.replace(/(["“'‘])([^"”'’]{6,240})(["”'’])/g, (m) => {
    shield.push(m);
    return `\u0001${shield.length - 1}\u0001`;
  });
  for (const sentence of safe.split(/(?<=\?)\s+|;\s+|\.\s+(?=[A-Z])/)) {
    const pieces = sentence.split(/,?\s+(?:and|also|then|but|while|whereas)\s+(?=(?:what|how|why|which|where|when|who|does|do|did|is|are|can|could|would|explain|compare|contrast|tell|show|list|describe|give|name|identify|note|say)\b)/i);
    for (const p of pieces) {
      const r = p.replace(/\u0001(\d+)\u0001/g, (_, i) => shield[Number(i)]).replace(/^[,\s]+|[,\s]+$/g, "").trim();
      if (r.length > 2) out.push(r);
    }
  }
  return out.length ? out : [t];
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
  for (const a of aliases) t = t.replace(new RegExp(`\\b${esc(a)}\\b`, "ig"), " ");
  return t;
}

/**
 * v5: the subject of one clause as the user wrote it ("how to turn away wrath", "worrying about
 * tomorrow"): source names, places and the question frame ("what does X say about") removed. Read for
 * that part's own meaning vector (retrieval of the passage that answers it) and shown in "couldn't
 * find" lines as written.
 */
export function subjectText(clause, sources, extraNames = []) {
  let t = stripNames(clause, sources);
  for (const n of extraNames) if (n) t = t.replace(new RegExp(`\\b${esc(n)}(?:['’]s)?\\b`, "ig"), " ");
  t = maskManuals(t).replace(MANUAL_NO, " ").replace(/#+(?:\s*#+)*/g, " ").replace(EXACT_REF, " ")
    .replace(/\b(?:chapter|chapters|verse|verses|paragraph|stanza|page|article|section|amendment)\s+[\divxlc]+(?:\s*[-–]\s*\d+)?\b|\b\d{1,3}(?::\d{1,3}(?:\s*[-–]\s*\d{1,3})?)?\b/gi, " ")
    .replace(/["“”‘’]/g, " ").replace(/\s+/g, " ").trim();
  const frame = /^(?:(?:and|but|so|also|then)\s+)?(?:(?:which|what)\s+(?:of\s+)?(?:my\s+|the\s+|these\s+)?(?:books?|texts?|sources?|documents?)\s+(?:in\s+my\s+library\s+)?(?:explains?|says?|talks?\s+about|mentions?|describes?|covers?|teach(?:es)?|tells?(?:\s+me)?)\s+(?:about\s+)?|(?:what|how|why|where|when|who|which|does|do|did|is|are|can|could|would|will|should)\b[^?]*?\b(?:say|says|said|teach|teaches|tell|tells|write|writes|mean|means|speak|speaks|think|thinks|agree|agrees|disagree|compare)\b\s*(?:anything\s+)?(?:about|on|of|regarding|concerning|with|that)?\s*|(?:in|according to|per)\b[^,]*,\s*(?:what|how)\s+(?:is|are|does|do)\s+(?:said|it say|they say)?\s*(?:about|on|of)?\s*|(?:compare|contrast)\s+(?:the\s+)?(?:and\s+)?(?:on|about)?\s*)/i;
  // v6: what is left of "compare A and the B on X" once the names are gone ("and the on X") is the frame too.
  t = t.replace(/^(?:in|according to|per|from)?[\s,;:]+/i, "").replace(/^(?:is|are|was|were|does|do|did)\s+(?=\w)/i, "");
  t = t.replace(frame, "").replace(/^(?:(?:and|with|to|versus|vs\.?|the|on|about|regarding|of|compare|contrast|agree|agrees|disagree|disagrees|say|says|teach|teaches)\s+)*(?:on|about|regarding)\s+/i, "").replace(/^(?:the|and|of|on|about|in|a|an)\s+(?=\S)/i, (m) => (/^(?:the|a|an)\s/i.test(m) ? m : "")).replace(/\s*\b(?:according to|in|of|from)(?:\s+(?:the|my))?\s*[?.!]*$/i, "").replace(/[?.!,;:\s]+$/g, "").trim();
  return t.length >= 3 ? t : "";
}

/** The subject words of one clause (stems), source names and frame words removed. */
export function focusOf(clause, sources, extraNames = []) {
  let text = stripNames(clause, sources);
  for (const n of extraNames) text = text.replace(new RegExp(`\\b${esc(n)}(?:['’]s)?\\b`, "ig"), " ");
  text = maskManuals(text).replace(EXACT_REF, " ").replace(/\b(?:chapter|chapters|verse|verses|paragraph|stanza|page|article|section|amendment)\s+[\divxlc]+(?:\s*[-–]\s*\d+)?\b|\b\d{1,3}:\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b|#+/gi, " ")
    .replace(/\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\s+amendment\b/gi, " ")
    // "how long ... serves" asks for a term, not for the word "long"
    .replace(/\bhow long\b/gi, " term ");
  const words = text.toLowerCase().split(/[^a-z']+/).filter((w) => w && !isFiller(w) && !MINOR.test(w));
  const stems = [];
  for (const w of words) {
    const s = contentStems(w)[0];
    if (s && !stems.includes(s) && !FILLER.has(s)) stems.push(s);
  }
  // v6: a frame word that is the subject itself, after "on" / "about" ("on speaking and silence").
  const tail = /\b(?:on|about|regarding|concerning)\s+(.+)$/i.exec(String(clause || ""))?.[1] || "";
  for (const w of tail.toLowerCase().split(/[^a-z']+/)) {
    if (!/^(?:speak|speaking|speech|talk|talking|words?|teaching|teachings|saying|sayings|silence)$/.test(w)) continue;
    const s = contentStems(w)[0] || w;
    if (!stems.includes(s)) stems.unshift(s);
  }
  // Words of time and quantity ("at any time", "every day") are not the subject when there is one.
  const real = stems.filter((x) => !WEAK.has(x));
  const kept = real.length >= 2 ? real : stems;
  const specific = kept.filter((x) => !GENERIC.has(x));
  return specific.length ? specific : kept;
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
  const named = namedSources(raw, { entries, includeAmbiguous: context }).filter((s) => !String(s.id).startsWith("scripture:"));
  const ok = context ? named : named.filter((s) => !s.ambiguous);
  return ok;
}

function firstAt(text, source) {
  let best = -1;
  for (const a of source.aliases || []) {
    const m = new RegExp(`\\b${esc(a)}\\b`, "i").exec(text);
    if (m && (best < 0 || m.index < best)) best = m.index;
  }
  return best;
}

function mentions(text, source) {
  return firstAt(text, source) >= 0;
}


/** Alternatives in an either/or question: "are we meant to P or Q?" -> [P, Q] or null. */
export function eitherOptions(text) {
  const raw = String(text || "").replace(/[?.!]+$/g, "").trim();
  const cue = /\b(?:are we(?: meant)? to|should we|shall we|are we to|is it|is that|is there|do they point to|does (?:that|this|it) mean(?: we should)?|which is it,|whether(?: we should)?|is the (?:path|teaching|universe|way)|is (?!never\b|not\b|only\b))/gi;
  let start = -1;
  for (const m of raw.matchAll(cue)) start = m.index;
  const tail = start >= 0 ? raw.slice(start) : raw;
  let body = tail.replace(/^(?:are we(?: meant)? to|should we(?: be)?|shall we|are we to|is it|is that|is there|do they point to|does (?:that|this|it) mean(?: we should)?|which is it,|whether(?: we should)?|is the (?:path|teaching|universe|way)|is)\s+/i, "").trim();
  // "is pride a virtue or a danger" -> "a virtue or a danger"
  body = body.replace(/^(?:[\w']+\s+)(?=(?:a|an|the)\s+\w+\s+or\s+(?:a|an|the)\s+)/i, "");
  const bits = body.split(/\s+or\s+(?:to\s+|with\s+|in\s+|being\s+)?/i).map((x) => x.replace(/^(?:to|with|in|a|an|the)\s+/i, "").replace(/[?,;:]+$/g, "").trim()).filter((x) => x.split(/\s+/).length >= 1 && x.length >= 2);
  if (bits.length < 2) return null;
  const left = bits[bits.length - 2];
  const right = bits[bits.length - 1];
  if (left.split(/\s+/).length > 14 || right.split(/\s+/).length > 14) return null;
  if (left.toLowerCase() === right.toLowerCase()) return null;
  return [left, right];
}

const TEACH_VERB = /\b(?:teaches?|says?|said|holds?|shows?|tells?\s+us(?:\s+to)?|asks\s+us(?:\s+to)?|warns?(?:\s+against|\s+of)?|urges?|calls\s+for|points?\s+to|describes?|presents?|offers?|speaks?\s+(?:of|about)|praises?)\b/i;

/**
 * "If A teaches X, B teaches Y, … is it P or Q?": per-source themes and the two alternatives.
 * Generic: any library sources, any either/or. A shared "A and B both teach X" assigns X to both.
 */

function themeFocus(theme, sources) {
  const f = focusOf(theme, sources, []);
  const light = /^(?:that|this|they|them|their|with|from|into|have|has|had|been|were|was|are|for|the|and|our|own|one|ones|should|would|could|must|does|did|not|but|over|never|also|than|then|very)$/i;
  const extra = [];
  for (const w of String(theme || "").toLowerCase().split(/[^a-z']+/)) {
    if (w.length < 3 || light.test(w)) continue;
    extra.push(contentStems(w)[0] || w);
  }
  return [...new Set([...f, ...extra])].slice(0, 8);
}

export function premiseThemes(text, sources) {
  const raw = String(text || "");
  const choice = eitherOptions(raw);
  const listed = (sources || []).map((s) => ({ s, at: firstAt(raw, s) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  const both = raw.match(/\bboth\s+(?:teach|say|hold|speak)(?:es|s)?(?:\s+(?:of|about|on))?\s+(.+?)(?:,\s*(?:are|is|should|do|does|which|whether)|$)/i);
  const qAt = raw.search(/,\s*(?:then\s+)?(?:are we|is it|is that|is there|is (?:strength|pride|mind|the|lasting|wanting|humility)|should we|shall we|are we to|do they point|does (?:that|this|it)|which(?: is it)?|whether\b)/i);
  const focusBy = {};
  const themeOf = {};
  if (both && listed.length >= 2) {
    const theme = both[1].replace(/[?!,;.\s]+$/g, "").replace(/(?:[,;\s]+(?:and|or|the|a|an))+$/i, "").replace(/^[\s,]*?(?:about|on|regarding|concerning)\s+/i, "").trim();
    const f = themeFocus(theme, sources);
    for (const x of listed) {
      if (f.length) focusBy[x.s.id] = f;
      themeOf[x.s.id] = theme;
    }
  } else if (listed.length >= 1) {
    for (let i = 0; i < listed.length; i += 1) {
      const end = i + 1 < listed.length ? listed[i + 1].at : (qAt >= listed[i].at ? qAt : raw.length);
      const seg = raw.slice(listed[i].at, end);
      const m = TEACH_VERB.exec(seg);
      if (!m) continue;
      let theme = seg.slice(m.index + m[0].length).replace(/^(?:\s*(?:us(?:\s+to)?|that(?:\s+we|\s+one|\s+the|\s+a|\s+an)?|one)\s+)/i, " ").replace(/[,\s]+$/g, "").replace(/^\s+/, "").trim();
      if (/^the same\b/i.test(theme) && i) {
        const prev = themeOf[listed[i - 1].s.id];
        if (prev) theme = prev;
      }
      theme = theme.replace(/(?:[,;\s]+(?:and|or|the|a|an))+$/i, "").replace(/^[\s,]*?(?:about|on|regarding|concerning)\s+/i, "").replace(/[?!.]+$/g, "").trim();
      if (!theme || theme.split(/\s+/).length > 16) continue;
      const f = themeFocus(theme, sources);
      if (f.length) focusBy[listed[i].s.id] = f;
      themeOf[listed[i].s.id] = theme;
    }
  }
  const ready = Object.keys(focusBy).length >= 1 && (listed.length >= 2 || choice);
  return { focusBy: ready ? focusBy : null, themeOf: ready || choice ? (Object.keys(themeOf).length ? themeOf : null) : null, choice };
}

/** Exact places in one clause, each bound to its own book: [{ sourceId, ref }]. */
const BOOK_WORD = { tao: /\b(?:tao|laozi|lao[\s-]?tzu)\b/i, gita: /\b(?:gita|bhagavad)\b/i, dhammapada: /\bdhammapada\b/i, kybalion: /\bkybalion\b/i };
function ownsRef(text, r) {
  const rx = BOOK_WORD[r.book];
  if (!rx) return true;
  const nums = [...text.matchAll(new RegExp(`\\b${r.chapter}\\b(?:\\s*[:.]\\s*${r.n ?? ""})?`, "g"))];
  if (!nums.length) return true;
  // Every Bible book name and this book's name, by position.
  const names = [];
  for (const m of text.matchAll(new RegExp(rx.source, "gi"))) names.push({ at: m.index, own: true });
  for (const b of BIBLE_NAMES) for (const w of b.words) for (const m of text.matchAll(new RegExp(`\\b${esc(w)}\\b`, "gi"))) names.push({ at: m.index, own: false });
  return nums.some((n) => {
    const before = names.filter((x) => x.at < n.index).sort((a, b) => b.at - a.at)[0];
    const after = names.filter((x) => x.at > n.index).sort((a, b) => a.at - b.at)[0];
    if (before && !before.own && n.index - before.at < 30) return false;
    return Boolean(before?.own || after?.own && /^\s*(?:of|in)\s+(?:the\s+)?$/i.test(text.slice(n.index + n[0].length, after.at)));
  });
}

function refsIn(clause, sources, addSource) {
  const masked = maskManuals(clause);
  const out = [];
  const push = (sourceId, ref) => {
    if (!out.some((o) => o.sourceId === sourceId && JSON.stringify(o.ref) === JSON.stringify(ref))) out.push({ sourceId, ref });
  };
  const idOf = (r) => {
    if (r.book === "kjv") {
      const b = BIBLE_NAMES[r.kjvBook];
      if (!b) return null;
      addSource(b);
      return b.id;
    }
    return EXACT_ID[r.book] || null;
  };
  // A place belongs to the book named just before it: "Proverbs 16:18 and the Tao Te Ching" gives
  // Proverbs 16:18, never Tao 16.18.
  const found = parseExactRefs(masked).filter((r) => r.book === "kjv" || ownsRef(masked, r));
  for (const r of found) {
    const id = idOf(r);
    if (id) push(id, { book: r.book, kjvBook: r.kjvBook, chapter: r.chapter, unit: r.unit, n: r.n, to: r.to || null });
  }
  // "Romans 13", "Matthew 5": a Bible chapter with no verse (exact_ref reads these for Psalms only).
  for (const b of BIBLE_NAMES) {
    for (const w of b.words) {
      const head = b.numbered ? `(?:${b.name[0]}|${["", "I", "II", "III"][Number(b.name[0])]}|${["", "First", "Second", "Third"][Number(b.name[0])]})\\s+` : "";
      const rx = new RegExp(`(?:^|[^A-Za-z0-9])${head}${esc(w)}\\s+(?:chapter\\s+)?(\\d{1,3})\\b(?!\\s*[:.]\\s*\\d)`, "gi");
      for (const m of masked.matchAll(rx)) {
        if (b.numbered === false && /\d\s*$/.test(masked.slice(0, m.index + 1).trim()) && /^\s*\d/.test(m[0])) continue;
        if (found.some((r) => r.book === "kjv" && r.kjvBook === BIBLE_NAMES.indexOf(b) && r.chapter === Number(m[1]))) continue;
        addSource(b);
        push(b.id, { book: "kjv", kjvBook: BIBLE_NAMES.indexOf(b), chapter: Number(m[1]), unit: null, n: null, to: null });
      }
    }
  }
  // "chapter 8 and chapter 78", "Proverbs 16:18 and 29:23": a second place with no book of its own
  // belongs to the book just before it.
  const cont = /\b(?:(?:chapter|ch\.?)\s+(\d{1,3})|(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?)\s*(?:,|and|&)\s*(?:(?:chapter|ch\.?)\s+(\d{1,3})|(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?)(?!\s*[:.]?\d)(?!\s+(?:of\s+)?(?:the\s+)?[A-Z][a-z])/g;
  for (const m of masked.matchAll(cont)) {
    const firstChapter = Number(m[1] || m[2]);
    const firstVerse = m[3] ? Number(m[3]) : null;
    const prev = out.find((o) => o.ref.chapter === firstChapter && (firstVerse == null || o.ref.n === firstVerse));
    if (!prev) continue;
    const chapter = Number(m[5] || m[6]);
    const n = m[7] ? Number(m[7]) : null;
    push(prev.sourceId, { ...prev.ref, chapter, unit: n ? (prev.ref.unit || "verse") : null, n, to: m[8] ? Number(m[8]) : null });
  }
  // A part of the Constitution ("the First Amendment", "Article 1 Section 8") as an exact place, only
  // with an article, amendment or preamble: a "chapter" next to a Bible book is never a Constitution part.
  if (/\b(?:constitution|amendment|article\s+[ivxl\d]+|bill of rights|preamble)\b/i.test(masked)) {
    const sec = parseSectionRef(masked);
    if (sec && /^(?:amendment|article|preamble|bill-of-rights)$/.test(sec.kind)) push(CONSTITUTION_ID, { section: sec });
  }
  return out;
}

/**
 * { question, intents: [{ kind, text, focus, focusBy, pair, sources, refs, speakers, lines, against }],
 *   sources, absent, refs, scope, why, topic } or null.
 * scope "named": only the named sources are read. scope "library": everything on the phone.
 */
export function planReasoning(text, { entries: entriesIn = [], single = false } = {}) {
  const given = clean(text);
  if (given.length < 12 || given.length > 600) return null;
  if (coreOnly(given)) return null;
  // v6: saved documents called by part of their title, in any part of the question.
  const dn = docNames(given, entriesIn);
  const entries = dn.entries;
  // "the Sermon on the Mount", "the Twenty-third Psalm": read as their places (Matthew 5, Psalm 23).
  // A manual named by its bare number ("what 3-50.21 says"): the number is that manual, never a place.
  let given2 = given;
  for (const e of entries) {
    const m = /^atp:atp-(\d{1,2}-\d{2}\.\d{1,2})$/.exec(String(e.id || ""));
    if (m) given2 = given2.replace(new RegExp(`(^|[^A-Za-z0-9.:-])(?<!ATP\\s)(?<!atp\\s)(${m[1].replace(/\./g, "\\.")})(?![0-9.-])`, "g"), "$1ATP $2");
  }
  const sec = withSectionRefs(given2);
  const raw = sec.text;
  const masked = maskManuals(raw);
  const catalog = resolve(raw, entries);
  const bible = bibleBooksIn(masked);
  const sources = [...catalog];
  const addSource = (s) => {
    if (!s || sources.some((x) => x.id === s.id)) return;
    if (s.name) sources.push({ id: s.id, title: s.name, aliases: [s.name, ...s.words], kind: "scripture", spiritual: true, ambiguous: false, docId: null, readerId: "book:kjv" });
    else sources.push(s);
  };
  for (const b of bible) addSource(b);
  const byCatalog = (id) => namedSources(id === CONSTITUTION_ID ? "constitution" : id === "book:kjv" ? "bible" : id === "book:gita" ? "gita" : id === "book:tao" ? "tao te ching" : id === "book:dhammapada" ? "dhammapada" : id === "book:hermetica" ? "hermetica" : "", { entries }).find((s) => s.id === id) || null;
  const absent = absentNames(masked, sources.flatMap((s) => [...(s.aliases || []), s.title]).concat(entries.flatMap((e) => [e.title, ...(e.aliases || [])]), sec.names));
  const lines = quotedLines(raw);
  const library = LIBRARY.test(raw);
  const clauses = clausesOf(raw);
  const intents = [];
  let quoteK = 0;
  for (const clause of clauses) {
    const cm = maskManuals(clause);
    const refs = refsIn(clause, sources, addSource);
    for (const r of refs) if (!sources.some((s) => s.id === r.sourceId)) addSource(byCatalog(r.sourceId));
    // A manual named by its number ("ATP 3-50.21") is found in the clause as written (the mask is for places).
    let own = sources.filter((s) => mentions(cm, s) || (/^atp:/.test(s.id) && mentions(clause, s)) || refs.some((r) => r.sourceId === s.id));
    const ownAbsent = absent.filter((a) => new RegExp(esc(a.name.replace(/^the\s+/i, "")).replace(/'s/, "['’]?s?"), "i").test(clause) || (a.kind !== "work" && clause.toLowerCase().includes(a.name.toLowerCase())));
    // People who speak inside a book: the book they speak in (or the named Bible book already asked).
    const speakers = speakersIn(clause);
    for (const sp of speakers) {
      if (own.some((s) => s.id === sp.sourceId || (sp.sourceId === "book:kjv" && String(s.id).startsWith("scripture:")))) continue;
      const already = sources.filter((s) => s.id === sp.sourceId || (sp.sourceId === "book:kjv" && String(s.id).startsWith("scripture:")));
      if (already.length) own = [...own, ...already.filter((s) => !own.includes(s))];
      else {
        const s = byCatalog(sp.sourceId);
        if (s) {
          addSource(s);
          own = [...own, s];
        }
      }
    }
    // A quoted line with no book of its own ("the book that says '...'"): find the book from the line.
    const myLines = lines.filter((l) => clause.includes(l.line));
    const quoteSources = [];
    for (const l of myLines) {
      if (own.length && !WHICH_BOOK.test(clause)) continue;
      const id = `quote:${quoteK}`;
      quoteK += 1;
      const s = { id, title: `the book that says "${l.line}"`, aliases: [], kind: "quote", line: l.line, ambiguous: false };
      sources.push(s);
      quoteSources.push(s);
    }
    const multi = sources.length + absent.length >= 2;
    const kind = kindOf(clause.replace(/(["“'‘])[^"”'’]{6,240}(["”'’])/g, " "), multi || library);
    const named = [...sources, ...quoteSources];
    const lineFree = myLines.reduce((t, l) => t.replace(l.line, " "), clause);
    let focus = focusOf(lineFree, named, [...sec.names, ...speakers.map((s) => s.name), ...ownAbsent.map((a) => a.name), ...absent.flatMap((a) => [a.name.replace(/^the\s+/i, ""), ...(a.owner ? [a.owner] : [])]), ...(absent.length ? authorsIn(lineFree) : [])]);
    const pair = kind === "relate" ? pairOf(lineFree, named) : null;
    if (pair) focus = [...new Set([...pair[0], ...pair[1], ...focus])];
    // "and how do they differ?", "how does each say to overcome it?": about the last subject too.
    // "what does it say about the internet": "it" is the book, not the last subject, once this part has its own.
    const sourcePronoun = /\b(?:does|do|did)\s+(?:it|they|he|she)\s+(?:say|teach|tell|mention|write|describe)\b|\b(?:it|they)\s+(?:says?|teach(?:es)?|tells?|mentions?|writes?)\b/gi;
    const back = /\b(?:it|them|this|that|they|these|those|each|either|him|her|his|instead|so|too|also)\b/i.test(lineFree.replace(/\b(?:that|which)\s+(?:says|said)\b/gi, " ").replace(focus.length ? sourcePronoun : /$^/, " "));
    const ownFocus = focus.slice();
    if (intents.length && (!focus.length || back)) focus = [...new Set([...intents[intents.length - 1].focus, ...focus])];
    if (!focus.length && myLines.length) {
      const ls = [...new Set(myLines.flatMap((l) => contentStems(l.line)))].filter((x) => !FILLER.has(x) && !isFiller(x));
      const real = ls.filter((x) => !WEAK.has(x));
      focus = (real.length >= 2 ? real : ls).slice(0, 6);
    }
    let ids = [...new Set([...own, ...quoteSources].map((s) => s.id))];
    // v6: a part that names a saved document Yehsa could not identify reads no other source in its place.
    const oneOfHere = dn.oneOf.find((u) => new RegExp(`\\b${u.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(clause));
    const unclearHere = !!oneOfHere;
    if (!ids.length && !ownAbsent.length && !unclearHere) ids = intents.length && back ? intents[intents.length - 1].sources.slice() : sources.map((s) => s.id);
    // "how does that relate to what Wells writes": "that" is the previous part's source.
    if (intents.length && ids.length && back && /^(?:relate|compare|agree|conflict)$/.test(kind)) ids = [...new Set([...intents[intents.length - 1].sources, ...ids])];
    // "does the Hermetica say anything similar?": one source weighed against the part before.
    if (intents.length && ids.length === 1 && /^(?:agree|conflict|compare|relate)$/.test(kind)) ids = [...new Set([...intents[intents.length - 1].sources, ...ids])];
    // "what A says about X and what B says about Y" in one clause: each source keeps its own subject.
    let focusBy = null;
    const ownReal = own.filter((s) => s.kind !== "quote");
    if (ownReal.length >= 2) {
      const at = ownReal.map((s) => ({ s, at: firstAt(cm, s) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
      const parts = at.map((x, i) => ({ id: x.s.id, seg: cm.slice(x.at, i + 1 < at.length ? at[i + 1].at : cm.length) }));
      const per = {};
      for (const p of parts) {
        const m = /\b(?:about|on|regarding|concerning|of|says? (?:of|about)|teaching on|view of|views on|treatment of)\s+(.+)$/i.exec(p.seg.replace(/\s+(?:with|and|to|versus|vs\.?)\s+(?:what|how)\s*$/i, ""));
        if (m) {
          const f = focusOf(m[1], named, speakers.map((s) => s.name));
          if (f.length) per[p.id] = f;
        }
      }
      const distinct = new Set(Object.values(per).map((f) => f.join(" ")));
      if (Object.keys(per).length >= 2 && distinct.size >= 2) focusBy = per;
    }
    // v7: "If A teaches X, B teaches Y, is it P or Q?": each named book is read on its stated theme,
    // and the either/or is kept for a grounded synthesis, not mixed into retrieval.
    const prem = premiseThemes(clause, ownReal.length ? ownReal : sources);
    if (prem.focusBy) focusBy = { ...(focusBy || {}), ...prem.focusBy };
    if (prem.focusBy && Object.keys(prem.focusBy).length) {
      const union = [...new Set(Object.values(prem.focusBy).flat())];
      if (union.length) focus = union;
    }
    // A later part with its own book and subject ("...and what the Dhammapada says about compassion")
    // is read on that subject, not on the part before's words mixed in.
    if (intents.length && ownReal.length === 1 && ownFocus.length) {
      focusBy = { ...(focusBy || {}), [ownReal[0].id]: ownFocus };
    }
    const about = subjectText(lineFree, named, [...sec.names, ...ownAbsent.map((a) => a.name), ...absent.flatMap((a) => [a.name.replace(/^the\s+/i, ""), ...(a.owner ? [a.owner] : [])])]);
    const intent = { kind, text: clause, about, focus, focusBy, pair, sources: ids, refs, speakers, lines: myLines.map((l) => l.line), absent: ownAbsent.map((a) => a.name), against: null, ...(prem.choice ? { choice: prem.choice, themeOf: prem.themeOf || null } : prem.themeOf ? { themeOf: prem.themeOf } : {}), ...(oneOfHere ? { oneOf: { name: dn.unclear[dn.oneOf.indexOf(oneOfHere)], cands: oneOfHere.ids.map((id) => resolve(entries.find((e) => e.id === id)?.title || "", entries).find((s) => s.id === id)).filter(Boolean) } } : {}) };
    // A clause that answers, reverses or is weighed against the one before ("and what does Jesus say
    // instead?", "how does Krishna answer him?"): its passages are compared with that clause's.
    if (intents.length && (ANSWERS.test(clause) || (kind === "conflict" || kind === "agree") && back && !own.length)) {
      const prev = intents[intents.length - 1];
      if (!ids.some((id) => !prev.sources.includes(id)) || speakers.length || ANSWERS.test(clause)) {
        intent.against = intents.length - 1;
        if (intent.kind === "ask" || intent.kind === "how") intent.kind = "conflict";
      }
    }
    intents.push(intent);
  }
  // A clause that only names its sources ("Compare the Gita and the Tao") takes the subject of the next one.
  for (let i = 0; i < intents.length; i += 1) {
    if (!intents[i].focus.length) intents[i].focus = (intents.find((x) => x.focus.length)?.focus || []).slice();
  }
  // "In the Bible, what does Proverbs say": "the Bible" only says where Proverbs is; Proverbs is read, not
  // the whole Bible beside it (which would quote Jeremiah for Proverbs).
  if (sources.some((x) => x.id === "book:kjv") && sources.some((x) => /^scripture:/.test(x.id)) && /\b(?:in|from|according to)\s+the\s+(?:bible|kjv)\b|\bbible['’]s\s+(?:book\s+of\s+)?[A-Z]/i.test(raw)
    && intents.every((i) => !i.sources.includes("book:kjv") || i.sources.some((id) => /^scripture:/.test(id)))) {
    for (const i of intents) i.sources = i.sources.filter((id) => id !== "book:kjv");
    sources.splice(0, sources.length, ...sources.filter((x) => x.id !== "book:kjv"));
  }
  // Exact places bound per source, for callers that read plan.refs.
  const refs = {};
  for (const it of intents) for (const r of it.refs) (refs[r.sourceId] ||= []).push(r.ref);
  const refCount = Object.values(refs).reduce((n, l) => n + l.length, 0);
  const kinds = new Set(intents.map((i) => i.kind));
  const asked = intents.filter((i) => ASK_START.test(i.text) || i.kind !== "ask" || QWORD.test(i.text));
  const real = sources.filter((s) => s.kind !== "quote");
  const quotes = sources.filter((s) => s.kind === "quote");
  const reasoningKind = kinds.has("compare") || kinds.has("agree") || kinds.has("conflict") || kinds.has("relate");
  // A saved document named ambiguously ("my Wells book") still counts as a named source.
  const named = real.length + quotes.length + (real.length + quotes.length ? dn.oneOf.length : 0);
  let why = null;
  // A book the library lacks counts only when its contents are asked about ("what does Hamlet say",
  // "according to the Analects"), never "who wrote Hamlet?".
  const aboutContents = /\b(?:say|says|said|teach|teaches|taught|according to|agree|agrees|disagree|compare|contradict|describe|describes|tell|tells|mean|means|quote|in the|view|views|position|stance|think|thinks|claim|claims|argue|argues|state|states|hold|holds|forbid|forbids|prohibit|prohibits|allow|allows|permit|permits|command|commands|require|requires|condemn|condemns|praise|praises|warn|warns|mention|mentions|discuss|discusses|speak|speaks|address|addresses)\b/i.test(raw);
  if (absent.length && aboutContents && (named || library || QWORD.test(raw) || absent.some((a) => a.kind !== "unknown"))) why = "not in the library";
  else if (named + absent.length >= 2 && (reasoningKind || hasCompareCue(raw) || asked.length >= 2 || /\band\b/i.test(raw))) why = "several named sources";
  else if (quotes.length) why = "a book named by a quoted line";
  else if ((kinds.has("agree") || kinds.has("conflict")) && (named || library || intents.some((i) => i.speakers.length))) why = "agreement or conflict";
  else if (intents.some((i) => i.against != null) && (named || intents.some((i) => i.speakers.length))) why = "one part weighed against another";
  else if (kinds.has("relate") && intents.some((i) => i.pair) && (named || library || scriptureContext(raw))) why = "how two ideas relate";
  else if (asked.length >= 2 && (named || library)) why = "several questions in one";
  else if (refCount >= 2) why = "several exact places";
  else if (library && intents.some((i) => i.focus.length)) why = "across the library";
  // Probe only (probePlan): one named source asked about one subject ("what does the Bible say about
  // dinosaurs?"). Routing never sends this to reasoning; the app reads it to say "not enough
  // evidence" when that source has nothing on it, and otherwise gives the ordinary answer.
  // v5: also one whole chapter asked about a subject ("what does 1 Corinthians 13 say love is"): the
  // on-subject verses of that chapter, not its first verse.
  const chapterOnly = refCount === 1 && Object.values(refs).flat().every((r) => r.chapter != null && r.n == null && r.unit == null);
  // v6: also asked without a question word ("Give me the Bible's advice on anger", "The Gita on duty"),
  // never an order to open, download, read or play something.
  const asksAbout = QWORD.test(raw) || (/\b(?:on|about|regarding|concerning)\b/i.test(raw) && !/^\s*(?:please\s+)?(?:open|download|get|fetch|read|play|delete|remove|save|share|send|print|find me a copy)\b/i.test(raw));
  if (!why && single && named === 1 && (!refCount || chapterOnly) && intents.length === 1 && intents[0].focus.length && asksAbout) why = "one named source";
  if (!why) return null;
  if (!intents.some((i) => i.focus.length) && !refCount && !absent.length) return null;
  // One source and one exact place only, asked plainly: that is the exact-citation path, not reasoning.
  if (named === 1 && !absent.length && refCount === 1 && intents.length === 1 && !reasoningKind && why !== "one named source") return null;
  // A plain single Constitution part ("what does the First Amendment say") stays with the section path.
  if (named <= 1 && !absent.length && intents.length === 1 && refCount === 1 && refs[CONSTITUTION_ID] && !reasoningKind) return null;
  const scope = named || absent.length ? "named" : "library";
  return {
    question: raw,
    described: [...(sec.described || []), ...dn.unclear],
    intents,
    sources,
    absent,
    refs,
    scope,
    why,
    topic: topicOf(raw, real)
  };
}

/** A one-source subject question, for the app's "not enough evidence" check; null otherwise. */
export function probePlan(text, { entries = [], entry = null, name = "" } = {}) {
  const p = planReasoning(text, { entries, single: true });
  if (p) return p.why === "one named source" ? p : null;
  // v5: a saved document or book called by part of its title ("the canning manual", "my Wells
  // history"): the name as written is read as that entry, then the question is planned again.
  const lead = entry && name ? { entry, name } : namedLead(text, entries);
  if (!lead) return null;
  const known = entries.map((e) => (e.id === lead.entry.id ? { ...e, aliases: [...new Set([...(e.aliases || []), lead.name])] } : e));
  const again = planReasoning(text, { entries: known, single: true });
  return again && again.why === "one named source" && again.sources.length === 1 && again.sources[0].id === lead.entry.id ? again : null;
}

// v6: a saved document named by part of its title where a source is named ("does the Wells history
// say", "compare the Islam excerpt and ...", "in my canning manual"): matched to one saved document
// (title words, matchTitle >= 0.9) and read as that document. A name that fits two saved documents
// equally ("the Wells document") is not guessed: it is reported as not identified, and nothing from
// either is quoted for it. Book titles keep their own resolution (documents only here).
const SRC_AFTER = "say|says|said|teach|teaches|taught|tell|tells|mention|mentions|explain|explains|describe|describes|write|writes|agree|agrees|disagree|disagrees";
export function docNames(text, entries) {
  const docs = (entries || []).filter((e) => e.kind === "document" || /^doc:/.test(String(e.id || "")));
  if (!docs.length) return { entries, unclear: [], oneOf: [] };
  const raw = String(text || "");
  const phrases = [];
  const NAME = "((?:[A-Za-z0-9][\\w'.-]*\\s+){0,5}?[A-Za-z0-9][\\w'.-]*)";
  const pats = [
    new RegExp(`\\b(?:does|do|did|would|could)\\s+(?:the|my|your)\\s+${NAME}\\s+(?:${SRC_AFTER})\\b`, "gi"),
    new RegExp(`\\b(?:compare|comparing|between|in|from|according to)\\s+(?:the|my|your)\\s+${NAME}(?=\\s+(?:and|with|to|versus|vs\\.?|on|about|regarding)\\b|\\s*[,?.]|$)`, "gi"),
    new RegExp(`\\b(?:and|with|versus|vs\\.?)\\s+(?:the|my|your)\\s+${NAME}(?=\\s+(?:on|about|regarding|say|says|teach|teaches)\\b|\\s*[,?.]|$)`, "gi")
  ];
  for (const rx of pats) for (const m of raw.matchAll(rx)) phrases.push(m[1].trim());
  // "what does Wells write about Rome": an author's name standing for one of the saved documents.
  for (const rx of [new RegExp(`\\b(?:does|do|did|would|could)\\s+([A-Z][\\w'-]+)\\s+(?:${SRC_AFTER})\\b`, "g"), /\b(?:what|how)\s+([A-Z][\w'-]+)\s+(?:says|writes|teaches|describes|thinks)\b/g]) {
    for (const m of raw.matchAll(rx)) phrases.push(m[1].trim());
  }
  const known = new Set((entries || []).flatMap((e) => [e.title, ...(e.aliases || [])]).map((x) => String(x || "").toLowerCase()));
  const add = new Map();
  const unclear = [];
  const oneOf = [];
  for (const name of [...new Set(phrases)]) {
    if (known.has(name.toLowerCase())) continue;
    // "the Wells text", "my canning notes": the kind of thing it is, not part of its title.
    const bare = name.replace(/\s+(?:text|texts|notes|excerpt|document|doc|file|pdf|book|copy|writings?)$/i, "");
    const hit = matchTitle(docs, name) || (bare !== name ? matchTitle(docs, bare) : null);
    if (!hit || hit.score < 0.9) continue;
    const same = sameNameDocs(docs, bare, hit.entry);
    if (same.length > 1) { unclear.push(/^[A-Z]/.test(name) && name === bare && !/\s/.test(name) ? name : `the ${name}`); oneOf.push({ name, ids: same.map((e) => e.id) }); continue; }
    if (!add.has(hit.entry.id)) add.set(hit.entry.id, []);
    add.get(hit.entry.id).push(name);
  }
  if (!add.size) return { entries, unclear, oneOf };
  return { entries: entries.map((e) => (add.has(e.id) ? { ...e, aliases: [...new Set([...(e.aliases || []), ...add.get(e.id)])] } : e)), unclear, oneOf };
}

// "In the canning manual, what does it say about altitude?", "In my Wells history, what happened to
// Rome?", "What does my canning guide say about jars?": the named part, matched to one library entry.
export function namedLead(text, entries) {
  const raw = String(text || "").trim();
  const m = /^(?:in|from|according to)\s+(?:the|my|your)\s+([^,?]{3,60}?),\s+\S/i.exec(raw)
    || /\b(?:does|did|do)\s+(?:the|my|your)\s+(.{3,60}?)\s+(?:say|says|teach|tell|mention|explain|describe)\b/i.exec(raw);
  if (!m) return null;
  const name = m[1].trim();
  const hit = matchTitle(entries, name);
  if (!hit || hit.score < 0.9) return null;
  if (hit.entry.kind === "document" && sameNameDocs(entries, name, hit.entry).length > 1) return null;
  return { entry: hit.entry, name };
}

// The first-aid manual stays with Yehsa's core answers (safety); everything else a one-source subject
// question names is answered by reading that source (v5).
const CORE_SOURCES = new Set(["atp:atp-4-02.11"]);

/** v5: a one-source subject question whose answer is the reasoning reading (quotes or "couldn't find"). */
export function singleSourceReads(plan) {
  return Boolean(plan && plan.why === "one named source" && plan.sources.length === 1 && !CORE_SOURCES.has(plan.sources[0].id));
}

export { stem, PLACE };
