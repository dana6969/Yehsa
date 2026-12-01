// Native reasoning: where a passage stands on a subject, read from its own words.
//   +1  commands, urges, protects, praises it, or names it as the way ("by love", "Fight!")
//   -1  forbids, refuses, negates, blames it, or says to overcome / be without it ("I will not fight",
//       "Thou shalt not kill", "instruments of evil omen", "free from desire")
//    0  speaks of it without taking a side the rules can see
// Every stance carries the verbatim words it rests on (phrase) and how it was read (how), so the
// analysis can say "X forbids it ("...")" and a reader can check it against the quote. Also reads
// the means a passage names ("justified by faith without the deeds of the law": by faith, not by
// deeds) and the markers of a rule being reversed ("Ye have heard that it hath been said ..." /
// "But I say unto you ..."). Rule-based and deterministic; pure. Never on getMappedAction's path.
import { stem } from "../reasoning/bm25.js";
import { synonyms } from "./graph.js";

const POS = new Set(("good blessed bless blest wise wisdom righteous righteousness holy virtue virtuous joy peace honour honor glory pure purity truth true just justice mercy merciful kind gentle humble humility perfect perfection strength strong life light freedom free calm content happy happiness rest safe safety right rights noble necessary secure security better best excellent excellence precious beloved praise praised worthy profit profitable reward sweet beautiful").split(" "));
const NEG = new Set(("evil wicked wickedness sin sinful sinner fool foolish folly shame grief sorrow suffering suffer destroy destruction vain vanity vexation curse cursed death die dead hate hateful hatred anger wrath pride proud lust greed greedy envy enemy danger dangerous harm pain misery ignorance ignorant wrong unjust impure unclean darkness bondage weak weakness captive captivity slave slavery fetter fetters chains snare abomination iniquity unruly deadly poison calamity omen ruin disgrace dishonour dishonor fall fail failure trouble strife contention haughty cruel unusual excessive unreasonable infamous").split(" "));
const OUTCOME = /\b(?:cease[sd]?|ceaseth|overcome[sd]?|overcometh|conquer\w*|attain\w*|saved|save[sd]?|justified|justifieth|heal\w*|prevail\w*|freed|delivered|won|win[s]?|perfect(?:ed)?|made perfect|purified|cleansed|redeemed|blessed|live[sd]?|liveth)\b/i;
const FIRST_REFUSE = /\b(?:i|we)\s+(?:will|shall|would|do|can|could)\s*(?:not|n't|never)\b|\bi'?ll not\b|\bi won'?t\b|\bi refuse\b|\bi cannot\b/i;
const PROHIBIT = /\b(?:thou shalt not|ye shall not|shalt not|shall not|do not|don't|let not|must not|should not|ought not|never|beware of|refrain from|forbid\w*|neither)\b/i;
const PROTECT = /\b(?:shall|shalt|must|will|may)\s+(?:not|never)\s+be\s+(?:infringed|abridged|denied|violated|disparaged|questioned|impaired|suspended|deprived|taken|prohibited)\b/i;
const COMMANDISH = /^\s*(?:and\s+|then\s+|so\s+|now\s+|but\s+|therefore,?\s+|wherefore,?\s+)?(?:let\s+(?:us|him|her|them|a man|every|each|thy|your)|be\s+(?!not)|do\s+(?!not|i\b|we\b|ye\b|you\b|they\b|he\b|she\b|it\b)|go|take|put|gird|brace|love|resist|turn|seek|keep|bless|pray|give|forgive|have|hold|bear|remember|honour|honor|follow|strike|slay|rise|arise|watch|guard|choose|walk|serve|render|build|make|use|carry|store|boil|purify|seal|look|learn)\b/i;
// Duty, not future tense: "must", "should", "thou shalt", "ye shall" (never "it shall bring him low").
const MUST = /\b(?:must|should|ought to|it is (?:necessary|required|essential) to|need to|needs to|be sure to|shalt|(?:ye|you|thou) shall)\b(?!\s+not)/i;
const MASTER = /\b(?:turn(?:s|eth|ed)?\s+away|put(?:s|teth)?\s+off|overcome|overcometh|overcame|conquer(?:s|ed|eth)?|master(?:s|ed|eth)?|subdue(?:s|d|th)?|leave|forsake|abandon(?:s|ed)?|renounce(?:s|d)?|cast(?:eth)?\s+(?:off|away|out)|put(?:teth)?\s+away|rid\s+of|control(?:s|led)?|restrain(?:s|ed|eth)?|curb(?:s|ed)?|bridle(?:s|th|d)?|tame(?:s|d|th)?)\b/i;
const WITHOUT = /\b(?:cessation of|end of|extinction of|destruction of|destroy\w*|cut(?:s|teth)? off|uproot\w*|root(?:s|ed)? out|give(?:s|n)? up|beyond|without|free from|freed from|void of|empty of|devoid of|abstain\w* from|abstinence from|shun\w*|no more)\b/i;
const REMOVES = /\b(?:cover(?:s|eth|ed)?|heal(?:s|eth|ed)?|forgive(?:s|th|n)?|remove(?:s|th|d)?|cleanse(?:s|th|d)?|destroy(?:s|eth|ed)?|overcome(?:s|th)?|conquer(?:s|eth|ed)?|end(?:s|eth)?|cure(?:s|th|d)?|drive(?:s|th)? out|put(?:teth)? away|take(?:s|th)? away)\b/i;
export const OLD_RULE = /\b(?:ye have heard|it hath been said|it was said|said by them of old|of old time|in times past|formerly|used to)\b/i;
export const NEW_RULE = /^\s*(?:but|and)\s+(?:i say unto you|i tell you|now)\b|^\s*(?:nevertheless|however|but now|but verily)\b|\bbut i say unto you\b/i;

function base(w) {
  const x = String(w || "").toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "");
  const m = /^(.{3,}?)(?:ings?|ed|eth|est|ness|ities|ity|tions?|ful|ly|ments?|ers?|es|s)$/.exec(x);
  return m ? m[1] : x;
}

// Word families the dictionary graph does not link but old translations use for the same thing
// ("Arms" for weapons, "slay" for kill, "spirit" for soul). Small and general, not per question.
const KIN = [
  ["weapon", "arm", "sword", "spear"],
  ["kill", "slay", "slain", "slew", "murder", "slaughter"],
  ["fight", "battl", "war", "warfar", "combat"],
  ["soul", "spirit"],
  ["oath", "swear", "sworn", "forswear", "vow"],
  ["anger", "wrath", "rage"],
  ["hatr", "hate", "hat", "enmiti"],
  ["desir", "crav", "lust", "thirst"]
];
function kin(a, b) {
  return KIN.some((g) => g.some((k) => a === k || k.length >= 4 && a.startsWith(k) && a.length - k.length <= 2) && g.some((k) => b === k || k.length >= 4 && b.startsWith(k) && b.length - k.length <= 2));
}

/** Whether a written word is the subject (its word family, or a dictionary synonym of it). */
export function wordIs(w, f, { syn = true } = {}) {
  const s = stem(String(w || "").toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, ""));
  if (!s || s.length < 3) return false;
  if (s === f || base(s) === base(f)) return true;
  const a = base(s);
  const b = base(f);
  if (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3) return true;
  return syn ? synonyms(f).includes(s) || synonyms(s).includes(f) || kin(a, b) : false;
}

function clausesWith(text, f) {
  const parts = String(text || "").split(/(?<=[;:.!?])\s+|,\s+(?=(?:but|and yet|yet|whereas)\b)|\s+--\s*/i);
  return parts.filter((c) => c.split(/\s+/).some((w) => wordIs(w, f)));
}

function clip(words, at, n = 12) {
  let a = Math.max(0, at - Math.floor(n / 2));
  const b = Math.min(words.length, a + n);
  a = Math.max(0, b - n);
  return words.slice(a, b).join(" ").replace(/^[^A-Za-z0-9'"]+|[^A-Za-z0-9'!?"]+$/g, "");
}

/** { pol, how, phrase } of one passage toward one subject stem. */
export function stanceOn(text, f) {
  const hits = clausesWith(text, f);
  if (!hits.length) return { pol: 0, how: null, phrase: null };
  let best = null;
  for (const clause of hits) {
    const words = clause.split(/\s+/).filter(Boolean);
    const at = words.findIndex((w) => wordIs(w, f));
    const phrase = clip(words, at, 11);
    const before = words.slice(Math.max(0, at - 6), at).join(" ");
    const lower = clause.toLowerCase();
    let got = null;
    // The comma-piece the word sits in ("But I say unto you, Love your enemies"): an order is read there.
    let segStart = at;
    while (segStart > 0 && !/[,;:]$/.test(words[segStart - 1])) segStart -= 1;
    const seg = words.slice(segStart).join(" ");
    const after = (words[at + 1] || "").toLowerCase().replace(/[^a-z]/g, "");
    const archaicNot = after === "not" && (at === segStart || /^(?:thou|ye|you|and|but|then|o)$/i.test(words[at - 1] || ""));
    if (PROTECT.test(clause)) got = { pol: 1, how: "protect" };
    // "Blessed / Happy is the man that findeth wisdom", "Woe unto them that ...": said of the whole clause.
    else if (/^\W*(?:for\s+)?(?:blessed|happy)\s+(?:is|are)\b/i.test(clause)) got = { pol: 1, how: "praise" };
    else if (/^\W*(?:for\s+)?woe\s+(?:unto|to|be)\b/i.test(clause)) got = { pol: -1, how: "blame" };
    // "from whom anger and hatred ... have dropt": it has fallen away from the one praised.
    else if (/^\s*(?:\w+\s+){0,6}?(?:have|has|hath|had|is|are)\s+(?:dropt|dropped|fallen away|gone|departed|ceased|vanished|been cast out)\b/i.test(words.slice(at + 1).join(" ")) && /\bfrom\s+(?:whom|which|him|her|them)\b/i.test(before + " " + words.slice(at, at + 8).join(" "))) got = { pol: -1, how: "without" };
    else if (archaicNot) got = FIRST_REFUSE.test(clause) ? { pol: -1, how: "refuse" } : { pol: -1, how: "forbid" };
    else if (MASTER.test(before) && new RegExp(`${MASTER.source}\\s+(?:\\w+\\s+){0,3}$`, "i").test(`${before} `)) got = { pol: -1, how: "overcome" };
    else if (/\bwithout\s+(?:\w+\s+){0,1}$/i.test(`${before} `) && /\b(?:is|are|be)\s+(?:dead|vain|nothing|lost|useless|void|worthless)\b/i.test(words.slice(at).join(" "))) got = { pol: 1, how: "needed" };
    else if (/\b(?:with|having|has|have|hath|had)\s+no\s+$/i.test(`${before} `)) got = { pol: -1, how: "without" };
    else if (WITHOUT.test(before) && new RegExp(`${WITHOUT.source}\\s+(?:\\w+\\s+){0,2}$`, "i").test(`${before} `)) got = { pol: -1, how: "without" };
    else if (/\b(?:not|no|never|nor|cannot|can't|neither)\b/i.test(before.split(/\s+/).slice(-3).join(" ")) || new RegExp(`\\b(?:not|never)\\s+(?:to\\s+)?\\S*$`, "i").test(before) && !/\bnot\s+only\b/i.test(before)) {
      if (FIRST_REFUSE.test(clause)) got = { pol: -1, how: "refuse" };
      else if (PROHIBIT.test(clause)) got = { pol: -1, how: "forbid" };
      else if (/\bnot\s+(?:by|through)\s+\S*$/i.test(before) || /\bnot\s+by\b/i.test(before)) got = { pol: -1, how: "not-means" };
      else got = { pol: -1, how: "negate" };
    } else if (new RegExp(`\\b(?:by|through|with)\\s+(?:the\\s+|thy\\s+|his\\s+|our\\s+)?$`, "i").test(`${before} `) && OUTCOME.test(lower)) got = { pol: 1, how: "means" };
    // "love covereth all sins": the word is the subject of a verb, not an order.
    const nounUse = /^(?:\w+eth|is|are|was|were|hath|has|doth|does|shall|will|cometh|maketh)$/i.test(after);
    if (got) { /* already read */ } else if (!nounUse && (COMMANDISH.test(seg) && at - segStart <= 3 || COMMANDISH.test(clause) && at <= 6 || (at === segStart && /!/.test(words[at])) || /\b(?:gird thee|brace thine|go to)\b[^.!?]{0,20}$/i.test(before))) got = { pol: 1, how: "command" };
    else if (!got && MUST.test(clause) && !PROHIBIT.test(clause)) got = { pol: 1, how: "command" };
    if (!got) {
      // Praise or blame words close to it (3 words), not across a contrast ("war ... peace").
      let pos = 0;
      let neg = 0;
      const copula = words.slice(at + 1, at + 6).findIndex((w) => /^(?:is|are|was|were|be|been)$/i.test(w.replace(/[^a-z]/gi, "")));
      for (let j = Math.max(0, at - 4); j <= Math.min(words.length - 1, at + 8); j += 1) {
        if (j === at) continue;
        if (/^(?:however|though|although|albeit)$/i.test((words[j - 1] || "").replace(/[^a-z]/gi, ""))) continue; // "however beautiful": conceded, not said of it
        const w = words[j].toLowerCase().replace(/[^a-z']/g, "");
        // Said of it: right before it ("evil omen", "a good shelter"), after "is / are", or after it when
        // it opens the clause ("Hatred stirreth up strifes"). Anything else nearby counts half.
        const weight = j === at - 1 || copula >= 0 && j > at + 1 + copula || at <= 1 && j > at && j <= at + 4 ? 2 : j > at + 6 ? 0 : 1;
        // "love covereth all sins", "overcome evil by good": a bad thing it removes speaks well of it.
        const removes = j > at && REMOVES.test(words.slice(at + 1, j).join(" "));
        if (POS.has(w) || POS.has(stem(w))) pos += weight;
        if (NEG.has(w) || NEG.has(stem(w))) { if (removes) pos += weight; else neg += weight; }
      }
      if (pos > neg && pos >= 2) got = { pol: 1, how: "praise" };
      else if (neg > pos && neg >= 2) got = { pol: -1, how: "blame" };
    }
    // A dictionary synonym standing in for the subject counts only for a plain stance (forbid, command,
    // without ...), never for praise or blame read off nearby words.
    if (got && (got.how === "praise" || got.how === "blame") && !wordIs(words[at], f, { syn: false })) got = null;
    if (got) {
      best = { ...got, phrase };
      break;
    }
    if (!best) best = { pol: 0, how: null, phrase };
  }
  return best;
}

/** The means a passage names: { pos: [stems], neg: [stems], posPhrase, negPhrase } ("by faith", "not by works", "without the deeds"). */
export function meansOf(text) {
  const t = String(text || "");
  const pos = [];
  const neg = [];
  let posPhrase = null;
  let negPhrase = null;
  for (const m of t.matchAll(/\b(not\s+(?:by|through)|without(?:\s+the)?|by|through)\s+((?:the\s+|his\s+|thy\s+)?([a-z]+)(?:\s+of\s+the\s+[a-z]+)?)/gi)) {
    const w = stem(m[3].toLowerCase());
    if (w.length < 4 || /^(?:means|reason|which|whom|what|this|that|these|those|them|thee|thine|their|it|day|night|way|side|hand)$/.test(w)) continue;
    const isNeg = /^(?:not|without)/i.test(m[1]);
    if (isNeg && !/^without/i.test(m[1]) || isNeg && OUTCOME.test(t)) {
      neg.push(w);
      negPhrase ||= `${m[1]} ${m[2]}`;
    } else if (!isNeg && OUTCOME.test(t)) {
      pos.push(w);
      posPhrase ||= `${m[1]} ${m[2]}`;
    }
  }
  return { pos, neg, posPhrase, negPhrase };
}

/** Whether two stems name the same thing (word family or dictionary synonym). */
export function sameThing(a, b) {
  return a === b || base(a) === base(b) || synonyms(a).includes(b) || synonyms(b).includes(a);
}
