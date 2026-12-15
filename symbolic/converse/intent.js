// Intent of one utterance. Symbolic patterns plus the existing emotion reader.
// A close second intent is kept so the caller can ask only when the two would
// change the answer. No network. Not on getMappedAction.

import { readEmotion } from "../emotion_read.js";
import { isCapabilityQuestion } from "../chat_turn.js";
import { contentTokens } from "./text.js";

const QUESTION = /^(?:who|what|when|where|why|how|which|whose|is|are|do|does|did|can|could|would|should|will)\b/i;
const ANAPHOR_WORD = /\b(?:it|they|them|those|the other one|the same one|what we discussed)\b/i;
const ANAPHOR_BARE = /\b(?:that|this)\b(?!\s+[a-z])/i;
const ANAPHOR_VERB = /\b(?:that|this)\s+(compare|compared|mean|means|work|works|happen|happens|open|opens|stuck|cause|causes|require|requires|is|was|were)\b/i;
const BARE_ANAPHOR = /^(?:and\s+)?(?:why(?:\s+(?:though|not|is that))?|how come|what makes that so|what about (?:that|it|this)|what about the other one|the other one|that one|this one|it|that|this|what we discussed)\s*[?.!]*$/i;
const CORRECTION = /^(?:no[, ]+|nope[, ]+)?(?:i meant|actually|correction)\b/i;
const CLARIFY = /^(?:what do you mean|can you clarify|could you clarify|come again|which one|huh)\b/i;
const CHALLENGE = /\b(that can't be right|that cannot be right|are you sure|are you certain|you certain|i disagree|that isn't right|that is not right|that's wrong|that is wrong|you(?:'re| are) wrong|prove it|that seems wrong|that's incorrect|i don't buy that|no way that's right|that does not sound right|that doesn't sound right|doesn't sound right|i don't think (?:that(?:'s| is)|this(?:'s| is))? ?right|i do not think (?:that(?:'s| is)|this(?:'s| is))? ?right)\b|\breally\?/i;
const HYPOTHETICAL = /^(?:if|suppose|assuming|assume|what if|imagine)\b/i;
const DIRECTION = /^(?:anyway|new topic|never mind|nevermind|back to|let's talk about|lets talk about|forget that topic)\b/i;
const EXECUTE = /^(?:please\s+)?(?:open|show|go to|take me to|launch|download|navigate|calculate|convert|send|scan|start|plan)\b/i;
const IMPLIED = /\b(i need to know|i wonder|i'd like to understand|i would like to understand|tell me about)\b/i;
const FACTISH = /^(?:the |a |an |my )?[a-z].{8,220}\b(?:is|are|was|were)\b/i;
const RELATIONAL = /\b(require|requires|cause|causes|imply|implies|depend|depends|part of|different from|differ|contradict|what follows)\b/i;
const COMPARE = /\b(compare|comparison|versus|vs\.?|differ|difference)\b/i;
const BOOKS = /\b(bible|tao(?:\s+te\s+ching)?|dhammapada|gita|bhagavad|kybalion|hermetica|quran|koran|upanishads?)\b/i;
const SELF = /\b(are you conscious|are you sentient|do you have feelings|do you feel|are you alive|what models are loaded|what functions|what can you not|what can't you|what is unavailable|are you online|did you (?:send|call|delete|save)|what are you doing|what errors|your architecture|what(?:'s| is) your state)\b/i;
const OWNER = /\b(what have you learned|what have you stored|show (?:me )?what you learned|what did you learn from me)\b|^(?:please\s+)?(?:remember|keep|note) that\b|^(?:please\s+)?(?:forget|delete|remove) (?:what i said about|the note about|that)\b|^(?:please\s+)?roll back\b|\bi prefer (?:concise|short|brief|detailed|longer)\b/i;
const TRACE = /\b(show (?:your )?(?:trace|steps|metadata)|how did you (?:get|reach) that|what steps did you run)\b/i;

const IDIOMS = [
  { re: /\bbreak a leg\b/i, gloss: "a wish of good luck", literal: "not a request to treat an injury" },
  { re: /\braining cats and dogs\b/i, gloss: "heavy rain", literal: "not animals falling" },
  { re: /\bpiece of cake\b/i, gloss: "something easy", literal: "not food" },
  { re: /\bunder the weather\b/i, gloss: "feeling unwell", literal: "not a forecast" },
  { re: /\bspill the beans\b/i, gloss: "reveal a secret", literal: "not cooking" },
  { re: /\bhit the sack\b/i, gloss: "go to sleep", literal: "not striking an object" },
  { re: /\bcost(?:s)? an arm and a leg\b/i, gloss: "very expensive", literal: "not an injury" }
];

export function isChallenge(text) {
  return CHALLENGE.test(String(text || ""));
}

export function idiomOf(text) {
  const raw = String(text || "");
  return IDIOMS.find((item) => item.re.test(raw)) || null;
}

export function hasQuestion(text) {
  const raw = String(text || "").trim();
  if (/[?]/.test(raw)) return true;
  if (QUESTION.test(raw)) return true;
  return /\b(what|how|why|where|when|who)\b/i.test(raw);
}

export function interpret(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const emotion = readEmotion(raw);
  const figurative = idiomOf(raw);
  const anaphor = ANAPHOR_WORD.test(raw) || ANAPHOR_BARE.test(raw) || ANAPHOR_VERB.test(raw) || BARE_ANAPHOR.test(raw);
  const flags = {
    text: raw,
    anaphor,
    bareAnaphor: BARE_ANAPHOR.test(raw),
    hypothetical: HYPOTHETICAL.test(raw),
    owner: OWNER.test(raw),
    self: SELF.test(raw),
    capability: isCapabilityQuestion(raw),
    figurative,
    relational: RELATIONAL.test(raw) && !BOOKS.test(raw),
    compareBooks: COMPARE.test(raw) && BOOKS.test(raw),
    emotional: emotion.understood && !hasQuestion(raw) ? emotion : null,
    emotion,
    execute: EXECUTE.test(raw),
    trace: TRACE.test(raw),
    factish: FACTISH.test(raw) && !hasQuestion(raw) && !EXECUTE.test(raw)
  };
  let kind = "statement";
  if (flags.trace) kind = "trace";
  else if (flags.owner) kind = "owner";
  else if (flags.self && !flags.capability) kind = "self";
  else if (flags.capability) kind = "capability";
  else if (CORRECTION.test(raw)) kind = "correction";
  else if (CLARIFY.test(raw)) kind = "clarification";
  else if (CHALLENGE.test(raw)) kind = "challenge";
  else if (flags.hypothetical) kind = "hypothetical";
  else if (DIRECTION.test(raw)) kind = "direction";
  else if (flags.figurative && !hasQuestion(raw)) kind = "figurative";
  else if (flags.execute && !flags.anaphor) kind = "execute";
  else if (flags.bareAnaphor || (flags.anaphor && !hasQuestion(raw))) kind = "reference";
  else if (flags.anaphor && hasQuestion(raw)) kind = "reference";
  else if (flags.emotional) kind = "emotional";
  else if (IMPLIED.test(raw) && !hasQuestion(raw)) kind = "implied_question";
  else if (hasQuestion(raw) || flags.relational) kind = "explicit_question";
  else if (flags.factish) kind = "acknowledgment";
  const alternate = secondKind(kind, flags, raw);
  return { kind, alternate, ambiguous: Boolean(alternate), ...flags };
}

function secondKind(kind, flags, raw) {
  if (kind === "correction" && hasQuestion(raw) && contentTokens(raw).length > 6) return "explicit_question";
  if (kind === "emotional" && flags.relational) return "explicit_question";
  if (kind === "reference" && flags.execute) return "execute";
  return null;
}

export function materiallyAmbiguous(intent) {
  if (!intent?.alternate) return false;
  const pair = [intent.kind, intent.alternate].sort().join("|");
  return pair === "correction|explicit_question";
}
