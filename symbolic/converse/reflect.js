// Bounded checks before a reply is kept. The notes are the checks that ran,
// not a story about reasoning that did not happen.

export function reflect(draft, context, limits) {
  const started = Date.now();
  const notes = [];
  const passes = [];
  const maxPasses = Math.max(1, limits?.passes || 1);
  let pass = 0;
  let text = String(draft?.text || "");
  while (pass < maxPasses && Date.now() - started < (limits?.timeMs || 40)) {
    pass += 1;
    const checks = [];
    const asked = [...new Set((context?.concepts || []).map((word) => String(word).toLowerCase()))];
    const hay = text.toLowerCase();
    const overlap = asked.filter((word) => hay.includes(word));
    checks.push({ name: "understood", ok: Boolean(draft?.intent) && draft.intent !== "empty" && (draft?.clarify || !asked.length || overlap.length > 0) });
    const supported = (draft?.claims || []).every((claim) => {
      if (claim.status !== "verified") return true;
      return (claim.evidence || []).length > 0;
    });
    checks.push({ name: "supported", ok: supported });
    checks.push({ name: "context", ok: !draft?.clarify });
    checks.push({ name: "contradicts", ok: !draft?.contradiction });
    checks.push({ name: "answers", ok: Boolean(draft?.clarify) || (asked.length ? overlap.length > 0 : (draft?.claims || []).length > 0 || Boolean(text)) });
    checks.push({
      name: "inference-labeled",
      ok: (draft?.claims || []).filter((claim) => claim.status === "inferred" || claim.status === "hypothesis").every(() => /inferred|hypothesis|premises|analogy|not a stored/i.test(text))
    });
    const failed = checks.filter((item) => !item.ok).map((item) => item.name);
    passes.push({ pass, checks: checks.map((item) => item.name), failed });
    if (!failed.length) break;
    if (failed.includes("contradicts") && draft?.contradiction && !text.includes(draft.contradiction)) {
      text = `${text} ${draft.contradiction}`.trim();
    }
  }
  return {
    text,
    notes: passes.flatMap((item) => item.failed.map((name) => `${name} failed on pass ${item.pass}`)),
    meta: { passes: pass, elapsedMs: Date.now() - started, stages: passes }
  };
}
