// Checks on one reasoned answer (shared by dev_run.mjs and run_questions.mjs). Pure.
const SHORT = (t) => String(t || "").replace(/\s*\((?:Legge|Muller|Arnold|Mead|Williams, 1862|KJV)\)\s*/g, " ").replace(/\s+/g, " ").trim();

/** Problems that make an answer wrong whatever the question: [string]. */
export function universalProblems(result, allTitles = []) {
  const out = [];
  if (!result) return out;
  const r = result.reasoning || {};
  const n = result.passages.length;
  for (const a of r.analysis || []) {
    for (const k of a.evidence || []) if (!(k >= 1 && k <= n)) out.push(`analysis cites [${k}] with ${n} quotes`);
    for (const m of a.text.matchAll(/\[(\d+)\]/g)) if (!(Number(m[1]) >= 1 && Number(m[1]) <= n)) out.push(`text cites [${m[1]}] with ${n} quotes`);
    // Attribution: a book named in the sentence must be one of the quotes it cites.
    const cited = new Set((a.evidence || []).map((k) => SHORT(result.citations[k - 1]?.sourceName)));
    for (const t of allTitles) {
      const st = SHORT(t);
      if (st.length < 4) continue;
      if (a.text.includes(st) && !cited.has(st)) out.push(`names ${st} without citing it: ${a.text}`);
    }
  }
  for (const c of result.citations) if (!c.verified) out.push(`quote [${c.n}] not verified in ${c.sourceName}`);
  return out;
}
