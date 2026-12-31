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

const OUTCOME = /\b(?:cease[sd]?|ceaseth|overcome[sd]?|overcometh|conquer\w*|attain\w*|saved|save[sd]?|justified|justifieth|heal\w*|prevail\w*|freed|delivered|won|win[s]?|perfect(?:ed)?|made perfect|purified|cleansed|redeemed|blessed|live[sd]?|liveth)\b/i;
const PROTECT = /\b(?:shall|shalt|must|will|may)\s+(?:not|never)\s+be\s+(?:infringed|abridged|denied|violated|disparaged|questioned|impaired|suspended|deprived|taken|prohibited)\b/i;
// Strict, local cues only (nr3). A label is read only when one of these sits right next to the subject in
// the same clause; anything else gets no label. No word-list "nearby praise/blame".
const BAD = new Set(("grief sorrow sorrows fear destruction shame strife strifes anguish ruin death evil misery pain suffering trouble troubles fall folly poverty sin sins wrath contention disgrace calamity iniquity harm low bondage hell woe wretchedness vexation vanity snare").split(" "));
const GOOD = new Set(("peace joy life honour honor wisdom happiness rest gladness blessing blessings health riches salvation light understanding").split(" "));
const NEG_PRED = new Set(("evil vanity vain vexation folly sin iniquity abomination snare poison wicked deadly grief sorrow death dead curse destruction ruin omen fire").split(" "));
const POS_PRED = new Set(("good better best excellent highest principal precious blessed life light wise righteous holy pure sweet perfect peace joy happiness safe gain profit treasure").split(" "));
const CONSEQ = /^(?:goeth|cometh|comes|come|bringeth|brings|bring|breed|breeds|breedeth|lead|leads|leadeth|causeth|causes|stirreth|stir|stirs|produceth|produces|ends|endeth|begetteth|begets|tendeth|tends)$/;
const REMOVE_V = /^(?:covereth|covers|healeth|heals|turneth|turns|overcometh|overcomes|conquereth|conquers|ceaseth|ceases|destroyeth|destroys|quencheth|quenches|cureth|cures|removeth|removes)$/;
const AVOID_TAIL = /\b(?:cease from|refrain from|abstain from|beware of|avoid|avoids|avoideth|shun|shuns|shunneth|forsake|forsaketh|flee|fleeth|put away|turn away from|keep away from|away from|depart from|leave|leaveth|hold(?:s|eth)? back|restrain(?:s|eth)?)$/;
const WITHOUT_TAIL = /\b(?:free from|freed from|without|with no|having no|void of|devoid of|extinction of|cessation of|rid of)$/;
const MASTER_TAIL = /\b(?:overcome|overcometh|overcomes|conquer|conquers|conquereth|master|masters|subdue|subdueth|subdues|control|controls|controlleth|bridle|bridleth|tame|tameth|turneth away|turn away|cast out|put off)$/;
const FAVOUR_V = /^(?:get|seek|keep|follow|pursue|love|honour|honor|choose|gain|buy|embrace|cherish|practise|practice|hold|desire|covet|increase|guard)$/;
const LEAD = /^(?:and|but|then|therefore|so|now|o|yea|wherefore|nay|rather)$/;
const NEGW = /^(?:not|no|never|nor|neither|none)$/;
export const OLD_RULE = /\b(?:ye have heard|it hath been said|it was said|said by them of old|of old time|in times past|formerly|used to)\b/i;
export const NEW_RULE = /^\s*(?:but|and)\s+(?:i say unto you|i tell you|now)\b|^\s*(?:nevertheless|however|but now|but verily)\b|\bbut i say unto you\b/i;

function base(w) {
  const x = String(w || "").toLowerCase().replace(/[^a-z']/g, "").replace(/'s$/, "");
  // "arrogance" / "arrogancy" / "arrogant": one word
  const a = /^(.{4,}?)(?:ance|ancy|ence|ency|ant|ent)$/.exec(x);
  if (a && a[1].length >= 5) return a[1];
  const m = /^(.{3,}?)(?:ings?|ed|eth|est|ness|ities|ity|tions?|ful|ly|ments?|ers?|es|s)$/.exec(x);
  const r = m ? m[1] : x;
  // "love" / "loving" / "loveth": one word (a silent final e)
  return r.length >= 4 && r.endsWith("e") ? r.slice(0, -1) : r;
}

// Word families the dictionary graph does not link but old translations use for the same thing
// ("Arms" for weapons, "slay" for kill, "spirit" for soul). Small and general, not per question.
const KIN = [
  ["weapon", "arm", "sword", "spear"],
  ["kill", "slay", "slain", "slew", "murder", "slaughter"],
  ["fight", "battl", "war", "warfar", "combat", "resist"],
  ["soul", "spirit"],
  ["oath", "swear", "sworn", "forswear", "vow"],
  ["anger", "angri", "wrath", "rage"],
  ["pride", "prid", "proud", "haughti", "arrog"],
  ["wealth", "rich", "money", "silver", "mammon"],
  ["steal", "stole", "theft", "thief", "rob"],
  ["hatr", "hate", "hat", "enmiti"],
  ["desir", "crav", "lust", "thirst"],
  ["repay", "recompens", "render", "requit", "aveng", "reveng", "vengeanc"],
  ["honour", "honor"],
  ["forgiv", "forgav", "pardon"]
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
  // One word written longer ("arrogan" / "arrogant"), not another word that starts the same ("Alexander" / "Alexandria").
  const [sh, lo] = a.length <= b.length ? [a, b] : [b, a];
  if (sh.length >= 4 && lo.startsWith(sh) && /^(?:e|y|s|al|ic|ly|er|ed|ty|ce|cy|nt|ous|ive|ion|ism)?$/.test(lo.slice(sh.length))) return true;
  return syn ? synonyms(f).includes(s) || synonyms(s).includes(f) || kin(a, b) || kin(s, b) || kin(a, f) || kin(s, f) : false;
}

function clip(words, at, n = 12) {
  let a = Math.max(0, at - Math.floor(n / 2));
  const b = Math.min(words.length, a + n);
  a = Math.max(0, b - n);
  return words.slice(a, b).join(" ").replace(/^[^A-Za-z0-9'"]+|[^A-Za-z0-9'!?"]+$/g, "");
}

const low = (w) => String(w || "").toLowerCase().replace(/[^a-z']/g, "").replace(/^'+|'+$/g, "");
// Clauses: split at ; : . ! ? and before ", but", ", yet" and "--"; a comma piece start is tracked for orders.
function clausesOf(text) {
  return String(text || "").split(/(?<=[;:.!?])\s+|,\s+(?=(?:but|and yet|yet|whereas)\b)|\s+--\s*/i).filter((c) => /[a-z]/i.test(c));
}

/** One clause, one subject position: the strict reading or null. */
function readAt(raw, L, i, f, clause) {
  const prev = (n) => L.slice(Math.max(0, i - n), i).join(" ");
  const next = (n) => L.slice(i + 1, i + 1 + n);
  // The comma piece the subject sits in.
  let seg = i;
  while (seg > 0 && !/[,;:!]$/.test(raw[seg - 1])) seg -= 1;
  let segHead = seg;
  while (segHead < i && LEAD.test(L[segHead])) segHead += 1;
  const before3 = L.slice(Math.max(seg, i - 3), i);
  const notBefore = before3.slice(-2).some((w) => NEGW.test(w));
  // protection: "the right ... to keep and bear Arms, shall not be infringed"
  const pm = PROTECT.exec(clause);
  if (pm && clause.toLowerCase().indexOf(L[i]) < pm.index) return { pol: 1, how: "protect" };
  // refusal: "I will not fight"
  if (/\b(?:i|we) (?:will|shall|would) not$|\bi (?:will|shall) never$|\bi refuse to$/.test(prev(4))) return { pol: -1, how: "refuse" };
  // prohibition: "Thou shalt not steal", "let no man love", "do not ...", "Swear not", "steal no more"
  // "do not X" is an order only as one ("and do not kill"), not said of someone ("what other men do not desire").
  const doAt = L.slice(Math.max(seg, i - 3), i).lastIndexOf("do");
  const saidOf = doAt >= 0 && Math.max(seg, i - 3) + doAt > seg && !/^(?:and|but|then|so|therefore|thou|ye|you|please|o|thus)$/.test(L[Math.max(seg, i - 3) + doAt - 1] || "");
  if (saidOf && /\bdo not\b/.test(prev(4))) { /* a statement about someone, not a prohibition */ } else if (/\b(?:thou shalt not|ye shall not|you shall not|shalt not|do not|don't|let not|let no (?:man|one)|must not|ye must not)$/.test(prev(4)) || /\b(?:thou shalt not|ye shall not|shalt not|do not|let not|let no man|must not) \w+$/.test(prev(5)) && !/^(?:be|have)$/.test(L[i - 1])) return { pol: -1, how: "forbid" };
  if (L[i + 1] === "not" && (i === segHead || /^(?:thou|ye)$/.test(L[i - 1])) && !/^(?:is|are|was|were|be)$/.test(L[i - 1] || "")) return { pol: -1, how: "forbid" };
  if (L[i + 1] === "no" && L[i + 2] === "more") return { pol: -1, how: "forbid" };
  // "Fear thou not", "Swear ye not": the order is negative.
  if (i === segHead && /^(?:thou|ye|you)$/.test(L[i + 1] || "") && L[i + 2] === "not") return { pol: -1, how: "forbid" };
  // keeping away, being free of, overcoming (not "be not overcome of evil")
  // The cue may end right before it, before one word describing it ("rising anger"), or before a list
  // it ends ("free from passion and desire").
  const ends = [i, i - 1];
  if (/^(?:and|or|nor)$/.test(L[i - 1] || "")) ends.push(i - 2, i - 3);
  const tail3 = (pat) => ends.some((e) => e > seg && [1, 2, 3, 4].some((k) => pat.test(L.slice(Math.max(seg, e - k), e).join(" ")) && !L.slice(Math.max(seg, e - k) + 1, e).some((w) => NEGW.test(w))));
  if (tail3(AVOID_TAIL)) return { pol: -1, how: "avoid" };
  if (tail3(WITHOUT_TAIL)) {
    if (/^(?:is|are)$/.test(L[i + 1] || "") && /^(?:dead|vain|nothing|lost|useless|void|worthless)$/.test(L[i + 2] || "")) return { pol: 1, how: "needed" };
    return { pol: -1, how: "without" };
  }
  if (/^(?:have|has|hath|had)$/.test(next(6).find((w) => /^(?:have|has|hath|had)$/.test(w)) || "") && /\b(?:dropt|dropped|fallen|departed|vanished)\b/.test(next(10).join(" ")) && /\bfrom (?:whom|which|him|her|them)\b/.test(prev(5))) return { pol: -1, how: "without" };
  if (tail3(MASTER_TAIL) && !/\b(?:not|be not|be)\s+\w*$/.test(prev(4).replace(/\s*\b(?:overcome|overcometh|overcomes|conquer\w*|master\w*|subdue\w*|control\w*|bridle\w*|tame\w*|turn\w* away|cast out|put off)\b.*$/, ""))) return { pol: -1, how: "overcome" };
  // means: "justified by faith", "hatred ceases by love"; "not by works"
  // The outcome verb sits just before ("justified by faith", "overcome evil with good"), not anywhere in the clause.
  if (/\b(?:by|through|with) (?:the |thy |his |our |a )?$/.test(`${prev(2)} `) && (OUTCOME.test(prev(5)) || OUTCOME.test(next(5).join(" ")))) {
    // "not by works", and "hatred does not cease by hatred": the negation may sit on the verb.
    return /\bnot (?:by|through) (?:the |thy |his |our |a )?$/.test(`${prev(3)} `) || /\b(?:not|never|nor)\b/.test(prev(5)) ? { pol: -1, how: "not-means" } : { pol: 1, how: "means" };
  }
  // blessing / woe said of it
  if (/^\W*(?:for\s+)?(?:blessed|happy)\s+(?:is|are)\b/i.test(clause)) return { pol: 1, how: "praise" };
  if (/^\W*(?:for\s+)?woe\s+(?:unto|to|be)\b/i.test(clause)) return { pol: -1, how: "blame" };
  // A negated or conditional subject ("if it hath not works, is dead") is not described by what follows.
  // "the love of money is the root of all evil" is said of the love of money: not of love, nor of money.
  const negSubj = L.slice(Math.max(seg, i - 2), i).some((w) => NEGW.test(w) || w === "without") || L.slice(0, i).includes("if") || L[i + 1] === "of" || L[i - 1] === "of";
  // what it brings: "Pride goeth before destruction", "From lust comes grief", "Killing these must breed but anguish"
  for (let k = 1; k <= 4 && !negSubj; k += 1) {
    if (CONSEQ.test(L[i + k] || "")) {
      const after = L.slice(i + k + 1, i + k + 6);
      if (after.slice(0, 1).some((w) => NEGW.test(w))) break;
      if (after.some((w) => BAD.has(w))) return { pol: -1, how: "warn" };
      if (after.some((w) => GOOD.has(w))) return { pol: 1, how: "praise" };
      break;
    }
    if (REMOVE_V.test(L[i + k] || "")) {
      const after = L.slice(i + k + 1, i + k + 5);
      if (after.some((w) => BAD.has(w) || /^(?:sins|wrath|anger|hatred|evil|hard|strong|firm)$/.test(w))) return { pol: 1, how: "praise" };
      break;
    }
    if (/[,;]$/.test(raw[i + k] || "")) break;
  }
  if (/^(?:from|of)$/.test(L[i - 1] || "") && /^(?:comes|cometh|come|springs|springeth|ariseth|arises)$/.test(L[i + 1] || "") && L.slice(i + 2, i + 5).some((w) => BAD.has(w))) return { pol: -1, how: "warn" };
  if (/\blead(?:s|eth)? to$/.test(prev(2)) && /\b(?:brings?|bringeth) (?:its |his |their )?(?:own )?(?:evil|ruin|destruction|sorrow|shame)\b/.test(clause.toLowerCase())) return { pol: -1, how: "warn" };
  // what it is: "Those sharp weapons are instruments of evil omen", "in much wisdom is much grief",
  // "Wisdom is the principal thing", "the soft and weak is above"; not "rulers are not a terror".
  const cop = next(4).findIndex((w) => /^(?:is|are|was|were|be)$/.test(w));
  if (cop >= 0 && !negSubj && !L.slice(i + 1, i + 1 + cop).some((w) => NEGW.test(w) || /^(?:however|though|although|like)$/.test(w))) {
    const pred = L.slice(i + 2 + cop, i + 8 + cop);
    const stop = pred.findIndex((w, j) => NEGW.test(w) || /^(?:like|than|if|when|but)$/.test(w) || /[;.]$/.test(raw[i + 2 + cop + j] || ""));
    const span = stop >= 0 ? pred.slice(0, stop + (NEGW.test(pred[stop]) ? 0 : 1)) : pred;
    if (!pred.slice(0, 2).some((w) => NEGW.test(w))) {
      if (/^(?:above|uppermost)$/.test(span[0] || "") || span.join(" ").startsWith("the companion of life")) return { pol: 1, how: "praise" };
      if (/^(?:below)$/.test(span[0] || "") || span.join(" ").startsWith("the companion of death")) return { pol: -1, how: "blame" };
      if (span.some((w) => NEG_PRED.has(w))) return { pol: -1, how: "blame" };
      if (span.some((w) => POS_PRED.has(w))) return { pol: 1, how: "praise" };
    }
  }
  // an order: the subject is the imperative verb ("Fight!", "Love your enemies", "thou shalt love")
  if (/\b(?:thou shalt|ye shall|you shall|thou must|ye must|you must)$/.test(prev(2))) return { pol: 1, how: "command" };
  const verbish = !/ing$/.test(L[i]) && !next(2).some((w) => /^(?:must|shall|will|can|may|is|are|was|were|doth|hath|\w+eth)$/.test(w));
  // "Alexander the coppersmith": a name before its title is not an order.
  const named = /^[A-Z]/.test(raw[i]) && /^(?:the|a|an)$/.test(L[i + 1] || "");
  // After a comma, a list goes on ("faith, hope, charity, these three"): an order there needs its own object.
  const listed = seg > 0 && /,$/.test(raw[seg - 1]) && /^(?:the|a|an|this|that|these|those|it|one|all|every|each|not)$/.test(L[i + 1] || "") && !/!$/.test(raw[i]);
  // v5: an order or a ban given to everyone: "Recompense to no man evil for evil", "See that none
  // render evil for evil", "let no man deceive you".
  if (/\b(?:see that|let|that) (?:none|no man|no one)$/.test(prev(3)) || (i === segHead && verbish && L[i + 1] === "to" && /^(?:no|none)$/.test(L[i + 2] || ""))) return { pol: -1, how: "forbid" };
  // v5: an order with its object after a preposition: "Trust in the LORD", "Hearken unto me".
  if (i === segHead && verbish && !named && !listed && !notBefore && !/\?/.test(clause) && /^(?:in|unto|to)$/.test(L[i + 1] || "") && /^(?:the|god|him|me|thy|your|his|my)$/.test(L[i + 2] || "")) return { pol: 1, how: "command" };
  if (i === segHead && verbish && !named && !listed && !notBefore && !/\?/.test(clause) && L[i + 1] !== "not" && (/!$/.test(raw[i]) || /^(?:your|thy|thine|the|a|an|them|him|her|us|me|it|ye|thou|one|all|every|each|this|that|these|those|thyself|yourselves|not)$/.test(L[i + 1] || ""))) return { pol: 1, how: "command" };
  if (/\b(?:gird|brace|prepare) (?:thee|thyself|yourselves|you) (?:to|for) (?:the )?$/.test(`${prev(5)} `)) return { pol: 1, how: "command" };
  for (let k = 1; k <= 3; k += 1) {
    const v = L[i - k];
    if (!v || i - k < seg) break;
    if (FAVOUR_V.test(v) && (i - k === segHead || /^(?:therefore|and|but)$/.test(L[i - k - 1] || "")) && !/\?/.test(clause)) return { pol: 1, how: "command" };
  }
  // "The highest excellence is like (that of) water"
  if (/\b(?:highest|supreme|greatest) (?:excellence|good|virtue) is like\b/.test(prev(8))) return { pol: 1, how: "praise" };
  // "the soft overcomes the hard", "the weak overcomes the strong"
  if (/^(?:overcomes|overcometh|conquers|conquereth|prevails|prevaileth)$/.test(L[i + 1] || "") && /^(?:hard|strong|firm|rigid|stiff)$/.test(L[i + 3] || L[i + 2] || "")) return { pol: 1, how: "praise" };
  return null;
}

/** { pol, how, phrase } of one passage toward one subject stem; pol 0 and how null when no strict cue. */
export function stanceOn(text, f) {
  let first = null;
  for (const whole of clausesOf(text)) {
    // "If a man would hasten towards the good, he should keep his thought away from evil": the condition
    // is not read, the main clause after it is.
    const cond = /^\W*((?:if|though|although|unless|whether)\b[^,]{3,120}),\s+(?!(?:if|and|or|but|nor)\b)(.+)$/i.exec(whole);
    // "If this day thou say'st, Relying on thyself, 'I will not fight!'": what someone might say, not a stance.
    if (cond && /\b(?:say|says|say'st|sayest|saith|said|think|thinks|thinkest|cry|criest|tell|tellest)\s*$/i.test(cond[1])) continue;
    const clause = cond ? cond[2] : whole;
    // "Now arms, however beautiful, are ...": the concession is read past, not as said of it.
    const raw = clause.replace(/,\s*(?:however|though|although|albeit)\s+[^,;:.]{1,40},/gi, ",").split(/\s+/).filter(Boolean);
    const L = raw.map(low);
    const idx = [];
    L.forEach((w, i) => { if (wordIs(raw[i], f)) idx.push(i); });
    if (!idx.length) continue;
    const phrase = clip(raw, idx[0], 14);
    first ||= { pol: 0, how: null, phrase };
    // No label in a question, a condition, a concession, a quoted rule or someone else's saying.
    const c = clause.toLowerCase();
    if (/\?\s*["'”’)]*\s*$/.test(clause)) continue;
    if (/^\W*(?:if|though|although|unless|whether|lest|however)\b/.test(c)) continue;
    if (OLD_RULE.test(clause) || /\b(?:they say|men say|some say|it is said|the fool (?:hath )?said|fools say)\b/.test(c)) continue;
    for (const i of idx) {
      const got = readAt(raw, L, i, f, clause);
      if (got) {
        // The phrase is cut from the clause as written (the concession left in).
        const orig = clause.split(/\s+/).filter(Boolean);
        const at = orig.findIndex((w) => w === raw[i]);
        return { ...got, phrase: clip(orig, at >= 0 ? at : i, 14) };
      }
    }
  }
  return first || { pol: 0, how: null, phrase: null };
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

/**
 * Who says the words a stance was read from, when the passage itself names them: the last
 * "So spake Arjuna" / "said Jesus" / a speaker heading ("Krishna.") before the phrase. Null if none.
 */
export function voiceOf(text, phrase) {
  const t = String(text || "");
  const at = phrase ? t.indexOf(String(phrase).split(/\s+/).slice(0, 4).join(" ")) : -1;
  const upto = at >= 0 ? t.slice(0, at + String(phrase).length) : t;
  let who = null;
  for (const m of upto.matchAll(/\b(?:spake|spoke|said|saith|answered|replied|cried|quoth)\s+(?:the\s+)?([A-Z][a-z]{2,})\b|(?:^|[.!?]\s+)([A-Z][a-z]{2,})\.\s/g)) {
    const name = m[1] || m[2];
    if (!/^(?:Then|And|But|So|For|The|This|That|Unto|Thus|Now|Verily|Chapter|Verse)$/.test(name)) who = name;
  }
  return who;
}

/** Whether two stems are in one of the small word families above ("anger" / "wrath"). */
export function related(a, b) {
  return kin(base(a), base(b)) || kin(a, b);
}

/** Whether two stems name the same thing (word family or dictionary synonym). */
export function sameThing(a, b) {
  return a === b || base(a) === base(b) || synonyms(a).includes(b) || synonyms(b).includes(a);
}
