// Native reasoning, step 6: write the answer from the findings.
//   From the sources   verbatim quotes, numbered, each with its citation and reader place
//   Yehsa's analysis   one short sentence per finding, ending with the quote numbers it rests on
//   How sure           what was and was not found, and how strong the findings are
// Every analysis sentence is a fixed template whose open slots take only words from the cited quotes,
// the question, or source names. checkGrounding() re-reads each sentence against exactly those words
// and drops any sentence that has a word from anywhere else. Pure.
import { contentStems, phraseAround, phraseBetween } from "./claims.js";
import { quoted } from "../reasoning/quote_clean.js";

export const LIMITS = Object.freeze({ quotes: 7, findings: 6, phraseWords: 9 });

// Every word the templates below may use on their own. Anything else must come from a cited quote,
// the question, or a source title.
const TEMPLATE_VOCAB = new Set(("you asked from the sources quoted as written yehsa's analysis my reading of quotes above not a verdict any text states "
  + "how sure high moderate low both and connect connects with speak speaks of approval disapproval make makes closely similar points about by meaning shared wording "
  + "on in pull pulls different directions one the other this may reflect context rather than real contradiction says while these point opposite "
  + "dictionary treats as opposites they differ emphasis ties tie to gives cause comes leads lead according trace traces name names way ways deal defines define "
  + "links link them effect sets against together negated same pair appears kinds kind book books i found no passage that meet through within apart "
  + "forbids commands negates it read contradict each proof none exist elsewhere passages every source named was were could retrieve nothing there is "
  + "rests rest which shows language authors meant thing fuller change quotation quote is only so i won't compare what have phone this asked "
  + "lists synonyms place has an for intent part parts question questions also does do say words word use uses using whose where second first third fourth "
  + "and/or or but at most two three four five six seven fewer those that's it's isn't don't can't did didn't loosely topic their own all requested sources"
  + " library whole across domains domain field manual notes philosophy scripture history law reference document"
  + " negates does clearly agree disagree neither nor emphasise be being without treat something get better between shown here has states outright idea ideas own on its separately each either neither").split(/\s+/));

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

function shortTitle(title) {
  return String(title || "").replace(/\s*\((?:Legge|Muller|Arnold|Mead|Williams, 1862|KJV)\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

/** One finding -> one sentence (or null when its words cannot be taken from the quotes). */
function sentenceFor(f, ctx) {
  const n = (id) => `[${ctx.number(id)}]`;
  const t = (id) => shortTitle(ctx.byId(id)?.citeTitle || ctx.byId(id)?.title);
  const ph = (id, s) => phraseAround(ctx.byId(id)?.text, s, LIMITS.phraseWords);
  const w = (s) => ctx.wordOf(s) || s;
  const F = ctx.focusWord;
  switch (f.type) {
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
export function synthesize(plan, intents, { missing = [] } = {}) {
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
    const usable = it.findings.filter((f) => f.evidence.length && f.evidence.every((id) => all.has(id)) && f.type !== "gap" && f.type !== "apart");
    const perType = new Map();
    for (const f of usable) {
      const k = f.type;
      perType.set(k, (perType.get(k) || 0) + 1);
      if (perType.get(k) > (k === "cause" || k === "method" || k === "together" ? 2 : 1)) continue;
      const need = new Set([...numbers.keys(), ...f.evidence]);
      if (need.size > LIMITS.quotes) continue;
      if (stated.filter((s) => s.ii === ii).length >= 3 || stated.length >= LIMITS.findings) break;
      f.evidence.forEach(number);
      stated.push({ ii, f });
    }
  }
  // Every requested source is shown at least once, even with nothing to compare.
  for (const it of intents) for (const g of it.groups) if (!g.bridge && g.items[0] && quotes.length < LIMITS.quotes && !numbers.has(g.items[0].id)) number(g.items[0].id);

  const analysis = [];
  let dropped = 0;
  for (const { ii, f } of stated) {
    const it = intents[ii];
    const ctx = {
      number: (id) => numbers.get(id),
      byId: (id) => all.get(id),
      wordOf: it.wordOf,
      wordIn: (id, s) => {
        const text = all.get(id)?.text || "";
        for (const raw of text.split(/[^A-Za-z']+/)) {
          const w = raw.replace(/^'+|'+$/g, "");
          if (w && contentStems(w.toLowerCase())[0] === s) return w.toLowerCase();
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
      focusWord: it.focusWord
    };
    const sentence = sentenceFor(f, ctx);
    if (!sentence) continue;
    const allowed = [plan.question, ...f.evidence.map((id) => all.get(id)?.text), ...f.evidence.map((id) => `${all.get(id)?.title} ${all.get(id)?.citeTitle} ${all.get(id)?.domain}`), ...(f.sides || []).map((s) => s.title)].join(" ");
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
    if (it.intent.kind !== "conflict" && it.intent.kind !== "agree") continue;
    if ((it.intent.sources || []).length > 1) continue; // two sources asked: "neither agree nor disagree" covers it
    if (analysis.some((a) => a.intent === ii && /tension/.test(a.type))) continue;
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

  // Agreement asked of two or more sources and neither found: say that plainly.
  for (const [ii, it] of intents.entries()) {
    if (it.intent.kind !== "conflict" && it.intent.kind !== "agree") continue;
    const g = it.groups.filter((x) => x.items.length && !x.bridge);
    if (g.length < 2) continue;
    if (analysis.some((a) => /^(?:agree|tension|contrast|cause-agree)$/.test(a.type))) continue;
    const ids = g.slice(0, 2).map((x) => x.items[0].id);
    if (!ids.every((id) => numbers.has(id)) && quotes.length + ids.filter((id) => !numbers.has(id)).length > LIMITS.quotes) continue;
    ids.forEach(number);
    const [a, b] = ids;
    const sentence = `In what I read, ${shortTitle(all.get(a).citeTitle || all.get(a).title)} [${numbers.get(a)}] and ${shortTitle(all.get(b).citeTitle || all.get(b).title)} [${numbers.get(b)}] neither clearly agree nor clearly disagree on ${it.focusWord}.`;
    const bad = ungrounded(sentence, [plan.question, ...ids.map((id) => `${all.get(id).text} ${all.get(id).title} ${all.get(id).citeTitle}`)].join(" "));
    if (bad.length) dropped += 1;
    if (bad.length && typeof process !== "undefined" && process.env?.REASON_DEBUG) console.error("dropped:", sentence, bad);
    if (!bad.length) {
      analysis.push({ intent: ii, type: "no-verdict", text: sentence, evidence: ids.map((id) => numbers.get(id)), strength: 0.3 });
    }
  }

  // How sure.
  const requested = plan.scope === "named" ? plan.sources.length : null;
  const foundSources = new Set(quotes.map((q) => q.sourceId));
  const notes = [];
  for (const m of missing) {
    const title = m.catalog?.title || m.title;
    if (m.reason === "not-on-phone") notes.push(`I could not retrieve ${title}: it is not on this phone.`);
    else if (m.reason === "no-such-place") notes.push(m.note ? m.note : `${title} has no ${m.ref}.`);
    else if (m.reason === "no-exact-structure") notes.push(`I can't look up an exact place (${m.ref}) in ${title}, so I did not guess one.`);
  }
  for (const [ii, it] of intents.entries()) {
    for (const g of it.groups) {
      if (!g.items.length && !g.bridge && !(it.intent.pair && it.groups.filter((x) => !x.bridge).length === 1)) notes.push(`I found nothing on ${it.focusWord} in ${shortTitle(g.source.title)}${intents.length > 1 ? ` for part ${ii + 1}` : ""}.`);
    }
    if (it.intent.pair && !it.findings.some((f) => f.type === "together" || f.type === "bridge" || f.type === "link")) {
      const [A, B] = it.intent.pair;
      notes.push(`No passage I read connects ${it.wordOf(A[A.length - 1]) || A[A.length - 1]} and ${it.wordOf(B[B.length - 1]) || B[B.length - 1]}, so I can't say how they relate from these books.`);
    }
  }
  const strong = analysis.filter((a) => a.strength >= 0.6 && a.type !== "no-self-tension").length;
  const anyMissing = notes.length > 0;
  const weakQuotes = quotes.filter((q) => (q.score ?? 1) < 0.55).length;
  let level = "Moderate";
  if (!quotes.length) level = "Low";
  else if (anyMissing && (!strong || foundSources.size < 2 && (requested || 0) >= 2)) level = "Low";
  else if (strong >= 1 && !anyMissing && !weakQuotes) level = "High";
  else if (!analysis.length) level = "Low";
  if (!analysis.length && quotes.length) notes.push("The quotes are on the subject, but I found nothing in them to compare or connect.");
  if (analysis.some((a) => a.type === "agree" && !/get the better of|being without|speak against/.test(a.text))) notes.push("Shared wording shows similar language, not that the authors meant the same thing.");
  if (weakQuotes) notes.push(`${weakQuotes === 1 ? "One quote is" : `${weakQuotes} quotes are`} only loosely on the topic.`);
  if (requested && foundSources.size && foundSources.size === requested && !anyMissing) notes.unshift("Every source you named was quoted.");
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
      ? { title: "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)", text: analysisLines.length ? analysisLines.join("\n") : "I have nothing to add beyond the quotes." }
      : { title: "Yehsa's analysis", text: "Not enough evidence: no passage I read in the sources you named is on this, so I have nothing to compare or connect." },
    { title: "How sure", text: `${level}. ${notes.join(" ")}`.trim() }
  ].filter(Boolean);
  const text = sections.map((s) => (s.title ? `${s.title}:\n${s.text}` : s.text)).join("\n\n");
  const display = sections.filter((s) => !/^From the sources/.test(s.title || "")).map((s) => (s.title ? `${s.title}:\n${s.text}` : s.text)).join("\n\n");
  for (const a of analysis) delete a.key;
  return { text, display, sections, quotes, analysis, confidence, dropped };
}
