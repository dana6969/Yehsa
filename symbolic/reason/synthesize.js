// Native reasoning, step 6: write the answer from the findings.
//   From the sources   verbatim quotes, numbered, each with its citation and reader place
//   Yehsa's analysis   one short sentence per finding, ending with the quote numbers it rests on
//   How sure           what was and was not found, and how strong the findings are
// Every analysis sentence is a fixed template whose open slots take only words from the cited quotes,
// the question, or source names. checkGrounding() re-reads each sentence against exactly those words
// and drops any sentence that has a word from anywhere else. Pure.
import { contentStems, phraseAround, phraseBetween } from "./claims.js";
import { quoted } from "../reasoning/quote_clean.js";
import { wordIs } from "./stance.js";

export const LIMITS = Object.freeze({ quotes: 7, findings: 8, phraseWords: 9 });

// Every word the templates below may use on their own. Anything else must come from a cited quote,
// the question, or a source title.
const TEMPLATE_VOCAB = new Set(("could agrees disagrees words warns brings keep away you asked from the sources quoted as written yehsa's analysis my reading of quotes above not a verdict any text states "
  + "how sure high moderate low both and connect connects with speak speaks of approval disapproval make makes closely similar points about by meaning shared wording "
  + "on in pull pulls different directions one the other this may reflect context rather than real contradiction says while these point opposite "
  + "dictionary treats as opposites they differ emphasis ties tie to gives cause comes leads lead according trace traces name names way ways deal defines define "
  + "links link them effect sets against together negated same pair appears kinds kind book books i found no passage that meet through within apart "
  + "forbids commands negates it read contradict each proof none exist elsewhere passages every source named was were could retrieve nothing there is "
  + "rests rest which shows language authors meant thing fuller change quotation quote is only so i won't compare what have phone this asked "
  + "lists synonyms place has an for intent part parts question questions also does do say words word use uses using whose where second first third fourth "
  + "and/or or but at most two three four five six seven fewer those that's it's isn't don't can't did didn't loosely topic their own all requested sources"
  + " library whole across domains domain field manual notes philosophy scripture history law reference document"
  + " negates does clearly agree disagree neither nor emphasise be being without treat something get better between shown here has states outright idea ideas own on its separately each either neither"
  + " verdict they agree disagree take takes side urges protects refuses well overcome needed reverses earlier rule answered given gives partly clear"
  + " agreeing disagreeing can these passages enough evidence your library found nothing whether nothing quoted named had sources"
  +  " see below one answering way what treats to get better approval disapproval negates says not by is how toward towards rather than leans lean leaning settle settles settled").split(/\s+/));

function words(text) {
  return String(text || "").toLowerCase().replace(/[’']/g, "'").split(/[^a-z0-9'/]+/).filter(Boolean).map((w) => w.replace(/^'+|'+$/g, ""));
}

/** Words in a sentence that are not allowed (empty = grounded). */
export function ungrounded(sentence, allowedText) {
  const allowed = new Set([...words(allowedText), ...TEMPLATE_VOCAB]);
  const allowedStems = new Set(contentStems(allowedText));
  const bad = [];
  for (const w of words(sentence.replace(/\[\d+\]/g, " "))) {
    if (!w || /^\d+$/.test(w) || allowed.has(w)) continue;
    const st = contentStems(w)[0];
    if (st && allowedStems.has(st)) continue;
    bad.push(w);
  }
  return bad;
}

function list(names) {
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function clip(text, n = LIMITS.phraseWords, fromEnd = false) {
  const w = String(text || "").replace(/^["'\s]+|["'\s]+$/g, "").split(/\s+/).filter(Boolean);
  if (w.length <= n) return w.join(" ");
  return fromEnd ? w.slice(-n).join(" ") : w.slice(0, n).join(" ");
}

// "Romans" for a Bible verse, the short title otherwise.
function bookName(q) {
  if (!q) return "";
  const part = /^scripture:/.test(q.sourceId || "") ? String(q.title || "").split(", ")[1] : null;
  return part || shortTitle(q.citeTitle || q.title);
}

function shortTitle(title) {
  return String(title || "").replace(/\s*\((?:Legge|Muller|Arnold|Mead|Williams, 1862|KJV)\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

function stanceVerb(how, word) {
  switch (how) {
    case "forbid": return `forbids ${word}`;
    case "refuse": return `refuses ${word}`;
    case "command": return `urges ${word}`;
    case "protect": return `protects ${word}`;
    case "praise": return `speaks of ${word} with approval`;
    case "blame": return `speaks of ${word} with disapproval`;
    case "warn": return `warns of what ${word} brings`;
    case "avoid": return `says to keep away from ${word}`;
    case "overcome": return `treats ${word} as something to get the better of`;
    case "without": return `speaks of being without ${word}`;
    case "means": return `names ${word} as the way`;
    case "not-means": return `says it is not by ${word}`;
    case "needed": return `says ${word} is needed`;
    case "negate": return `negates ${word}`;
    default: return `speaks of ${word}`;
  }
}

// The words after a marker ("But I say unto you, ..."), or the start of the text.
function after(text, rx, n = 12) {
  const s = String(text || "");
  const m = rx.exec(s);
  const rest = m ? s.slice(m.index + m[0].length).replace(/^[\s,:;]+/, "") : s;
  return clip(rest.split(/(?<=[.;:!?])\s/)[0], n);
}

function verdictSentence(f, ctx, { n, t, F }) {
  const voice = (x) => (x.voice && !String(x.label).includes(x.voice) ? ` (${x.voice}'s words)` : "");
  const side = ctx.conservative
    ? (x) => `${x.label} ${n(x.id)}${voice(x)} says "${clip(x.phrase, 12)}"`
    : (x) => `${x.label} ${n(x.id)}${voice(x)} ${stanceVerb(x.how, ctx.wordIn(x.id, x.term, x.how))} ("${clip(x.phrase, 12)}")`;
  switch (f.how || f.verdict) {
    case "reversal": {
      const old = after(ctx.byId(f.oldId)?.text, /\b(?:ye have heard that it hath been said(?: by them of old time)?|it hath been said|it was said(?: by them of old time)?)\b/i);
      const fresh = after(ctx.byId(f.newId)?.text, /\bbut i say unto you\b|^\s*(?:but now|nevertheless|however)\b/i);
      const rule = f.ruleId ? ` (${t(f.ruleId)} ${n(f.ruleId)} gives that rule)` : "";
      return `Verdict: they disagree. ${t(f.newId)} ${n(f.newId)} reverses the earlier rule "${old}" ${n(f.oldId)}${rule}, answering it with "${fresh}".`;
    }
    case "means": {
      const a = `"${clip(f.aPos, 10)}"${f.aNeg && f.aNegId ? ` and "${clip(f.aNeg, 10)}"` : ""}`;
      const b = `${f.bPos ? `"${clip(f.bPos, 10)}" and ` : ""}"${clip(f.bNeg, 10)}"`;
      return `Verdict: they disagree on how. ${f.aLabel} ${n(f.aId)} says ${a}, while ${f.bLabel} ${n(f.bNegId)} says ${b}.`;
    }
    case "stance": {
      const L = f.lead;
      const word = L.t ? ctx.wordIn(L.a.id, L.t) : null;
      if (f.verdict === "agree") {
        const extra = ctx.conservative ? "" : (f.extra || []).map((x) => ` ${side(x)} as well.`).join("");
        return `Verdict: they agree${word ? ` on ${word}` : ""}. ${side(L.a)}, and ${side(L.b)}.${extra}`;
      }
      if (f.verdict === "disagree") return `Verdict: they disagree${word ? ` on ${word}` : ""}. ${side(L.a)}, while ${side(L.b)}.`;
      const D = f.disagreeOn;
      const dw = D.t ? ctx.wordIn(D.a.id, D.t) : F;
      return `Verdict: partly. They agree${word ? ` on ${word}` : ""} (${L.a.label} ${n(L.a.id)}, ${L.b.label} ${n(L.b.id)}) but disagree on ${dw}: ${side(D.a)}, while ${side(D.b)}.`;
    }
    case "unclear": {
      const parts = f.evidence.map((id, i) => `${f.labels?.[i] || t(id)} ${n(id)}`);
      // No claim that each passage is about the subject: only that no side on it could be read.
      return `Verdict: not clear from these passages. In ${list(parts)} I could not read a side on ${F} that agrees or disagrees with the other.`;
    }
    case "gap":
      return `Verdict: not enough evidence. One source you named had nothing I could find on ${F} (see below), so I can't say whether they agree.`;
    default:
      return null;
  }
}

/**
 * Conservative mode (the default): the only reading Yehsa adds is a verdict a high-precision rule gives.
 * - reversal ("Ye have heard ... but I say unto you" against the earlier rule),
 * - means (one source says by X, the other says not by X),
 * - an explicit order pair on the same thing: both sides forbid / command / refuse it, in the same word
 *   family or a curated kin word (not a meaning-only or cross-subject pair), and the verdict is not "partly".
 * Everything else (stance labels, "not clear", merged "Both ..." lines, definitions, links) is left out.
 */
export const REASON_MODES = ["conservative", "full"];
export const DEFAULT_REASON_MODE = "conservative";
const HP_HOWS = new Set(["forbid", "command", "refuse"]);
export function ruleBacked(f) {
  if (f && f.type === "choice" && f.evidence?.length && (f.how === "unanimous" || f.how === "split" || f.how === "unsettle")) return true;
  if (!f || f.type !== "verdict") return false;
  if (f.how === "reversal" || f.how === "means") return true;
  if (f.how !== "stance" || !/^(?:agree|disagree)$/.test(f.verdict) || !f.lead) return false;
  const L = f.lead;
  if (L.cross) return false;
  // Both sides overcome the same thing ("overcome evil with good" / "overcome evil by good"), or both
  // speak well of the same thing in a strict reading ("Happy is the man that findeth wisdom" / "Wisdom
  // is the principal thing"): agree only.
  if (f.verdict === "agree" && L.a?.how === L.b?.how && /^(?:overcome|praise)$/.test(L.a?.how || "")) return true;
  if (!(HP_HOWS.has(L.a?.how) && HP_HOWS.has(L.b?.how) && (f.verdict === "agree" ? L.a.how === L.b.how : L.a.how !== L.b.how))) return false;
  // The same order given of different things is not agreement ("love thy neighbour" / "love your enemies").
  if (f.verdict === "agree") {
    const oa = objectAfter(L.a.phrase, L.a.term || L.t);
    const ob = objectAfter(L.b.phrase, L.b.term || L.t);
    if (oa && ob && oa !== ob && !wordIs(oa, contentStems(ob)[0] || ob, { syn: false })) return false;
  }
  return true;
}
const OBJ_SKIP = /^(?:thy|thine|your|yours|the|a|an|his|her|their|my|our|them|him|me|us|it|this|that|these|those|all|every|unto|to|not|no|more|ye|thou|thee)$/i;
/** The first content word after the subject word in a phrase ("love thy neighbour" -> "neighbour"). */
function objectAfter(phrase, term) {
  const words = String(phrase || "").split(/[^A-Za-z']+/).filter(Boolean);
  const at = words.findIndex((w) => term && wordIs(w, term, { syn: false }));
  if (at < 0) return null;
  for (const w of words.slice(at + 1, at + 4)) {
    if (OBJ_SKIP.test(w)) continue;
    return w.length >= 3 ? w.toLowerCase() : null;
  }
  return null;
}

/** One finding -> one sentence (or null when its words cannot be taken from the quotes). */
function sentenceFor(f, ctx) {
  const n = (id) => `[${ctx.number(id)}]`;
  const t = (id) => bookName(ctx.byId(id));
  const ph = (id, s) => phraseAround(ctx.byId(id)?.text, s, LIMITS.phraseWords);
  const w = (s) => ctx.wordOf(s) || s;
  const F = ctx.focusWord;
  switch (f.type) {
    case "choice": {
      if (f.how === "unanimous" && f.win && f.lose) {
        const nsrc = f.evidence.length;
        const who = nsrc === 2 ? "These passages" : nsrc === 3 ? "All three" : `All ${nsrc}`;
        const bits = (f.leans || []).filter((l) => l.side === f.toward).map((l) => `${t(l.id)} ${n(l.id)} ("${clip(l.phrase, 9)}")`);
        return `${who} point toward "${f.win}" rather than "${f.lose}": ${list(bits)}.`;
      }
      if (f.how === "split") {
        const bits = (f.leans || []).filter((l) => l.side !== "none").map((l) => `${t(l.id)} ${n(l.id)} leans toward "${l.side === "left" ? f.left : f.right}" ("${clip(l.phrase, 9)}")`);
        if (!bits.length) return null;
        return `${list(bits)}.`
      }
      return `The passages do not settle whether ${f.left} or ${f.right}.`;
    }
    case "agree": {
      const [a, b] = f.evidence;
      if (f.overcome) {
        const piece = (id, verb, neg) => {
          const text = ctx.byId(id)?.text;
          if (verb) return phraseBetween(text, contentStems(verb)[0] || verb.toLowerCase(), f.overcome, 6) || `${verb} ${w(f.overcome)}`;
          for (const nw of ["without", "free", "no", "not", "never", "void"]) { const got = phraseBetween(text, nw, f.overcome, 6); if (got) return got; }
          return ph(id, f.overcome);
        };
        const pa = piece(a, f.mA, f.nA);
        const pb = piece(b, f.mB, f.nB);
        if (f.mixed) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} speak against ${w(f.overcome)} ("${f.mA || f.nA ? pa : ph(a, f.overcome)}"; "${f.mB || f.nB ? pb : ph(b, f.overcome)}").`;
        if (!f.mA && !f.mB) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} speak of being without ${w(f.overcome)} ("${pa}"; "${pb}").`;
        return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} treat ${w(f.overcome)} as something to get the better of ("${pa}"; "${pb}").`;
      }
      if (f.praise) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} speak of ${w(f.praise)} with approval ("${ph(a, f.praise)}"; "${ph(b, f.praise)}").`;
      if (f.blame) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} speak of ${w(f.blame)} with disapproval ("${ph(a, f.blame)}"; "${ph(b, f.blame)}").`;
      if (f.shared.length) {
        const plain = f.shared.filter((s) => !s.includes("~"));
        if (plain.length && f.on) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} connect ${w(f.on)} with ${list(plain.slice(0, 2).map(w))}.`;
        if (plain.length) return `Both ${t(a)} ${n(a)} and ${t(b)} ${n(b)} speak of ${list(plain.slice(0, 2).map(w))}.`;
        const [x, y] = f.shared[0].split("~");
        return `${t(a)} ${n(a)} speaks of ${w(x)} and ${t(b)} ${n(b)} of ${w(y)}, words the dictionary lists as synonyms.`;
      }
      return `${t(a)} ${n(a)} and ${t(b)} ${n(b)} make closely similar points about ${F} (by meaning, not shared wording).`;
    }
    case "says": {
      const [a] = f.evidence;
      const who = f.voice && !String(t(a)).includes(f.voice) ? ` (${f.voice}'s words)` : "";
      return `${t(a)} ${n(a)}${who} ${stanceVerb(f.how, ctx.wordIn(a, f.term, f.how))} ("${clip(f.phrase, 12)}").`;
    }
    case "verdict":
      return verdictSentence(f, ctx, { n, t, F });
    case "tension": {
      const [a, b] = f.evidence;
      if (f.why === "evaluation") {
        const [pro, con] = f.aSign > 0 ? [a, b] : [b, a];
        return `On ${w(f.on)}, ${t(a)} ${n(a)} and ${t(b)} ${n(b)} pull in different directions: one speaks of it with approval ("${ph(pro, f.on)}"), the other with disapproval ("${ph(con, f.on)}"). This may reflect context rather than a real contradiction.`;
      }
      return `${t(a)} ${n(a)} says "${f.negA || ph(a, f.on)}", while ${t(b)} ${n(b)} says "${f.negB || ph(b, f.on)}": one negates ${w(f.on)}, the other does not. This may reflect context rather than a real contradiction.`;
    }
    case "self-tension": {
      const [a, b] = f.evidence;
      const why = f.why === "modality" ? "one forbids, the other commands" : f.why === "negation" ? "one negates it" : "one speaks of it with approval, the other with disapproval";
      return `Within ${t(a)}, ${n(a)} and ${n(b)} pull apart on ${w(f.on)} (${why}): "${ph(a, f.on)}" against "${ph(b, f.on)}". Read in context, this may not be a real contradiction.`;
    }
    case "contrast": {
      const [a, b] = f.evidence;
      return `${t(a)} ${n(a)} speaks of ${ctx.wordIn(a, f.x)}, ${t(b)} ${n(b)} of ${ctx.wordIn(b, f.y)}: the dictionary treats these as opposites.`;
    }
    case "emphasis": {
      const parts = f.sides.map((s) => (s.hasFocus === false
        ? `${shortTitle(s.title)} speaks of ${list(s.stems.map(w))} ${s.evidence.map(n).join("")}`
        : `${shortTitle(s.title)} ties ${list((s.focusIn?.length ? s.focusIn : [null]).map((x) => (x ? w(x) : F)))} to ${list(s.stems.map(w))} ${s.evidence.map(n).join("")}`));
      return `They differ in emphasis: ${list(parts)}.`;
    }
    case "cause": {
      const [a] = f.evidence;
      const wc = (x) => String(x || "").split(/\s+/).filter(Boolean).length;
      if (wc(f.cause) > 8 || wc(f.effect) > 8 || wc(f.cause) < 1 || wc(f.effect) < 1) return null;
      const cause = clip(f.cause, 8, true);
      const effect = clip(f.effect, 8);
      const shown = new Set(contentStems(`${cause} ${effect}`));
      if (!(ctx.focus || []).some((s) => shown.has(s))) return null;
      return `According to ${t(a)} ${n(a)}, "${cause}" leads to "${effect}".`;
    }
    case "cause-agree": {
      const [a, b] = f.evidence;
      if (f.effect) return `${t(a)} ${n(a)} and ${t(b)} ${n(b)} both trace ${w(f.effect)} to a cause.`;
      return `${t(a)} ${n(a)} and ${t(b)} ${n(b)} both name ${w(f.cause)} as a cause.`;
    }
    case "method": {
      const [a] = f.evidence;
      return `${t(a)} ${n(a)} names a way: "${clip(f.phrase, 12)}".`;
    }
    case "define": {
      const [a] = f.evidence;
      return `${t(a)} ${n(a)} defines ${f.term} as "${clip(f.is, 12)}".`;
    }
    case "together": {
      const [a] = f.evidence;
      const A = ctx.wordIn(a, f.a);
      const B = ctx.wordIn(a, f.b);
      if (f.how === "a-causes-b") return `${t(a)} ${n(a)} links them as cause and effect: ${A} leads to ${B}.`;
      if (f.how === "b-causes-a") return `${t(a)} ${n(a)} links them as cause and effect: ${B} leads to ${A}.`;
      if (f.how === "opposites") return `${t(a)} ${n(a)} sets ${A} against ${B}, and the dictionary treats them as opposites.`;
      if (f.how === "one-without-other") return f.phrase ? `${t(a)} ${n(a)} names ${A} and ${B} together, with one negated ("${f.phrase}").` : null;
      if (f.how === "stated") return `${t(a)} ${n(a)} states the link outright: "${f.phrase}".`;
      if (!f.phrase) return null;
      return `${t(a)} ${n(a)} names ${A} and ${B} together ("${f.phrase}").`;
    }
    case "domains": {
      const parts = f.evidence.map((id) => `${ctx.byId(id)?.domain} (${t(id)} ${n(id)})`);
      return `The same pair appears in different kinds of book: ${list(parts)}.`;
    }
    case "bridge": {
      const [a, b] = f.evidence;
      return `I found no passage that names ${f.aWord} and ${f.bWord} together. They meet through ${f.zWord}: ${t(a)} ${n(a)} links ${f.aWord} with ${f.zWord}, and ${t(b)} ${n(b)} links ${f.zWord} with ${f.bWord}.`;
    }
    case "link": {
      const [a, b] = f.evidence;
      return `I found no passage that names ${f.aWord} and ${f.bWord} together. They meet through ${f.zWord}: ${t(a)} ${n(a)} has "${f.aPhrase}", and ${t(b)} ${n(b)} has "${f.bPhrase}".`;
    }
    case "separate": {
      const [a, b] = f.evidence;
      const A = ctx.wordInOnly(a, f.a);
      const B = ctx.wordInOnly(b, f.b);
      if (!A || !B) return null;
      return `${t(a)} ${n(a)} speaks of ${A} and ${t(b)} ${n(b)} of ${B}, but no passage I read names them together, so any link between them is not shown here.`;
    }
    case "no-self-tension": {
      return `In the passages of ${shortTitle(f.title)} I read on ${F} ${f.evidence.map(n).join("")}, I found no two that contradict each other. That is not proof that none exist elsewhere in the book.`;
    }
    default:
      return null;
  }
}

/**
 * The written answer. intents: [{ intent, groups, findings, wordOf }]. missing: requested sources not
 * on the phone or with no such place. Returns { text, display, sections, quotes, analysis, confidence, dropped }.
 */
export function synthesize(plan, intents, { missing = [], mode = DEFAULT_REASON_MODE } = {}) {
  const conservative = mode !== "full";
  const all = new Map();
  for (const it of intents) for (const g of it.groups) for (const e of g.items) all.set(e.id, e);
  const numbers = new Map();
  const quotes = [];
  const number = (id) => {
    if (!numbers.has(id)) {
      numbers.set(id, quotes.length + 1);
      quotes.push(all.get(id));
    }
    return numbers.get(id);
  };
  // Which findings to state: the strongest few per intent, never more than LIMITS.findings overall.
  const stated = [];
  for (const [ii, it] of intents.entries()) {
    const usable = it.findings.filter((f) => f.evidence.length && f.evidence.every((id) => all.has(id)) && f.type !== "gap" && f.type !== "apart" && (!conservative || ruleBacked(f)));
    const perType = new Map();
    for (const f of usable) {
      const k = f.type;
      perType.set(k, (perType.get(k) || 0) + 1);
      if (perType.get(k) > (k === "cause" || k === "method" || k === "together" ? 2 : 1)) continue;
      const need = new Set([...numbers.keys(), ...f.evidence]);
      if (need.size > LIMITS.quotes) continue;
      if (stated.filter((s) => s.ii === ii).length >= 4 || stated.length >= LIMITS.findings) break;
      f.evidence.forEach(number);
      stated.push({ ii, f });
    }
  }
  // Every exact place asked for is shown (a little past the usual quote limit if need be).
  for (const it of intents) for (const g of it.groups) for (const e of g.items) if (e.exact && !g.bridge && quotes.length < LIMITS.quotes + 2 && !numbers.has(e.id)) number(e.id);
  // Every requested source is shown at least once, even with nothing to compare.
  for (const it of intents) for (const g of it.groups) if (!g.bridge && g.items[0] && quotes.length < LIMITS.quotes && !numbers.has(g.items[0].id)) number(g.items[0].id);
  // Conservative: with few readings of its own, a second close passage from a source is shown as well,
  // and a part whose passages only a left-out reading used ("water" [1], "life" [2]) still shows them,
  // as quotes with no reading added.
  if (conservative) {
    for (const it of intents) {
      const shown = it.groups.some((g) => g.items.some((e) => numbers.has(e.id)));
      if (shown) continue;
      const f = it.findings.find((x) => x.evidence.length && x.evidence.every((id) => all.has(id)));
      if (f) for (const id of f.evidence.slice(0, 2)) if (quotes.length < LIMITS.quotes) number(id);
    }
    for (const it of intents) for (const g of it.groups) {
      const [a, b] = g.items;
      if (it.intent.choice) continue;
      if (!g.bridge && a && b && !b.loose && quotes.length < LIMITS.quotes - 1 && !numbers.has(b.id) && (b.score ?? 0) >= 0.85 * (a.score ?? 1)) number(b.id);
    }
  }

  const analysis = [];
  let dropped = 0;
  for (const { ii, f } of stated) {
    const it = intents[ii];
    const ctx = {
      number: (id) => numbers.get(id),
      byId: (id) => all.get(id),
      wordOf: it.wordOf,
      wordIn: (id, s, how = null) => {
        const text = all.get(id)?.text || "";
        for (const raw of text.split(/[^A-Za-z']+/)) {
          const w = raw.replace(/^'+|'+$/g, "");
          if (w && contentStems(w.toLowerCase())[0] === s) return w.toLowerCase();
        }
        // What a passage says a thing is or brings is put in the quote's own word for it ("protects arms",
        // not "protects swords"); an order keeps the question's word ("forbids fighting" for "resist not").
        const asked = String(it.wordOf(s) || s).toLowerCase();
        if (/^(?:protect|praise|blame|warn|without|needed)$/.test(how || "")) {
          for (const raw of text.split(/[^A-Za-z']+/)) if (raw.length >= 3 && raw.toLowerCase().slice(0, 4) !== asked.slice(0, 4) && wordIs(raw, s)) return raw.toLowerCase();
        }
        return it.wordOf(s) || s;
      },
      // Only a word the quote itself has (null otherwise): for lines that say what a quote speaks of.
      wordInOnly: (id, s) => {
        const text = all.get(id)?.text || "";
        for (const raw of text.split(/[^A-Za-z']+/)) {
          const w = raw.replace(/^'+|'+$/g, "");
          if (w && contentStems(w.toLowerCase())[0] === s) return w.toLowerCase();
        }
        return null;
      },
      focus: it.intent.focus,
      focusWord: it.focusWord,
      conservative
    };
    const sentence = sentenceFor(f, ctx);
    if (!sentence) continue;
    const allowed = [plan.question, ...f.evidence.map((id) => all.get(id)?.text), ...f.evidence.map((id) => `${all.get(id)?.title} ${all.get(id)?.citeTitle} ${all.get(id)?.domain}`), ...(f.sides || []).map((s) => s.title), f.label, f.aLabel, f.bLabel, ...(f.labels || []), f.lead?.a?.label, f.lead?.b?.label, f.disagreeOn?.a?.label, f.disagreeOn?.b?.label, ...(f.extra || []).map((x) => x.label)].filter(Boolean).join(" ");
    const bad = ungrounded(sentence, allowed);
    if (bad.length) {
      dropped += 1;
      if (typeof process !== "undefined" && process.env?.REASON_DEBUG) console.error("dropped:", sentence, bad);
      continue;
    }
    // The same point from two passages ("Bible [1] states..." and "Bible [2] states..."): one sentence.
    const key = sentence.replace(/\[\d+\]/g, "[]");
    // Already said for an earlier part of the question: say it once.
    if (analysis.some((x) => x.key === key && x.intent !== ii)) continue;
    const twin = analysis.find((x) => x.intent === ii && x.key === key && x.evidence.length === 1 && f.evidence.length === 1);
    if (twin) {
      const nb = numbers.get(f.evidence[0]);
      twin.text = twin.text.replace(`[${twin.evidence[0]}]`, `[${twin.evidence[0]}][${nb}]`);
      twin.evidence.push(nb);
      continue;
    }
    analysis.push({ intent: ii, type: f.type, text: sentence, evidence: f.evidence.map((id) => numbers.get(id)), strength: f.strength, key });
  }
  // Conflict asked of one source and nothing found pulling apart: say so, with what was read.
  for (const [ii, it] of intents.entries()) {
    if (conservative) break; // "no two contradict" is a reading no rule backs
    if (it.intent.kind !== "conflict" && it.intent.kind !== "agree") continue;
    if ((it.intent.sources || []).length > 1) continue; // two sources asked: "neither agree nor disagree" covers it
    if (analysis.some((a) => a.intent === ii && /tension|verdict/.test(a.type))) continue;
    if (it.findings.some((f) => f.type === "verdict")) continue;
    const g = it.groups.filter((x) => x.items.length && !x.bridge);
    if (g.length !== 1) continue;
    const ids = g[0].items.slice(0, 3).map((e) => e.id).filter((id) => numbers.has(id) || quotes.length < LIMITS.quotes);
    ids.forEach(number);
    const f = { type: "no-self-tension", evidence: ids, title: g[0].source.title };
    const sentence = sentenceFor(f, { number: (id) => numbers.get(id), byId: (id) => all.get(id), wordOf: it.wordOf, wordIn: (id, s) => s, focusWord: it.focusWord });
    if (sentence && !ungrounded(sentence, [plan.question, g[0].source.title, ...ids.map((id) => all.get(id)?.text)].join(" ")).length) {
      analysis.push({ intent: ii, type: f.type, text: sentence, evidence: ids.map((id) => numbers.get(id)), strength: 0.3 });
    }
  }

  // How sure, and what the library does not have.
  const requested = plan.scope === "named" ? plan.sources.length : null;
  const foundSources = new Set(quotes.map((q) => q.sourceId));
  const notes = [];
  const short = [];
  const subject = intents.find((it) => it.intent.focus.length)?.focusWord || "this";
  for (const m of missing) {
    const title = m.catalog?.title || m.title;
    if (m.reason === "not-on-phone") { notes.push(`I could not retrieve ${title}: it is not on this phone.`); short.push(`${title} is not on this phone, so I could not quote it.`); }
    else if (m.reason === "not-in-library") short.push(`${title} is not in your library, so I can't say what it says about ${subject}.`);
    else if (m.reason === "line-not-found") short.push(`I could not find the line "${clip(m.line, 12)}" in any book in your library, so I can't say which book it is from.`);
    else if (m.reason === "no-such-place") notes.push(m.note ? m.note : `${title} has no ${m.ref}.`);
    else if (m.reason === "no-exact-structure") notes.push(`I can't look up an exact place (${m.ref}) in ${title}, so I did not guess one.`);
  }
  const emptyNamed = [];
  // Conservative: a book in the library where no passage was found is a search result, not an absence.
  const cantFind = [];
  for (const [ii, it] of intents.entries()) {
    for (const g of it.groups) {
      if (!g.items.length && !g.bridge && !(it.intent.pair && it.groups.filter((x) => !x.bridge).length === 1)) {
        // A Bible book asked by name is named as asked ("Leviticus"), not as "Bible".
        const book = /^scripture:/.test(g.source.id || "") ? String(g.source.id).slice(10).split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : null;
        const name = book || (g.source.id === "book:kjv" ? "the Bible" : shortTitle(g.source.title));
        if (conservative) {
          // v5: the subject as the question wrote it ("the meek", "punishment for injury"), not search stems.
          const asked = (it.intent.themeOf?.[g.source.id] || it.intent.about || "").trim();
          const said = asked && asked.split(/\s+/).length <= 8 ? asked : it.focusWord;
          const line = `I couldn't find a passage in ${name} on ${said}${intents.length > 1 ? ` for part ${ii + 1}` : ""}.`;
          if (!foundSources.has(g.source.id) && !emptyNamed.some((x) => x.name === name)) emptyNamed.push({ name, word: it.focusWord });
          if (!cantFind.includes(line)) cantFind.push(line);
        } else if (!foundSources.has(g.source.id)) {
          if (!emptyNamed.some((x) => x.name === name)) emptyNamed.push({ name, word: it.focusWord });
        } else if (it.groups.filter((x) => !x.bridge).every((x) => !x.items.length)) {
          // A whole part of the question with nothing found is said plainly, under not enough evidence.
          short.push(`I found nothing on ${it.focusWord} in ${name}${intents.length > 1 ? ` for part ${ii + 1}` : ""}.`);
        } else notes.push(`I found nothing on ${it.focusWord} in ${name}${intents.length > 1 ? ` for part ${ii + 1}` : ""}.`);
      }
    }
    if (it.intent.pair && !it.findings.some((f) => f.type === "together" || f.type === "bridge" || f.type === "link")) {
      const [A, B] = it.intent.pair;
      notes.push(`No passage I read connects ${it.wordOf(A[A.length - 1]) || A[A.length - 1]} and ${it.wordOf(B[B.length - 1]) || B[B.length - 1]}, so I can't say how they relate from these books.`);
    }
  }
  if (!conservative) for (const x of emptyNamed) short.push(`I found nothing on ${x.word} in ${x.name}.`);
  if (conservative && !quotes.length && !short.length && plan.scope === "named" && !cantFind.length) {
    cantFind.push(`I couldn't find a passage on ${subject} in the sources you named.`);
  }
  if (!quotes.length && !short.length && !(conservative && plan.scope === "named")) {
    short.push(plan.scope === "named"
      ? `no passage I read in the sources you named is on ${subject}.`
      : `no passage I read in the books on this phone is on ${subject}.`);
  }
  const strong = analysis.filter((a) => a.strength >= 0.6 && a.type !== "no-self-tension").length;
  const verdicts = analysis.filter((a) => a.type === "verdict");
  const unclearVerdict = intents.some((it) => it.findings.some((f) => f.type === "verdict" && (f.verdict === "unclear" || f.verdict === "gap")));
  const anyMissing = notes.length > 0 || short.length > 0 || emptyNamed.length > 0;
  const weakQuotes = quotes.filter((q) => q.loose || (q.score ?? 1) < 0.55).length;
  const wantsVerdict = intents.some((it) => /^(?:agree|conflict|compare)$/.test(it.intent.kind) || it.intent.against != null);
  let level = "Moderate";
  if (conservative) {
    // High only when every named source and every asked place was quoted, no quote is loose, and the
    // answer has at least one rule-backed line (every line it has is rule-backed in this mode).
    const allFound = !short.length && !cantFind.length && !emptyNamed.length && !missing.length && !plan.described?.length && (!requested || foundSources.size >= requested);
    if (!quotes.length || short.length || cantFind.length) level = "Low";
    else if (allFound && !weakQuotes && analysis.length) level = "High";
    else level = "Moderate";
  } else if (!quotes.length) level = "Low";
  else if (short.length) level = "Low";
  else if (anyMissing && (!strong || foundSources.size < 2 && (requested || 0) >= 2)) level = "Low";
  else if (wantsVerdict && (unclearVerdict || !verdicts.length)) level = strong ? "Moderate" : "Low";
  else if (strong >= 1 && !anyMissing && !weakQuotes && (!wantsVerdict || verdicts.every((v) => v.strength >= 0.8))) level = "High";
  else if (!analysis.length) level = "Low";
  if (!analysis.length && quotes.length && !conservative) notes.push("The quotes are on the subject, but I found nothing in them to compare or connect.");
  if (conservative && wantsVerdict && !verdicts.length && quotes.length) notes.push("I give no verdict: no rule I trust settles it from these quotes, so the quotes are left to speak for themselves.");
  if (weakQuotes) notes.push(`${weakQuotes === 1 ? "One quote is" : `${weakQuotes} quotes are`} only loosely on the topic.`);
  // What was quoted, truthfully: every named source, or which ones had nothing.
  if (requested) {
    const named = [...new Set(intents.flatMap((it) => it.groups.filter((g) => !g.bridge).map((g) => g.source)).filter((x) => foundSources.has(x.id)).map((x) => shortTitle(x.title)))];
    const allQuoted = !emptyNamed.length && foundSources.size >= requested && !missing.some((m) => /^(?:not-in-library|not-on-phone|line-not-found)$/.test(m.reason));
    // v5: a book the question described without naming one here: no claim that every source was quoted.
    if (plan.described?.length) notes.unshift(`${named.length ? `Quoted: ${list(named)}. ` : ""}I couldn't tell which book or saved document you meant by "${plan.described[0].replace(/^(?:the|that|this|an?)\s+/i, "the ")}", so I did not quote it.`);
    else if (!short.length && !cantFind.length && allQuoted) notes.unshift("Every source you named was quoted.");
    // Every source quoted, one part with nothing: say both, plainly.
    else if (allQuoted) notes.unshift(`Every source you named was quoted, but not for every part of the question.`);
    else {
      const none = [...emptyNamed.map((x) => x.name), ...missing.filter((m) => m.reason === "not-in-library" || m.reason === "not-on-phone" || m.reason === "line-not-found").map((m) => (m.reason === "line-not-found" ? "the quoted line" : m.catalog?.title || m.title))];
      notes.unshift(`${named.length ? `Quoted: ${list(named)}. ` : ""}${none.length ? `Nothing quoted from ${list(none)}.` : "Not every source you named was quoted."}`);
    }
  }
  const confidence = { level, notes, requested, found: foundSources.size };

  const opener = intents.length > 1
    ? `You asked ${intents.length} things: ${intents.map((it, i) => `(${i + 1}) ${it.intent.text.replace(/[?.!]+$/, "")}`).join("; ")}.`
    : `You asked: ${intents[0]?.intent.text.replace(/[?.!]+$/, "")}.`;
  const quoteLines = quotes.map((q, i) => `[${i + 1}] ${quoted(q.text)} (${q.title}, ${q.where})`);
  const analysisLines = analysis.map((a) => `• ${intents.length > 1 ? `(${a.intent + 1}) ` : ""}${a.text}`);
  const sections = [
    { title: null, text: opener },
    quotes.length ? { title: "From the sources (quoted as written)", text: quoteLines.join("\n") } : null,
    quotes.length
      ? (analysisLines.length || !conservative ? { title: "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)", text: analysisLines.length ? analysisLines.join("\n") : "I have nothing to add beyond the quotes." } : null)
      : null,
    cantFind.length ? { title: "What I couldn't find", text: cantFind.join("\n") } : null,
    short.length ? { title: "Not enough evidence in your library", text: short.map((x) => `Not enough evidence in your library: ${x.replace(/^[a-z]/, (c) => c)}`).join("\n") } : null,
    { title: "How sure", text: `${level}. ${notes.join(" ")}`.trim() }
  ].filter(Boolean);
  const text = sections.map((s) => (s.title ? `${s.title}:\n${s.text}` : s.text)).join("\n\n");
  const display = sections.filter((s) => !/^From the sources/.test(s.title || "")).map((s) => (s.title ? `${s.title}:\n${s.text}` : s.text)).join("\n\n");
  for (const a of analysis) delete a.key;
  return { text, display, sections, quotes, analysis, confidence, dropped, insufficient: short.length > 0, nothingFound: !quotes.length, cantFind, mode: conservative ? "conservative" : "full" };
}
