// Bounded, offline inference over explicit premises. No fabricated world facts.
// Exact proposition matching is intentional: unknown paraphrases remain unknown.
const clean = (value) => String(value || "").trim().replace(/[.,;!?]+$/, "").replace(/\s+/g, " ");
const key = (value) => clean(value).toLowerCase();
const isQuestion = (value) => /^(?:what|how|why|who|when|where|which|does|do|is|are|can|could|would|will)\b/i.test(value);
const gerund = (verb) => {
  const stem = verb.toLowerCase().replace(/(?:ies)$/, "y").replace(/s$/, "");
  return stem.endsWith("e") ? stem.slice(0, -1) + "ing" : stem + "ing";
};

export function inferPremises(raw) {
  if (!/\b(?:suppose|assuming|assume|imagine|fictional|hypothetical|if)\b/i.test(raw) || !/\?\s*$/.test(raw)) return null;
  const rules = [], facts = new Map(), blockers = [];
  const statements = String(raw).split(/(?<=[.;])\s+/).map(clean).filter(Boolean).slice(0, 32);
  for (const statement of statements) {
    if (isQuestion(statement) || /,\s*(?:what|how|why|does|can|could|would|will)\b/i.test(statement)) continue;
    const clause = statement.replace(/^(?:suppose|assuming|assume|imagine)\s+(?:that\s+)?/i, "");
    const conditional = clause.match(/^if\s+(.+?),?\s+then\s+(.+)$/i);
    const when = clause.match(/^([A-Za-z][\w-]*)\s+([A-Za-z]+(?:\s+[^,]+?)?)\s+when\s+(.+)$/i);
    const prevents = clause.match(/^([A-Za-z][\w-]*)\s+prevents\s+([A-Za-z][\w-]*)\s+from\s+([A-Za-z]+)(?:\s+but\s+does not prevent\s+(.+))?$/i);
    if (conditional && !isQuestion(conditional[2])) {
      rules.push({ if: clean(conditional[1]), then: clean(conditional[2]) });
    } else if (when) {
      const condition = when[3].replace(/^it\b/i, when[1]);
      rules.push({ if: clean(condition), then: clean(when[1] + " " + when[2]) });
    } else if (prevents) {
      blockers.push({ by: prevents[1], target: prevents[2], action: prevents[3].toLowerCase(), allows: prevents[4] || "" });
    } else if (!/^(?:there (?:is|are)|if\b)/i.test(clause)) {
      facts.set(key(clause), clause);
    }
  }
  if (!rules.length) return null;
  const assumptions = [...facts.values()];
  const deductions = [], possible = [], constraints = [];
  // Explicit conjunctions must have every part established. Do not infer a converse,
  // invent a missing premise, or assume a failed condition proves its conclusion false.
  function established(condition) {
    if (facts.has(key(condition))) return true;
    const parts = condition.split(/\s+and\s+/i);
    return parts.length > 1 && parts.every((part) => facts.has(key(part)));
  }
  const negatives = new Map();
  for (const fact of facts.values()) {
    const m = fact.match(/^(.+?)\s+(is|are|was|were)\s+not\s+(.+)$/i);
    if (m) negatives.set(key(m[1] + " " + m[2] + " " + m[3]), fact);
  }
  for (const [positive, negative] of negatives) {
    if (facts.has(positive)) {
      constraints.push(`The premises conflict: "${facts.get(positive)}" and "${negative}". No definite outcome follows from that conflict.`);
      facts.delete(positive);
      facts.delete(key(negative));
    }
  }
  for (let pass = 0; pass < rules.length; pass++) {
    let changed = false;
    for (const rule of rules) {
      const result = rule.then.match(/^([\w-]+)\s+([a-z]+)\b/i);
      const blocked = result && blockers.find((b) => key(b.target) === key(result[1]) && b.action === gerund(result[2]));
      if (blocked) {
        const line = `If ${rule.if}, the stated rule would imply ${rule.then}, but ${blocked.by} prevents ${blocked.target} from ${blocked.action} when that constraint applies.`;
        if (!constraints.includes(line)) constraints.push(line);
        continue;
      }
      if (established(rule.if) && !facts.has(key(rule.then))) {
        if (negatives.has(key(rule.then))) {
          const line = `The rule would imply ${rule.then}, but the premises also state ${negatives.get(key(rule.then))}. The outcome is unresolved.`;
          if (!constraints.includes(line)) constraints.push(line);
          continue;
        }
        facts.set(key(rule.then), rule.then);
        deductions.push(`It follows that ${rule.then}, because ${rule.if} and the stated rule applies.`);
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const rule of rules) {
    if (!established(rule.if) && !constraints.some((line) => line.startsWith(`If ${rule.if},`))) possible.push(`If ${rule.if}, then ${rule.then}; the trigger itself is not established.`);
  }
  if (!deductions.length && !constraints.length && !possible.length) return null;
  for (const blocker of blockers) if (blocker.allows) constraints.push(`The stated restriction does not prevent ${blocker.allows}.`);
  const lines = [...(assumptions.length ? [`Given: ${assumptions.join("; ")}.`] : []), ...deductions, ...constraints, ...possible];
  if (!deductions.length) lines.push("The triggering conditions are not established by the premises; the outcome is conditional.");
  lines.push("The premises do not establish an exact outcome, timing, or quantities. This follows only from the stated assumptions and is not stored as a verified fact.");
  return { deductions, constraints, possible, text: lines.join(" ") };
}
