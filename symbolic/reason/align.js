// Native reasoning, step 5: compare the claims in the evidence and record what they show.
// Findings: agree, tension, contrast (dictionary opposites), emphasis (different aspects), cause,
// method ("overcome anger by love"), define, together (two ideas named in one passage), bridge (two
// ideas linked through a third), domains (the same link in two kinds of book), self-tension (two
// passages of one book pulling apart), and gaps (nothing found). Each finding lists the evidence ids
// it rests on and carries only words taken from that evidence. Pure.
import { contentStems, phraseAround, phraseBetween, statedRelation } from "./claims.js";
import { areOpposite, docFreq, neighbours, opposites, synonyms } from "./graph.js";

const LIGHT = new Set(("come came cometh coming made make maketh making let called call went go goeth going take taken took give given gave giveth know knew known knoweth see saw seen seeth put bring brought set look sent send saying say saith said according among now first three two four five many part side off away forth pass passed way time times day days great place thing things men man one also shall unto like upon every therefore thus even yet still whole within without hath doth thee thine thy ye art become became get got keep kept hold held stand stood find found use used need way much well good can will must should").split(" "));
const POSITIVE = new Set(("good blessed bless blest wise wisdom righteous righteousness holy virtue virtuous joy peace love honour honor glory pure purity truth true just justice mercy merciful kind gentle humble humility perfect perfection strength strong life light freedom free calm content happy happiness rest safe safety right noble").split(" "));
const NEGATIVE = new Set(("evil wicked wickedness sin sinful sinner fool foolish folly shame grief sorrow suffering suffer destroy destruction vain vanity curse cursed death die dead fear hate hatred anger wrath pride proud lust greed greedy envy enemy danger harm pain misery ignorance ignorant wrong unjust impure unclean darkness bondage weak weakness captive captivity slave slavery fetter fetters chains bound snare").split(" "));
const BY = /\b(?:by|through)\s+((?:[a-z]+\s+){0,2}[a-z]+)/gi;

function meaningful(s, focus) {
  if (!s || s.length < 3 || LIGHT.has(s) || focus.has(s)) return false;
  const df = docFreq(s);
  return df > 0 && df < 2000;
}

function nearFocus(text, s, focus, n = 4) {
  const stems = String(text || "").split(/[^A-Za-z']+/).filter(Boolean).map((w) => contentStems(w)[0] || null);
  for (let i = 0; i < stems.length; i += 1) {
    if (stems[i] !== s) continue;
    for (let j = Math.max(0, i - n); j <= Math.min(stems.length - 1, i + n); j += 1) if (focus.has(stems[j])) return true;
  }
  return false;
}

function overlap(a, b, focus) {
  const out = [];
  for (const s of a.claim.set) {
    if (!meaningful(s, focus)) continue;
    if (b.claim.set.has(s)) out.push(s);
    // Synonyms only count when both sit next to the subject in their sentences (within 4 words), so
    // two quotes on anger are not said to agree because one mentions speech and the other a tongue.
    else if ([...focus].some((f) => a.claim.set.has(f) && b.claim.set.has(f))) for (const y of synonyms(s)) if (b.claim.set.has(y) && meaningful(y, focus) && nearFocus(a.text, s, focus) && nearFocus(b.text, y, focus)) out.push(`${s}~${y}`);
  }
  return [...new Set(out)];
}

function surfaceIn(text, s) {
  // The word as the passage writes it ("humility" for the stem "humility", "hatred" for "hatred").
  for (const w of String(text || "").split(/[^A-Za-z']+/)) {
    const lw = w.toLowerCase().replace(/'s$/, "");
    if (lw && contentStems(lw)[0] === s) return lw;
  }
  return null;
}

function wordOf(s, items) {
  for (const e of items) {
    const got = surfaceIn(e.text, s);
    if (got) return got;
  }
  return null;
}

const WINDOW = 3;

function evaluation(claim, s) {
  // +1 when the passage speaks of s with praise words close to it (within WINDOW words), -1 with
  // blame words, 0 otherwise. Close words only, so "calm ... outside the stress of anger" does not
  // count the calm as praise of anger.
  if (!claim.set.has(s)) return 0;
  const toks = String(claim.text || "").split(/[^A-Za-z']+/).filter(Boolean).map((w) => contentStems(w.toLowerCase())[0] || "");
  const at = toks.map((t, i) => (t === s ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return 0;
  let pos = 0;
  let neg = 0;
  const near = new Set();
  for (const i of at) for (let j = Math.max(0, i - WINDOW); j <= Math.min(toks.length - 1, i + WINDOW); j += 1) if (j !== i && toks[j] && toks[j] !== s) near.add(toks[j]);
  for (const t of near) {
    if (areOpposite(t, s)) continue; // "war ... peace" is a contrast, not praise of war
    if (POSITIVE.has(t)) pos += negatedHere(claim.text, t) ? -1 : 1;
    if (NEGATIVE.has(t)) neg += negatedHere(claim.text, t) ? -1 : 1;
  }
  if (negatedHere(claim.text, s)) [pos, neg] = [neg, pos];
  if (pos > neg) return 1;
  if (neg > pos) return -1;
  return 0;
}

// A negation that governs the word itself ("not kill", "no fear", "without anger", "free from passion
// and desire"), not one elsewhere in the sentence ("cannot understand that Mind is in him").
const NEGATOR = /^(?:not|no|never|nor|neither|cannot|can't|without|none|nothing|free|void|devoid|empty|abstinence|abstain|abstaining|refrain|refraining|shun|shunning|shuns)$/i;
const SKIP = /^(?:the|a|an|his|her|thy|thine|my|your|our|their|its|any|all|be|is|to|from|of)$/i;
const LIST = /^(?:and|or|nor)$/i;

// "Gather not my soul", "fear not": in the older English a "not" after a main verb negates that verb.
const AUX = /^(?:is|am|are|was|were|be|been|do|does|did|doth|dost|shall|shalt|will|wilt|can|canst|could|may|mayest|might|must|should|would|have|hast|hath|had|i|thou|ye|we|you|he|she|it|they|and|or|but|that|who|which|if|when|let)$/i;

/** The words from the negator to the word when a negation governs it ("free from passion and desire"), else null. */
export function negatedSpan(text, s) {
  // Clause by clause: a second negation earlier in the same clause ("No man shall 'scape from act by
  // shunning action", "cannot be without knowledge") makes the reading unsure, so it does not count.
  for (const clause of String(text || "").split(/[,;:.!?]/)) {
    const toks = clause.split(/[^A-Za-z']+/).filter(Boolean);
    for (let i = 0; i < toks.length; i += 1) {
      if (contentStems(toks[i].toLowerCase())[0] !== s) continue;
      let budget = 1;
      let listed = false;
      for (let j = i - 1; j >= 0 && budget > 0; j -= 1) {
        if (NEGATOR.test(toks[j])) {
          if (/^not$/i.test(toks[j]) && j > 0 && !AUX.test(toks[j - 1])) break;
          if (toks.slice(0, j).some((t) => NEGATOR.test(t))) break;
          return toks.slice(j, i + 1).join(" ");
        }
        if (LIST.test(toks[j])) { listed = true; continue; }
        if (SKIP.test(toks[j])) continue;
        if (listed) { listed = false; continue; }
        budget -= 1;
      }
    }
  }
  return null;
}

export function negatedHere(text, s) {
  return negatedSpan(text, s) != null;
}

// "overcome anger", "master lust and anger", "leave anger": the subject as something to get the
// better of. Read from the words just after the verb.
const MASTER = /\b(?:overcome|overcometh|overcame|conquer(?:s|ed|eth)?|master(?:s|ed|eth)?|subdue(?:s|d|th)?|leave|forsake|abandon(?:s|ed)?|renounce(?:s|d)?|cast(?:eth)?\s+(?:off|away|out)|put(?:teth)?\s+away|rid\s+of|control(?:s|led)?|restrain(?:s|ed|eth)?|curb(?:s|ed)?|destroy(?:s|ed|eth)?)\b/gi;

export function mastered(text, s) {
  const t = String(text || "");
  for (const m of t.matchAll(MASTER)) {
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40).split(/[;.!?]/)[0];
    const stems = after.split(/[^A-Za-z']+/).filter(Boolean).slice(0, 4).map((w) => contentStems(w.toLowerCase())[0]);
    if (stems.includes(s)) return m[0];
  }
  return null;
}

function vecCos(a, b, vectorOf) {
  if (typeof vectorOf !== "function") return null;
  const x = vectorOf(a);
  const y = vectorOf(b);
  if (!x || !y) return null;
  let s = 0;
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) s += x[i] * y[i];
  return s;
}

function methodOf(e, focus) {
  // "overcome anger by love", "control fear through activity": the means named next to the subject.
  const text = e.text;
  for (const m of text.matchAll(BY)) {
    const words = contentStems(m[1]).filter((s) => !LIGHT.has(s) && !focus.has(s));
    if (!words.length) continue;
    const before = text.slice(Math.max(0, m.index - 60), m.index).toLowerCase();
    if (![...focus].some((f) => contentStems(before).includes(f))) continue;
    const phrase = text.slice(Math.max(0, m.index - 40), m.index + m[0].length).replace(/^\S*\s/, "");
    return { means: words, phrase: phrase.trim() };
  }
  return null;
}

function bySource(items) {
  const m = new Map();
  for (const e of items) {
    if (!m.has(e.sourceId)) m.set(e.sourceId, []);
    m.get(e.sourceId).push(e);
  }
  return m;
}

/** Findings for one intent. groups: [{ source, items }]; focus: stems; pair: [[a...],[b...]] | null. */
export function alignIntent(intent, groups, { vectorOf = null } = {}) {
  const findings = [];
  const focus = new Set(intent.focus);
  const withItems = groups.filter((g) => g.items.length);
  const all = withItems.flatMap((g) => g.items);

  // Definitions and causes stated in a passage about the subject.
  for (const e of all) {
    const c = e.claim;
    if (c.def && [...focus].some((f) => contentStems(c.def.term).includes(f))) {
      findings.push({ type: "define", evidence: [e.id], term: c.def.term, is: c.def.is, strength: 0.6 });
    }
    if (c.cause) {
      const cs = contentStems(c.cause.cause);
      const es = contentStems(c.cause.effect);
      const hit = [...focus].some((f) => cs.includes(f) || es.includes(f));
      if (hit && (intent.kind === "cause" || intent.kind === "relate" || intent.kind === "compare" || intent.kind === "ask")) {
        findings.push({ type: "cause", evidence: [e.id], cause: c.cause.cause, effect: c.cause.effect, causeStems: cs, effectStems: es, strength: 0.7 });
      }
    }
    if (intent.kind === "how" || /\b(?:overcome|control|master|conquer|deal|handle|treat|avoid|prevent|stop)\b/i.test(intent.text)) {
      const m = methodOf(e, focus);
      if (m) findings.push({ type: "method", evidence: [e.id], means: m.means, phrase: m.phrase, strength: 0.65 });
    }
  }

  // Two ideas asked about together.
  if (intent.pair) {
    const [A, B] = intent.pair;
    const has = (e, side) => side.some((s) => e.claim.set.has(s) || synonyms(s).some((y) => e.claim.set.has(y)));
    const both = all.filter((e) => has(e, A) && has(e, B));
    for (const e of both.slice(0, 3)) {
      const c = e.claim;
      let how = "together";
      if (c.cause) {
        const cs = contentStems(c.cause.cause);
        const es = contentStems(c.cause.effect);
        // Only when each side is wholly on one side of the cue ("fear ... because fear hath torment"
        // has fear on both sides and says nothing about which leads to which).
        const inC = (side) => side.some((s) => cs.includes(s));
        const inE = (side) => side.some((s) => es.includes(s));
        if (inC(A) && !inE(A) && inE(B) && !inC(B)) how = "a-causes-b";
        else if (inC(B) && !inE(B) && inE(A) && !inC(A)) how = "b-causes-a";
      }
      const rel = statedRelation(e.text);
      let phrase = null;
      if (how === "together" && rel) {
        const bs = contentStems(rel.before);
        const as = contentStems(rel.after);
        const aFirst = A.some((s) => bs.includes(s)) && B.some((s) => as.includes(s));
        const bFirst = B.some((s) => bs.includes(s)) && A.some((s) => as.includes(s));
        if (aFirst || bFirst) {
          how = "stated";
          phrase = phraseBetween(e.text, aFirst ? A[A.length - 1] : B[B.length - 1], aFirst ? B[B.length - 1] : A[A.length - 1], 14);
          if (!phrase) how = "together";
        }
      }
      const aOpp = A.some((s) => B.some((t) => areOpposite(s, t)));
      if (how === "together" && aOpp) how = "opposites";
      if (how === "together" && negatedHere(e.text, A[A.length - 1]) !== negatedHere(e.text, B[B.length - 1])) how = "one-without-other";
      if (!phrase) phrase = phraseBetween(e.text, A[A.length - 1], B[B.length - 1], 12);
      findings.push({ type: "together", evidence: [e.id], how, phrase, a: A[A.length - 1], b: B[B.length - 1], strength: how === "together" ? 0.6 : 0.8 });
    }
    const domains = new Map();
    for (const e of both) if (!domains.has(e.domain)) domains.set(e.domain, e);
    if (domains.size >= 2) findings.push({ type: "domains", evidence: [...domains.values()].slice(0, 3).map((e) => e.id), domains: [...domains.keys()].slice(0, 3), a: A[A.length - 1], b: B[B.length - 1], strength: 0.7 });
    if (!both.length) findings.push({ type: "apart", evidence: [], a: A[A.length - 1], b: B[B.length - 1], strength: 0 });
  }

  // Across sources: agreement, tension, contrast, emphasis.
  if (withItems.length >= 2) {
    const pairs = [];
    for (let i = 0; i < withItems.length; i += 1) {
      for (let j = i + 1; j < withItems.length; j += 1) {
        for (const a of withItems[i].items) {
          for (const b of withItems[j].items) {
            const shared = overlap(a, b, focus);
            const cos = vecCos(a, b, vectorOf);
            const f = [...focus].find((x) => a.claim.set.has(x) && b.claim.set.has(x));
            const same = f ? evaluation(a.claim, f) * evaluation(b.claim, f) > 0 || (mastered(a.text, f) && mastered(b.text, f)) || (negatedHere(a.text, f) && negatedHere(b.text, f)) : false;
            pairs.push({ a, b, shared, cos, same: Boolean(same) });
          }
        }
      }
    }
    // How each source speaks of each focus word across all its quotes: a source that praises one kind
    // of a thing and blames another ("right action", "vain action") gets no single verdict.
    const signs = new Map();
    for (const w of withItems) for (const it of w.items) for (const f of focus) {
      if (!it.claim.set.has(f) || negatedHere(it.text, f)) continue;
      const ev = evaluation(it.claim, f);
      if (!ev) continue;
      const k = `${w.items[0].sourceId}|${f}`;
      signs.set(k, (signs.get(k) || 0) | (ev > 0 ? 1 : 2));
    }
    const mixedOn = (id, f) => signs.get(`${id}|${f}`) === 3;
    // Agreement: the strongest pair per two sources that shares content or meaning and is not opposed.
    const seen = new Set();
    pairs.sort((p, q) => (q.shared.length + (q.cos || 0) * 2 + (q.same ? 2 : 0)) - (p.shared.length + (p.cos || 0) * 2 + (p.same ? 2 : 0)));
    for (const p of pairs) {
      const key = `${p.a.sourceId}|${p.b.sourceId}`;
      if (seen.has(key)) continue;
      const fa = [...focus].find((f) => p.a.claim.set.has(f) && p.b.claim.set.has(f));
      const nA = fa ? negatedHere(p.a.text, fa) : false;
      const nB = fa ? negatedHere(p.b.text, fa) : false;
      const mA = fa ? mastered(p.a.text, fa) : null;
      const mB = fa ? mastered(p.b.text, fa) : null;
      // Being free of a thing and mastering it point the same way.
      // A judgement only counts when it is about the word itself (not negated) and the source is consistent.
      const evA = fa && !nA && !mixedOn(p.a.sourceId, fa) ? evaluation(p.a.claim, fa) : 0;
      const evB = fa && !nB && !mixedOn(p.b.sourceId, fa) ? evaluation(p.b.claim, fa) : 0;
      const asked = p.a.claim.modality === "question" || p.b.claim.modality === "question";
      const flips = fa && !asked ? nA !== nB && !mA && !mB && !(nA ? evB < 0 || mixedOn(p.b.sourceId, fa) : evA < 0 || mixedOn(p.a.sourceId, fa)) : false;
      const againstA = Boolean(mA || nA || evA < 0);
      const againstB = Boolean(mB || nB || evB < 0);
      // Only the same reading on both sides (both get the better of it, or both are without it); a
      // negation here and a blame word there is too loose to call agreement.
      if (fa && ((mA && mB) || (nA && nB) || (mA && nB) || (nA && mB)) && againstA && againstB) {
        findings.push({ type: "agree", evidence: [p.a.id, p.b.id], on: fa, overcome: fa, mA, mB, nA, nB, mixed: !((mA && mB) || (nA && nB)), shared: p.shared.slice(0, 3), cos: p.cos, strength: 0.75 });
        seen.add(key);
        continue;
      }
      if (fa && evA && evB && evA !== evB && !mA && !mB) {
        findings.push({ type: "tension", evidence: [p.a.id, p.b.id], on: fa, why: "evaluation", aSign: evA, strength: 0.6 });
        seen.add(key);
        continue;
      }
      if (flips) {
        findings.push({ type: "tension", evidence: [p.a.id, p.b.id], on: fa, why: "negation", negA: negatedSpan(p.a.text, fa), negB: negatedSpan(p.b.text, fa), strength: 0.5 });
        seen.add(key);
        continue;
      }
      if (p.shared.length >= 1 || (p.cos != null && p.cos >= 0.8) || (evA && evA === evB)) {
        findings.push({ type: "agree", evidence: [p.a.id, p.b.id], on: fa || null, shared: p.shared.slice(0, 3), cos: p.cos, praise: evA > 0 && evB > 0 ? fa : null, blame: evA < 0 && evB < 0 ? fa : null, strength: Math.min(1, 0.4 + 0.2 * p.shared.length + (p.cos != null ? Math.max(0, p.cos - 0.7) : 0)) });
        seen.add(key);
      }
    }
    // Dictionary opposites across the two sides ("pride" here, "humility" there).
    for (const p of pairs) {
      let done = false;
      for (const x of p.a.claim.set) {
        if (done || !meaningful(x, new Set())) continue;
        for (const y of opposites(x)) {
          if (p.b.claim.set.has(y) && !p.a.claim.set.has(y) && !p.b.claim.set.has(x)) {
            findings.push({ type: "contrast", evidence: [p.a.id, p.b.id], x, y, strength: 0.5 });
            done = true;
            break;
          }
        }
      }
      if (findings.filter((f) => f.type === "contrast").length >= 2) break;
    }
    // Emphasis: what each source puts next to the subject that the others do not.
    // Ranked: words the concept graph already ties to the subject, praise/blame words, then count.
    const near = new Set([...focus].flatMap((f) => neighbours(f, { min: 2, k: 40 }).map(([n]) => n)));
    const weight = (s) => (near.has(s) ? 2 : 0) + (POSITIVE.has(s) || NEGATIVE.has(s) ? 1 : 0);
    const words = withItems.map((g) => {
      const counts = new Map();
      for (const e of g.items) for (const s of e.claim.set) if (meaningful(s, focus) && s.length >= 4 && docFreq(s) >= 5) counts.set(s, (counts.get(s) || 0) + 1);
      for (const [k, v] of counts) counts.set(k, v + weight(k));
      return { g, counts };
    });
    const own = words.map(({ g, counts }) => {
      const others = new Set(words.filter((w) => w.g !== g).flatMap((w) => [...w.counts.keys()]));
      const list = [...counts.entries()].filter(([s]) => !others.has(s)).sort((x, y) => y[1] - x[1] || docFreq(x[0]) - docFreq(y[0])).slice(0, 2).map(([s]) => s);
      // The quotes cited must hold every word named: for each word, the first quote that has it.
      const ev = [...new Set(list.map((s) => g.items.find((e) => e.claim.set.has(s))?.id).filter(Boolean))];
      return { sourceId: g.source.id, title: g.source.title, stems: list, evidence: ev, modality: g.items.map((e) => e.claim.modality), hasFocus: g.items.some((e) => ev.includes(e.id) && [...focus].some((f) => e.claim.set.has(f))), focusIn: [...focus].filter((f) => g.items.some((e) => ev.includes(e.id) && e.claim.set.has(f))) };
    });
    if (intent.kind !== "how" && own.every((o) => o.stems.length && o.evidence.length)) findings.push({ type: "emphasis", evidence: own.flatMap((o) => o.evidence), sides: own, strength: 0.45 });
    // Causes agreeing across sources (both trace the same effect, or the same cause).
    const causes = findings.filter((f) => f.type === "cause");
    for (let i = 0; i < causes.length; i += 1) {
      for (let j = i + 1; j < causes.length; j += 1) {
        const ea = all.find((e) => e.id === causes[i].evidence[0]);
        const eb = all.find((e) => e.id === causes[j].evidence[0]);
        if (!ea || !eb || ea.sourceId === eb.sourceId) continue;
        const sameEffect = causes[i].effectStems.find((s) => causes[j].effectStems.includes(s) && meaningful(s, new Set()));
        const sameCause = causes[i].causeStems.find((s) => causes[j].causeStems.includes(s) && meaningful(s, new Set()));
        if (sameEffect || sameCause) findings.push({ type: "cause-agree", evidence: [ea.id, eb.id], effect: sameEffect || null, cause: sameCause || null, strength: 0.8 });
      }
    }
  }

  // One source, asked whether it contradicts itself (or agrees with itself).
  if ((intent.kind === "conflict" || intent.kind === "agree") && withItems.length === 1) {
    const items = withItems[0].items;
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        const fa = [...focus].find((f) => a.claim.set.has(f) && b.claim.set.has(f));
        if (!fa) continue;
        const evA = evaluation(a.claim, fa);
        const evB = evaluation(b.claim, fa);
        const asked = a.claim.modality === "question" || b.claim.modality === "question";
        const flips = !asked && negatedHere(a.text, fa) !== negatedHere(b.text, fa) && !mastered(a.text, fa) && !mastered(b.text, fa);
        // "Thou shalt not kill" against a command to kill: the prohibition's "not" governs the subject.
        const nA = negatedHere(a.text, fa);
        const nB = negatedHere(b.text, fa);
        const modal = (a.claim.modality === "prohibition" && nA && b.claim.modality === "command" && !nB) || (b.claim.modality === "prohibition" && nB && a.claim.modality === "command" && !nA);
        if ((evA && evB && evA !== evB) || flips || modal) {
          findings.push({ type: "self-tension", evidence: [a.id, b.id], on: fa, why: modal ? "modality" : flips ? "negation" : "evaluation", strength: 0.5 });
        }
      }
    }
  }

  // Gaps: a requested source with nothing on this.
  for (const g of groups) if (!g.items.length) findings.push({ type: "gap", evidence: [], sourceId: g.source.id, title: g.source.title, strength: 0 });

  // A definition read off the same sentence that already states the link says nothing new.
  const stated = new Set(findings.filter((f) => f.type === "together" && f.how === "stated").map((f) => f.evidence[0]));
  for (let i = findings.length - 1; i >= 0; i -= 1) if (findings[i].type === "define" && stated.has(findings[i].evidence[0])) findings.splice(i, 1);
  const order = { "cause-agree": 0, together: 1, agree: 2, tension: 3, "self-tension": 3, contrast: 4, method: 5, cause: 6, define: 7, domains: 8, bridge: 9, emphasis: 10, apart: 11, gap: 12 };
  findings.sort((x, y) => (order[x.type] ?? 20) - (order[y.type] ?? 20) || y.strength - x.strength);
  return { findings, bySource: bySource(all), wordOf: (s) => wordOf(s, all), phrase: (id, s) => phraseAround(all.find((e) => e.id === id)?.text, s) };
}
