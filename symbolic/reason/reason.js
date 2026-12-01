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
import { planReasoning } from "./plan.js";
import { candidatesFor, gatherCandidates, resolveTargets, selectEvidence } from "./evidence.js";
import { alignIntent } from "./align.js";
import { synthesize } from "./synthesize.js";
import { contentStems } from "./claims.js";

export const REASON_VERSION = "nr1";

function surface(s, items, question) {
  for (const text of [question, ...items.map((e) => e.text)]) {
    for (const raw of String(text || "").split(/[^A-Za-z']+/)) if (raw && contentStems(raw.toLowerCase())[0] === s) return raw.toLowerCase();
  }
  return null;
}

/** Phase 1 (sync). lib: { verses: Map, plain: [source], scripture: { index, passages } | null }. */
export function reasonCandidates(plan, lib, { queryVector = null } = {}) {
  const gathered = gatherCandidates(plan, lib, { queryVector });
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
          const candidates = candidatesFor(target.source, side, { queryVector, scripture: lib?.scripture, k: 3 }).filter((c) => c.cov >= 1);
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
export function reasonCompose(plan, gathered, { queryVector = null, passageVector = null, vectorOf = null } = {}) {
  const slots = selectEvidence(gathered, { queryVector, passageVector, plan });
  const intents = plan.intents.map((intent, ii) => {
    const mine = slots.filter((s) => s.intent === ii);
    const groups = mine.map((s) => ({ source: s.target.source, items: s.evidence }));
    const al = alignIntent(intent, groups, { vectorOf });
    // Bridge: only when no passage named both ideas.
    if (intent.pair && !al.findings.some((f) => f.type === "together")) {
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
        al.findings = al.findings.filter((f) => f.type !== "apart");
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
      focusWord: (intent.pair ? focusWords.slice(0, 2) : focusWords.slice(0, 3)).join(" and ") || "this"
    };
  });
  // Bridge items live in their own group for numbering; requested-source gaps are per real source only.
  const forWriting = intents.map((it) => ({ ...it, groups: it.groups }));
  const written = synthesize(plan, forWriting, { missing: gathered.missing });
  const first = written.quotes.find((q) => q.readerId);
  const citations = written.quotes.map((q, i) => ({ n: i + 1, sourceId: q.sourceId, sourceName: q.citeTitle || q.title, title: q.title, ref: q.where, page: q.page, readerId: q.readerId, chunkId: q.chunkId, start: q.start, end: q.end, verified: q.verified, exact: Boolean(q.exact) }));
  return {
    answered: written.quotes.length > 0,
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
      missing: (gathered.missing || []).map((m) => ({ source: m.catalog?.title || m.title, reason: m.reason, ref: m.ref || null })),
      dropped: written.dropped
    },
    hits: written.quotes.map((q) => ({ kind: "reasoned", symbol: q.where, text: q.text, title: q.title, source: q.citeTitle || q.title, score: q.score ?? 1 })),
    symbol: written.quotes[0]?.where || null
  };
}

/** Both phases with whatever vectors are already at hand (box CLI, tests, ask.js). */
export function reasonAnswer(question, lib, { entries = [], plan = null, queryVector = null, passageVector = null, vectorOf = null } = {}) {
  const p = plan || planReasoning(question, { entries });
  if (!p) return null;
  const gathered = reasonCandidates(p, lib, { queryVector });
  return reasonCompose(p, gathered, { queryVector, passageVector, vectorOf });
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

export { planReasoning };
