// Yehsa's native reasoning layer (no language model). docs/reasoning.md has the design.
//
//   plan      planReasoning(question)            intents, named sources, exact places   (plan.js)
//   evidence  reasonCandidates / selectEvidence  word index + meaning index, verified   (evidence.js)
//   claims    readClaim per sentence             negation, modality, cause, definition  (claims.js)
//   align     alignIntent per intent             agree / tension / cause / relate ...   (align.js)
//   write     synthesize                         quotes, analysis with [n], how sure    (synthesize.js)
//
// Two phases so the caller can embed in between: reasonCandidates() (sync) returns the sentences that
// still need a meaning vector; the caller embeds them (one batch) and calls reasonCompose(). Without
// an embedder, reasonCompose() runs on the word index alone. Pure: no storage, no network, no clock.
// Never on getMappedAction's path.
import { bridges } from "./graph.js";
import { planReasoning, probePlan, singleSourceReads } from "./plan.js";
import { candidatesFor, gatherCandidates, resolveTargets, selectEvidence } from "./evidence.js";
import { alignIntent } from "./align.js";
import { verdictOf, sideStance } from "./verdict.js";
import { NEW_RULE, OLD_RULE } from "./stance.js";
import { synthesize, DEFAULT_REASON_MODE } from "./synthesize.js";
import { contentStems, phraseBetween } from "./claims.js";
import { docFreq } from "./graph.js";

const LINK_LIGHT = new Set("shall unto upon also thou thee thy hath doth said saith come came made make many great like every even things thing which there their them they this that with from have been were what when will would into more most such only other some than then very".split(" "));

/** A third word that one passage about A and another about B both use: the link in what was read. */
function linkThrough(aItems, bItems, a, b) {
  let best = null;
  for (const x of aItems) {
    for (const y of bItems) {
      if (x.id === y.id) continue;
      for (const z of x.claim.set) {
        if (z === a || z === b || z.length < 4 || LINK_LIGHT.has(z) || !y.claim.set.has(z)) continue;
        const df = docFreq(z);
        if (!df || df > 1500) continue;
        const pa = phraseBetween(x.text, a, z, 10);
        const pb = phraseBetween(y.text, z, b, 10);
        if (!pa || !pb) continue;
        const score = (x.score || 0) + (y.score || 0) - Math.log10(df + 1) * 0.15;
        if (!best || score > best.score) best = { z, x, y, pa, pb, score };
      }
    }
  }
  return best;
}

// "artificial intelligence", not "artificial and intelligence", when the words stand together in the question.
function joinFocus(ws, question) {
  if (ws.length < 2) return ws[0] || "";
  const q = String(question || "").toLowerCase();
  const phrase = ws.join(" ");
  if (q.includes(phrase.toLowerCase())) return phrase;
  return ws.join(" and ");
}

const VERDICT_KINDS = /^(?:agree|conflict|compare)$/;
const label = (title) => String(title || "").replace(/\s*\((?:Legge|Muller|Arnold|Mead|Williams, 1862|KJV)\)\s*/g, " ").replace(/\s+/g, " ").trim();

/** Merge an intent's real (non-bridge) groups by source. */
function sourceSides(it) {
  const m = new Map();
  for (const g of it.groups) {
    if (g.bridge) continue;
    if (!m.has(g.source.id)) m.set(g.source.id, { label: label(g.source.title), sourceId: g.source.id, items: [] });
    const side = m.get(g.source.id);
    for (const e of g.items) if (!side.items.some((x) => x.id === e.id)) side.items.push(e);
  }
  // A Bible book is named by its book ("Romans"), not "Bible".
  for (const side of m.values()) if (/^scripture:/.test(side.sourceId) && side.items[0]) side.label = String(side.items[0].title || "").split(", ")[1] || side.label;
  return [...m.values()];
}

/**
 * Stance findings: a verdict per agree/conflict/compare part (and per part weighed against an
 * earlier one), and a "says" line for each source the verdict does not already cover. Word-matching
 * findings (emphasis, shared words, dictionary opposites) give way to a verdict.
 */
function addVerdicts(plan, intents, { sim = null } = {}) {
  for (const it of intents) {
    const intent = it.intent;
    const sides = sourceSides(it);
    let v = null;
    if (intent.against != null && intents[intent.against]) {
      const P = intents[intent.against];
      const pItems = sourceSides(P).flatMap((s) => s.items);
      const pIds = new Set(pItems.map((e) => e.id));
      const qAll = sides.flatMap((s) => s.items);
      const qOwn = qAll.filter((e) => !pIds.has(e.id));
      const qItems = qOwn.length ? qOwn : qAll;
      const name = (x, fb) => x.intent.speakers?.[0]?.name || fb;
      v = verdictOf([
        { label: name(P, label(sourceSides(P)[0]?.label) || "the first part"), sourceId: null, items: pItems },
        { label: name(it, sides[0]?.label || "the second part"), sourceId: null, items: qItems }
      ], [...new Set([...intent.focus, ...P.intent.focus])], { against: true, sim });
      if (v) {
        // The earlier part's passages are read here too: put them in this part's groups for numbering.
        const known = new Set(sides.flatMap((s) => s.items.map((e) => e.id)));
        const need = pItems.filter((e) => v.evidence.includes(e.id) && !known.has(e.id));
        if (need.length) it.groups.push({ source: { id: "against", title: "against" }, items: need, bridge: true });
      }
    } else if (VERDICT_KINDS.test(intent.kind) || plan.why === "agreement or conflict" && (intent.sources || []).length >= 2) {
      // A source this part shares with an earlier one ("What does the Second Amendment say, and does
      // the Tao agree?"): what was read for it there is its side here too.
      for (const id of intent.sources || []) {
        const before = intents.slice(0, intents.indexOf(it)).flatMap((x) => sourceSides(x)).filter((s) => s.sourceId === id).flatMap((s) => s.items);
        if (!before.length) continue;
        let side = sides.find((s) => s.sourceId === id);
        if (!side) { side = { label: before[0] && /^scripture:/.test(id) ? String(before[0].title || "").split(", ")[1] : label(before[0].citeTitle || before[0].title), sourceId: id, items: [] }; sides.push(side); }
        const extra = before.filter((e) => !side.items.some((x) => x.id === e.id));
        side.items = side.items.length ? [...side.items, ...extra] : extra;
        if (extra.length) it.groups.push({ source: { id: `earlier:${id}`, title: "earlier" }, items: extra, bridge: true });
      }
      if (sides.length >= 2) {
        const own = (s) => (intent.speakers || []).find((p) => p.sourceId === s.sourceId || p.sourceId === "book:kjv" && /^scripture:/.test(s.sourceId || ""))?.name || null;
        v = verdictOf(sides.map((s) => ({ ...s, speaker: own(s), terms: intent.focusBy?.[s.sourceId] || null })), intent.focus, { sim });
      } else if (sides.length === 1) {
        const items = sides[0].items;
        const old = items.find((e) => OLD_RULE.test(e.text));
        if (old && items.some((e) => e.id !== old.id && NEW_RULE.test(e.text))) {
          v = verdictOf([{ ...sides[0], items: [old] }, { ...sides[0], items: items.filter((e) => e.id !== old.id) }], intent.focus, { against: true });
        }
        // v5: two exact places in one book ("Psalm 150:6 and Psalm 117:1") are two sides.
        const exact = items.filter((e) => e.exact);
        const at = (e) => (/\d+:\d+(?:-\d+)?/.exec(String(e.where || "")) || [""])[0];
        if (!v && exact.length >= 2 && new Set(exact.map(at)).size >= 2) {
          v = verdictOf(exact.slice(0, 3).map((e) => ({ label: `${sides[0].label} ${at(e)}`.trim(), sourceId: `${sides[0].sourceId}#${at(e)}`, items: [e] })), intent.focus, { sim });
        }
      }
    }
    const covered = new Set(v ? v.evidence : []);
    const says = [];
    if (!v || v.verdict === "unclear" || v.verdict === "gap") {
      for (const s of sides) {
        if (!s.items.length || s.items.some((e) => covered.has(e.id))) continue;
        const sp = (intent.speakers || []).find((p) => p.sourceId === s.sourceId)?.name || null;
        const st = sideStance(s.items, intent.focusBy?.[s.sourceId] || intent.focus, sp);
        const pick = [...st.values()].find((x) => x.sign)?.pick;
        if (pick) says.push({ type: "says", evidence: [pick.id], how: pick.how, phrase: pick.phrase, term: pick.term, voice: pick.voice, strength: 0.5 });
      }
    }
    const WORDY = v ? /^(?:emphasis|agree|tension|contrast|self-tension|no-self-tension)$/ : /^emphasis$/;
    it.findings = [...(v ? [v] : []), ...says, ...it.findings.filter((f) => !WORDY.test(f.type))];
  }
}

export const REASON_VERSION = "nr5";

// The word as written: in the quotes first (so "speaks of X" names a word the quote has), then the question.
function surface(s, items, question) {
  for (const text of [...items.map((e) => e.text), question]) {
    for (const raw of String(text || "").split(/[^A-Za-z']+/)) {
      const w = raw.replace(/^'+|'+$/g, "");
      if (w && contentStems(w.toLowerCase())[0] === s) return w.toLowerCase();
    }
  }
  return null;
}

/** Phase 1 (sync). lib: { verses: Map, plain: [source], scripture: { index, passages } | null }. */
export function reasonCandidates(plan, lib, { queryVector = null, intentVectors = null } = {}) {
  const gathered = gatherCandidates(plan, lib, { queryVector, intentVectors });
  // Two ideas asked about together: also look for a third idea each one travels with (the concept
  // graph), so a link can be shown through it when no passage names both.
  gathered.bridgeSlots = [];
  const { targets } = resolveTargets(plan, lib);
  plan.intents.forEach((intent, ii) => {
    if (!intent.pair) return;
    const a = intent.pair[0][intent.pair[0].length - 1];
    const b = intent.pair[1][intent.pair[1].length - 1];
    for (const [z] of bridges(a, b, { k: 2 })) {
      for (const side of [[a, z], [z, b]]) {
        for (const target of targets) {
          if (plan.scope === "named" && !intent.sources.includes(target.catalog?.id)) continue;
          const candidates = candidatesFor(target.source, side, { queryVector: intentVectors?.[ii] || queryVector, scripture: lib?.scripture, k: 3 }).filter((c) => c.cov >= 1);
          if (candidates.length) gathered.bridgeSlots.push({ intent: ii, z, side, target, candidates });
        }
      }
    }
  });
  for (const s of gathered.bridgeSlots) for (const c of s.candidates) if (c.cos == null) gathered.needVectors.push(c.text);
  gathered.needVectors = [...new Set(gathered.needVectors)];
  return gathered;
}

/** Phase 2 (sync): evidence, findings, the written answer. Returns the chat result shape. */
export function reasonCompose(plan, gathered, { queryVector = null, passageVector = null, vectorOf = null, termSim = null, mode = DEFAULT_REASON_MODE } = {}) {
  const slots = selectEvidence(gathered, { queryVector, passageVector, plan });
  const intents = plan.intents.map((intent, ii) => {
    const mine = slots.filter((s) => s.intent === ii);
    const groups = mine.filter((s) => !s.side || s.side === "both").map((s) => ({ source: s.target.source, items: s.evidence }));
    const sideA = mine.filter((s) => s.side === "a").flatMap((s) => s.evidence);
    const sideB = mine.filter((s) => s.side === "b").flatMap((s) => s.evidence);
    const al = alignIntent(intent, groups, { vectorOf });
    // Two ideas no passage names together: look for a third word linking them in what was read, and
    // otherwise show each idea on its own and say the link is not shown.
    if (intent.pair && !al.findings.some((f) => f.type === "together")) {
      const a = intent.pair[0][intent.pair[0].length - 1];
      const b = intent.pair[1][intent.pair[1].length - 1];
      const link = linkThrough(sideA, sideB, a, b);
      if (link) {
        groups.push({ source: { id: `link:${link.z}`, title: "link" }, items: [link.x, link.y], bridge: true });
        al.findings.unshift({ type: "link", evidence: [link.x.id, link.y.id], aPhrase: link.pa, bPhrase: link.pb, aWord: surface(a, [link.x], plan.question) || a, bWord: surface(b, [link.y], plan.question) || b, zWord: surface(link.z, [link.x], "") || link.z, strength: 0.55 });
        al.findings = al.findings.filter((f) => f.type !== "apart");
      } else if (sideA[0] && sideB.find((y) => y.id !== sideA[0].id)) {
        const y = sideB.find((e) => e.id !== sideA[0].id);
        groups.push({ source: { id: "separate", title: "separate" }, items: [sideA[0], y], bridge: true });
        al.findings.push({ type: "separate", evidence: [sideA[0].id, y.id], a, b, aWord: surface(a, [sideA[0]], plan.question) || a, bWord: surface(b, [y], plan.question) || b, strength: 0.2 });
      }
    }
    // Bridge: only when no passage named both ideas.
    if (intent.pair && !al.findings.some((f) => f.type === "together" || f.type === "link")) {
      const a = intent.pair[0][intent.pair[0].length - 1];
      const b = intent.pair[1][intent.pair[1].length - 1];
      const bs = (gathered.bridgeSlots || []).filter((s) => s.intent === ii);
      for (const z of [...new Set(bs.map((s) => s.z))]) {
        const left = bs.filter((s) => s.z === z && s.side[0] === a).flatMap((s) => s.candidates).sort((x, y) => (y.cos || 0) - (x.cos || 0))[0];
        const right = bs.filter((s) => s.z === z && s.side[1] === b).flatMap((s) => s.candidates).filter((c) => c.id !== left?.id).sort((x, y) => (y.cos || 0) - (x.cos || 0))[0];
        if (!left || !right || !left.verified || !right.verified) continue;
        const items = [left, right].map((c) => ({ ...c, claim: { set: new Set(contentStems(c.raw)), negScope: new Set(), modality: "statement" }, score: c.cov }));
        groups.push({ source: { id: `bridge:${z}`, title: "bridge" }, items, bridge: true });
        al.findings.unshift({
          type: "bridge",
          evidence: items.map((x) => x.id),
          aWord: surface(a, items, plan.question) || a,
          bWord: surface(b, items, plan.question) || b,
          zWord: surface(z, items, "") || z,
          strength: 0.55
        });
        al.findings = al.findings.filter((f) => f.type !== "apart" && f.type !== "separate");
        break;
      }
    }
    const items = groups.flatMap((g) => g.items);
    const focusWords = intent.focus.map((s) => surface(s, items, plan.question) || s);
    return {
      intent,
      groups: groups.filter((g) => !g.bridge || g.items.length),
      findings: al.findings,
      wordOf: (s) => surface(s, items, plan.question) || al.wordOf(s),
      focusWord: joinFocus(intent.pair ? focusWords.slice(0, 2) : focusWords.slice(0, 3), plan.question) || "this"
    };
  });
  addVerdicts(plan, intents, { sim: termSim });
  // Bridge items live in their own group for numbering; requested-source gaps are per real source only.
  const forWriting = intents.map((it) => ({ ...it, groups: it.groups }));
  const written = synthesize(plan, forWriting, { missing: gathered.missing, mode });
  const first = written.quotes.find((q) => q.readerId);
  const citations = written.quotes.map((q, i) => ({ n: i + 1, sourceId: q.sourceId, sourceName: q.citeTitle || q.title, title: q.title, ref: q.where, page: q.page, readerId: q.readerId, chunkId: q.chunkId, start: q.start, end: q.end, verified: q.verified, exact: Boolean(q.exact) }));
  return {
    answered: written.quotes.length > 0 || written.insufficient || written.cantFind.length > 0,
    voiced: true,
    kind: "reasoned",
    noOffer: true,
    text: written.text,
    display: written.display,
    sections: written.sections,
    source: [...new Set(written.quotes.map((q) => q.citeTitle || q.title))].join("; "),
    citations,
    passages: written.quotes.map((q, i) => ({ n: i + 1, text: q.text, title: q.title, where: q.where, readerId: q.readerId, page: q.page, exact: Boolean(q.exact) })),
    reader: first ? { bookId: first.readerId, page: first.page || 1, title: first.citeTitle || first.title } : null,
    confident: written.confidence.level === "High",
    reasoning: {
      version: REASON_VERSION,
      why: plan.why,
      scope: plan.scope,
      intents: plan.intents.map((i) => ({ kind: i.kind, text: i.text, focus: i.focus, pair: i.pair, sources: i.sources })),
      analysis: written.analysis,
      findings: intents.map((it) => it.findings.map((f) => ({ type: f.type, evidence: f.evidence, strength: f.strength }))),
      confidence: written.confidence,
      verdicts: intents.map((it) => it.findings.filter((f) => f.type === "verdict").map((f) => ({ verdict: f.verdict, how: f.how || null }))),
      insufficient: written.insufficient,
      nothingFound: written.nothingFound,
      cantFind: written.cantFind,
      mode: written.mode,
      missing: (gathered.missing || []).map((m) => ({ id: m.catalog?.id || m.id || null, source: m.catalog?.title || m.title, reason: m.reason, ref: m.ref || null })),
      dropped: written.dropped
    },
    hits: written.quotes.map((q) => ({ kind: "reasoned", symbol: q.where, text: q.text, title: q.title, source: q.citeTitle || q.title, score: q.score ?? 1 })),
    symbol: written.quotes[0]?.where || null
  };
}

/** Both phases with whatever vectors are already at hand (box CLI, tests, ask.js). */
export function reasonAnswer(question, lib, { entries = [], plan = null, queryVector = null, passageVector = null, vectorOf = null, mode = DEFAULT_REASON_MODE } = {}) {
  const p = plan || planReasoning(question, { entries });
  if (!p) return null;
  const gathered = reasonCandidates(p, lib, { queryVector });
  return reasonCompose(p, gathered, { queryVector, passageVector, vectorOf, mode });
}

/** A vector for any evidence item: scripture rows from the int8 index, others from the cache. */
export function evidenceVectors(scripture, passageVector) {
  return (e) => {
    const row = /^v(\d+)$/.exec(String(e?.chunkId || ""));
    if (row && scripture?.index && e.start === 0) {
      const r = Number(row[1]);
      const { dims, scales, data } = scripture.index;
      if (r < scripture.index.rows) {
        const v = new Float32Array(dims);
        const base = r * dims;
        for (let i = 0; i < dims; i += 1) v[i] = data[base + i] * scales[r];
        return v;
      }
    }
    return typeof passageVector === "function" ? passageVector(e?.text) : null;
  };
}

/** A probe (probePlan) answers only when the one named source has nothing at all on the subject. */
export function probeSaysNone(result) {
  // Nothing quoted: either a true absence (not enough evidence) or a search that found no passage
  // ("I couldn't find a passage in ..."). Either way the probe's answer is shown, not the core path.
  return Boolean(result && (result.reasoning?.insufficient || result.reasoning?.nothingFound) && !(result.passages || []).length);
}

export { planReasoning, probePlan, singleSourceReads };
