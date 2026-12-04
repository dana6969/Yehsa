// How a reasoned answer is shown. It never writes a quotation: every quoted line is copied
// from the passages the reasoner already retrieved. Concise is the default.

export const REASON_STAGES = [
  { id: "intent", label: "Intent and conceptual recognition" },
  { id: "retrieval", label: "Semantic retrieval across the sources on this phone" },
  { id: "interpretation", label: "Contextual interpretation of each source" },
  { id: "relationships", label: "Conceptual relationships" },
  { id: "comparison", label: "Agreements, contradictions, and differences" },
  { id: "synthesis", label: "Evidence-grounded synthesis" },
  { id: "practical", label: "Practical interpretation" },
  { id: "attribution", label: "Source attribution and uncertainty" }
];

export const REASON_DEPTHS = ["concise", "detailed", "deep"];

function section(result, title) {
  return (result?.sections || []).find((item) => item.title === title)?.text || "";
}

/**
 * Three lengths of the same reasoned result. `passages` are returned unchanged.
 * A quotation in the output is one of those passage texts, or it is not a quotation.
 */
export function shapeReason(result, depth = "concise") {
  const mode = REASON_DEPTHS.includes(depth) ? depth : "concise";
  const passages = Array.isArray(result?.passages) ? result.passages : [];
  const quotes = passages.map((p, i) => ({
    n: p.n || i + 1,
    role: "quotation",
    text: String(p.text || ""),
    title: p.title || "",
    where: p.where || ""
  })).filter((p) => p.text);
  const interpretation = section(result, "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)");
  const missing = section(result, "What I couldn't find");
  const thin = section(result, "Not enough evidence in your library");
  const sure = section(result, "How sure");
  const synthesis = [sure, missing, thin].filter(Boolean).join("\n");
  const detailed = String(result?.display || result?.text || "");
  const conciseParts = [];
  if (interpretation) conciseParts.push(interpretation.split("\n").slice(0, 2).join(" "));
  if (sure) conciseParts.push(sure.split("\n")[0]);
  if (quotes.length) conciseParts.push(`${quotes.length} quotation${quotes.length === 1 ? "" : "s"} below, quoted as written.`);
  if (!conciseParts.length) conciseParts.push(detailed.split("\n").slice(0, 3).join(" "));
  const stageLines = REASON_STAGES.map((stage) => `${stage.label}.`).join(" ");
  const deep = `${detailed}\n\nStages:\n${stageLines}\n\nQuotations are the passages below. The analysis is a reading of those quotations, not a line any source states.`;
  const text = mode === "deep" ? deep : mode === "detailed" ? detailed : conciseParts.filter(Boolean).join("\n");
  return {
    depth: mode,
    text,
    quotations: quotes,
    interpretation,
    synthesis,
    stages: REASON_STAGES.map((stage) => stage.id),
    passages
  };
}

/** True when every quotation string is copied from the passages that were passed in. */
export function quotesAreCopied(shaped) {
  const allowed = new Set((shaped.passages || []).map((p) => String(p.text || "")));
  return (shaped.quotations || []).every((q) => allowed.has(q.text));
}
