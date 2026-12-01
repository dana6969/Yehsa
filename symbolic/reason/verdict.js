// Native reasoning: do two sides (two books, or a rule and the answer to it) agree, disagree, or
// neither, on what was asked? Read from stance (stance.js), not from shared words:
//   reversal   one side states a rule and the other answers it ("it hath been said ..." / "But I say unto you ...")
//   means      one says "by X, not by Y", the other "by Y, not by X" (justified by faith / by works)
//   stance     each side's stance on the subject: same sign agree, opposite sign disagree; both kinds -> partly
//   unclear    both speak of it but take no side the rules can read; gap: one side has nothing
// Findings carry the evidence ids and the verbatim phrases they rest on. Pure.
import { contentStems } from "./claims.js";
import { NEW_RULE, OLD_RULE, meansOf, related, sameThing, stanceOn, voiceOf } from "./stance.js";

// Two question words the meaning model puts this close are taken as one subject.
const ALIGN_COS = 0.8;

// nr3: every label stance.js gives is a strict, local cue; all count.
const STRONG = new Set(["forbid", "refuse", "command", "protect", "overcome", "without", "means", "needed", "not-means", "avoid", "warn", "praise", "blame"]);

/** Each side's stance on each term: Map(term -> { sign, mixed, pick: { id, pol, how, phrase } }). */
// A side asked about one speaker ("Krishna in the Gita") reads only words not given to someone else in
// the same passage ("So spake Arjuna ... 'I will not fight!'"); a stance from named words carries the name.
export function sideStance(items, terms, speaker = null) {
  const out = new Map();
  for (const t of terms) {
    const got = [];
    for (const e of items) {
      const st = stanceOn(e.text, t);
      if (!st.pol) continue;
      const voice = voiceOf(e.text, st.phrase);
      if (speaker && voice && voice.toLowerCase() !== String(speaker).toLowerCase()) continue;
      got.push({ id: e.id, term: t, ...st, voice: voice || null, strong: STRONG.has(st.how), score: (e.score || 0) + (e.exact ? 0.5 : 0) });
    }
    if (!got.length) continue;
    const strong = got.filter((g) => g.strong);
    const pool = strong.length ? strong : got;
    const plus = pool.filter((g) => g.pol > 0).length;
    const minus = pool.filter((g) => g.pol < 0).length;
    const sign = plus && !minus ? 1 : minus && !plus ? -1 : plus > minus * 2 ? 1 : minus > plus * 2 ? -1 : 0;
    const pick = pool.filter((g) => g.pol === sign).sort((a, b) => b.score - a.score)[0] || pool[0];
    out.set(t, { sign, mixed: Boolean(plus && minus), strong: Boolean(strong.length), pick });
  }
  return out;
}

function meansSide(items) {
  const pos = [];
  const neg = [];
  for (const e of items) {
    const m = meansOf(e.text);
    for (const w of m.pos) pos.push({ w, id: e.id, phrase: m.posPhrase });
    for (const w of m.neg) neg.push({ w, id: e.id, phrase: m.negPhrase });
  }
  return { pos, neg };
}

function sharedRun(a, b, n) {
  const w = (t) => String(t || "").toLowerCase().split(/[^a-z']+/).filter((x) => x && !/^(?:a|an|the)$/.test(x));
  const A = w(a);
  const B = w(b).join(" ");
  for (let i = 0; i + n <= A.length; i += 1) if (new RegExp(`\\b${A.slice(i, i + n).join(" ")}\\b`).test(B)) return true;
  return false;
}

function overlapStems(a, b) {
  const A = new Set(contentStems(a).filter((s) => s.length >= 3));
  return contentStems(b).filter((s) => A.has(s)).length;
}

/**
 * sides: [{ label, sourceId, items, terms? }] (2 or more). terms: subject stems (all sides).
 * Returns a finding { type: "verdict", verdict, basis, evidence, ... } or null when a side is empty.
 */
const WEAK = new Set(["time", "day", "ever", "thing", "way", "old", "rule", "manner", "said", "say"]);

export function verdictOf(sides, allTerms, { against = false, sim = null } = {}) {
  const strongTerms = allTerms.filter((t) => !WEAK.has(t));
  const terms = strongTerms.length ? strongTerms : allTerms;
  const live = sides.filter((s) => s.items.length);
  // 1. A rule and its reversal (read over every side: the answer may sit beside the rule).
  const all = live.flatMap((s) => s.items.map((e) => ({ e, s })));
  // nr4: the answer must answer that rule: in a book read by verse, the "But I say unto you" verse comes
  // within three verses after the "Ye have heard" verse it answers (Matthew 5:21 -> 5:22, not 5:28).
  const verseAt = (id) => { const m = /\|v(\d+)\|/.exec(String(id || "")); return m ? Number(m[1]) : null; };
  let fresh = null;
  let old = null;
  for (const f of all.filter(({ e }) => NEW_RULE.test(e.text))) {
    const olds = all.filter(({ e, s }) => e.id !== f.e.id && OLD_RULE.test(e.text) && (s.sourceId === f.s.sourceId || e.sourceId === f.e.sourceId));
    const fv = verseAt(f.e.id);
    const near = olds.filter(({ e }) => fv != null && verseAt(e.id) != null && fv - verseAt(e.id) > 0 && fv - verseAt(e.id) <= 3).sort((a, b) => verseAt(b.e.id) - verseAt(a.e.id))[0];
    const pick = near || (fv == null || olds.every(({ e }) => verseAt(e.id) == null) ? olds[0] : null);
    if (pick) { fresh = f; old = pick; break; }
  }
  if (fresh) {
    // The other book's own rule, when the old saying quotes it ("an eye for an eye" in Matthew and Exodus).
    // v6: the other book gives that rule only when it has the rule's own words, three in a row ("an eye for
    // an eye"); two shared words ("love", "hate") are not the rule.
    const quotedRule = old ? all.find(({ e }) => e.id !== old.e.id && e.id !== fresh.e.id && e.sourceId !== fresh.e.sourceId && overlapStems(e.text, old.e.text) >= 2 && sharedRun(e.text, old.e.text, 3)) : null;
    // v6: a rule and its reversal inside one side ("Ye have heard ... But I say unto you" in the Bible)
    // is that side's own teaching, not a disagreement with another source.
    if (old && (against || quotedRule || sides.length === 1 || (live.length >= 2 && old.s !== fresh.s))) {
      return {
        type: "verdict",
        verdict: "disagree",
        how: "reversal",
        evidence: [...new Set([...(quotedRule ? [quotedRule.e.id] : []), old.e.id, fresh.e.id])],
        oldId: old.e.id,
        newId: fresh.e.id,
        ruleId: quotedRule?.e.id || null,
        strength: 0.85
      };
    }
  }
  if (live.length < 2) {
    const empty = sides.find((s) => !s.items.length);
    return empty && live.length ? { type: "verdict", verdict: "gap", label: empty.label, sourceId: empty.sourceId, evidence: live.flatMap((s) => s.items.slice(0, 1).map((e) => e.id)), strength: 0.2 } : null;
  }
  // 2. Means: "by faith without the deeds" against "by works, and not by faith only".
  const ms = live.map((s) => ({ s, m: meansSide(s.items) }));
  for (let i = 0; i < ms.length; i += 1) {
    for (let j = 0; j < ms.length; j += 1) {
      if (i === j) continue;
      const a = ms[i];
      const b = ms[j];
      const hit = a.m.pos.find((p) => b.m.neg.some((n) => sameThing(p.w, n.w)));
      if (hit) {
        const bp = b.m.pos[0] || null;
        const bn = b.m.neg.find((n) => sameThing(hit.w, n.w));
        return { type: "verdict", verdict: "disagree", how: "means", evidence: [...new Set([hit.id, ...(a.m.neg[0] ? [a.m.neg[0].id] : []), bp?.id || bn.id, bn.id])], aLabel: a.s.label, bLabel: b.s.label, aId: hit.id, bId: bp?.id || bn.id, aPos: hit.phrase, aNeg: a.m.neg[0]?.phrase || null, aNegId: a.m.neg[0]?.id || null, bPos: bp?.phrase || null, bNeg: bn.phrase, bNegId: bn.id, strength: 0.8 };
      }
    }
  }
  // 3. Stance on the subject, side against side.
  const st = live.map((s) => ({ s, m: sideStance(s.items, s.terms || terms, s.speaker) }));
  const agree = [];
  const disagree = [];
  for (let i = 0; i < st.length; i += 1) {
    for (let j = i + 1; j < st.length; j += 1) {
      const A = st[i];
      const B = st[j];
      // The same subject on both sides: one word, its family or a dictionary synonym, a known word family
      // ("anger" / "wrath"), or two question words the meaning model puts
      // close together (sim >= ALIGN_COS). Each side asked about its own subject compares those.
      let best = null;
      for (const [t, x] of A.m) {
        if (!x.sign) continue;
        for (const [u, y] of B.m) {
          if (!y.sign) continue;
          const same = t === u || sameThing(t, u) || related(t, u);
          const cos = !same && sim ? sim(t, u) : null;
          const cross = Boolean(A.s.terms || B.s.terms);
          if (!same && !(cos != null && cos >= ALIGN_COS) && !cross) continue;
          const rank = same ? 2 : cos != null && cos >= ALIGN_COS ? 1 : 0;
          if (!best || rank > best.rank) best = { rank, t: same ? t : null, x, y };
        }
      }
      if (best) {
        const { x, y } = best;
        (x.sign === y.sign ? agree : disagree).push({ t: best.t, a: { label: A.s.label, ...x.pick }, b: { label: B.s.label, ...y.pick }, strong: true, cross: best.rank < 2 });
      }
    }
  }
  if (agree.length || disagree.length) {
    const verdict = agree.length && disagree.length ? "partly" : agree.length ? "agree" : "disagree";
    const lead = (verdict === "agree" ? agree : disagree).sort((p, q) => Number(q.strong) - Number(p.strong))[0];
    const other = verdict === "partly" ? agree[0] : null;
    const ids = [lead.a.id, lead.b.id, ...(verdict === "partly" ? [disagree[0].a.id, disagree[0].b.id] : [])];
    // With three or more sides, the rest of the agreeing sides join the agreement.
    const extra = verdict === "agree" ? agree.filter((p) => p !== lead).flatMap((p) => [p.a, p.b]).filter((x) => !ids.includes(x.id)) : [];
    return { type: "verdict", verdict, how: "stance", lead, other, disagreeOn: verdict === "partly" ? disagree[0] : null, extra: extra.filter((x, i, arr) => arr.findIndex((y) => y.label === x.label) === i && x.label !== lead.a.label && x.label !== lead.b.label), evidence: [...new Set([...ids, ...extra.map((x) => x.id)])], strength: lead.strong ? 0.8 : 0.6 };
  }
  // 4. Both on the subject, no side taken that the rules can read.
  return { type: "verdict", verdict: "unclear", evidence: live.slice(0, 3).map((s) => s.items[0].id), labels: live.slice(0, 3).map((s) => s.label), strength: 0.3 };
}
