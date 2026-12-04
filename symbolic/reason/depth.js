// How a reasoned answer is shown. It never writes a quotation: every quoted line is copied
// from the passages the reasoner already retrieved. Concise is the default.
// Deep mode labels direct quotations, the reading of each one, and the synthesized
// conclusion, then says what each reasoning stage actually recorded.

import { REASON_STAGES, stageTrace } from "./stages.js";

export { REASON_STAGES };

export const REASON_DEPTHS = ["concise", "detailed", "deep"];

function section(result, title) {
  return (result?.sections || []).find((item) => item.title === title)?.text || "";
}

function deepText(trace) {
  const quotes = trace.quotations.length
    ? trace.quotations.map((q) => `[${q.n}] "${q.text}" — ${q.title}${q.where ? `, ${q.where}` : ""}`).join("\n")
    : "None retrieved.";
  const readings = trace.interpretations.length
    ? trace.interpretations.map((item) => `[${item.n}] ${item.title || "Source"}: ${item.text}`).join("\n")
    : "No source was interpreted.";
  const stages = trace.stages.map((stage) => `${stage.label}: ${stage.did}`).join("\n");
  return [
    "Direct quotations",
    quotes,
    "",
    "Contextual interpretation",
    readings,
    "",
    "Synthesized conclusion",
    trace.conclusion,
    "",
    "Practical interpretation",
    trace.practical.text,
    "",
    "Stages",
    stages
  ].join("\n");
}

/**
 * Three lengths of the same reasoned result. `passages` are returned unchanged.
 * A quotation in the output is one of those passage texts, or it is not a quotation.
 */
export function shapeReason(result, depth = "concise") {
  const mode = REASON_DEPTHS.includes(depth) ? depth : "concise";
  const trace = stageTrace(result);
  const quotes = trace.quotations;
  const interpretation = section(result, "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)");
  const missing = section(result, "What I couldn't find");
  const thin = section(result, "Not enough evidence in your library");
  const sure = section(result, "How sure");
  const synthesis = [trace.conclusion, sure, missing, thin].filter(Boolean).join("\n");
  const detailed = String(result?.display || result?.text || "");
  const conciseParts = [];
  if (interpretation) conciseParts.push(interpretation.split("\n").slice(0, 2).join(" "));
  else if (trace.interpretations.some((item) => !item.text.startsWith("No separate reading"))) {
    conciseParts.push(trace.interpretations.find((item) => !item.text.startsWith("No separate reading")).text.split("\n").slice(0, 2).join(" "));
  }
  if (sure) conciseParts.push(sure.split("\n")[0]);
  if (quotes.length) conciseParts.push(`${quotes.length} quotation${quotes.length === 1 ? "" : "s"} below, quoted as written.`);
  if (!conciseParts.length) conciseParts.push(detailed.split("\n").slice(0, 3).join(" "));
  const text = mode === "deep" ? deepText(trace) : mode === "detailed" ? detailed : conciseParts.filter(Boolean).join("\n");
  return {
    depth: mode,
    text,
    quotations: quotes,
    interpretation: interpretation || trace.interpretations.map((item) => item.text).join("\n"),
    synthesis,
    stages: trace.stages,
    explain: trace,
    passages: Array.isArray(result?.passages) ? result.passages : []
  };
}

/** True when every quotation string is copied from the passages that were passed in. */
export function quotesAreCopied(shaped) {
  const allowed = new Set((shaped.passages || []).map((p) => String(p.text || "")));
  return (shaped.quotations || []).every((q) => allowed.has(q.text));
}
