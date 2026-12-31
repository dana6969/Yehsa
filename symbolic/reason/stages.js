// What each reasoning stage actually did for one answer.
// Every quotation is copied from result.passages. A stage line describes a record the
// reasoner already stored (an intent, a retrieved title, a finding, a verdict, a
// confidence note). It does not add a quotation, a reference, or a historical claim.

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

const ANALYSIS_TITLE = "Yehsa's analysis (my reading of the numbered quotes, not a verdict any text states)";

function section(result, title) {
  return (result?.sections || []).find((item) => item.title === title)?.text || "";
}

function citeNums(text) {
  return [...String(text || "").matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
}

function oneWord(value) {
  const word = String(value || "").trim();
  if (!word || /\s/.test(word) || word.length > 40) return "";
  return word;
}

/** A short note from fields the aligner or verdict reader already stored. No new claim. */
export function noteForFinding(finding) {
  if (!finding?.type) return "";
  const word = oneWord(finding.zWord || finding.on);
  if (finding.type === "verdict") {
    if (finding.verdict === "agree" || finding.verdict === "disagree" || finding.verdict === "partly") {
      return `The comparison rule returned ${finding.verdict}${finding.how ? ` (${finding.how})` : ""}.`;
    }
    return "A comparison was run and no agreement or contradiction was settled.";
  }
  if (finding.type === "together") return "One retrieved sentence names both subjects.";
  if (finding.type === "cause") return "A retrieved sentence states a cause and an effect.";
  if (finding.type === "cause-agree") return "Both passages name the same cause or the same effect.";
  if (finding.type === "link" || finding.type === "bridge") {
    return word ? `The two sides share the word ${word}.` : "The two sides share a word that appears in both passages.";
  }
  if (finding.type === "tension") return word ? `The passages differ on ${word}.` : "The passages differ on the subject.";
  if (finding.type === "apart") return "No retrieved sentence connects the two subjects.";
  if (finding.type === "gap") return "One named side had no passage.";
  return "";
}

function analysisEntries(result) {
  const stored = result?.reasoning?.analysis;
  if (Array.isArray(stored) && stored.length) {
    return stored.map((item) => ({
      text: String(item?.text || "").replace(/^•\s*/, "").trim(),
      evidence: [...new Set([...(item?.evidence || []), ...citeNums(item?.text)].filter((n) => Number.isInteger(n) && n > 0))],
      type: item?.type || ""
    })).filter((item) => item.text);
  }
  const block = section(result, ANALYSIS_TITLE);
  if (!block) return [];
  return block.split("\n").map((line) => line.replace(/^•\s*/, "").trim()).filter(Boolean).map((text) => ({
    text,
    evidence: [...new Set(citeNums(text))],
    type: ""
  }));
}

function findingsOf(result) {
  const groups = result?.reasoning?.findings;
  if (!Array.isArray(groups)) return [];
  return groups.flat().filter((item) => item && item.type);
}

/**
 * Labeled parts of one reasoned result.
 * quotations[].text is always a passage text.
 * interpretations and the conclusion repeat analysis sentences the reasoner already wrote,
 * or say that no such sentence was written.
 */
export function stageTrace(result) {
  const passages = Array.isArray(result?.passages) ? result.passages : [];
  const quotations = passages.map((p, i) => ({
    n: p.n || i + 1,
    role: "quotation",
    text: String(p.text || ""),
    title: p.title || "",
    where: p.where || ""
  })).filter((p) => p.text);
  const entries = analysisEntries(result);
  const byQuote = new Map();
  const synthesis = [];
  for (const entry of entries) {
    const ids = entry.evidence.filter((n) => quotations.some((q) => q.n === n));
    const single = ids.length === 1 ? ids[0] : (ids.length === 0 && quotations.length === 1 && entry.type !== "verdict" ? quotations[0].n : 0);
    if (single && entry.type !== "verdict") {
      const list = byQuote.get(single) || [];
      list.push(entry.text);
      byQuote.set(single, list);
    } else {
      synthesis.push(entry.text);
    }
  }
  const interpretations = quotations.map((q) => ({
    n: q.n,
    role: "interpretation",
    title: q.title,
    where: q.where,
    text: (byQuote.get(q.n) || []).join(" ") || "No separate reading was written for this quotation. It is shown as written."
  }));
  const conclusion = synthesis.length
    ? synthesis.join("\n")
    : (entries.length
      ? "Each reading stays with its own quotation. No line was written that joins them."
      : "No synthesized conclusion was drawn. The quotations are left as written.");
  const intents = Array.isArray(result?.reasoning?.intents) ? result.reasoning.intents : [];
  const asksPractical = intents.some((intent) => intent?.kind === "how" || intent?.kind === "condition");
  const practicalLines = asksPractical ? entries.map((entry) => entry.text).filter(Boolean) : [];
  const practical = asksPractical
    ? {
      applied: practicalLines.length > 0,
      text: practicalLines.length
        ? `Taken from the readings above, not a new instruction.\n${practicalLines.join("\n")}`
        : "Not applied. The passages do not state a step that can be repeated without adding words."
    }
    : { applied: false, text: "Not applied. The question does not ask for a practical step." };

  const intentDid = intents.length
    ? `Recognized ${intents.length} part${intents.length === 1 ? "" : "s"}: ${intents.map((intent, i) => `(${i + 1}) ${intent.kind || "ask"} — ${String(intent.text || "").replace(/\s+/g, " ").trim()}`).join("; ")}.`
    : "No intent record was stored with this answer.";
  const titles = [...new Set(quotations.map((q) => q.title).filter(Boolean))];
  const missing = (result?.reasoning?.missing || []).map((item) => item?.source).filter(Boolean);
  const couldnt = [section(result, "What I couldn't find"), section(result, "Not enough evidence in your library")].filter(Boolean);
  const retrievalDid = quotations.length
    ? `Retrieved ${quotations.length} verbatim passage${quotations.length === 1 ? "" : "s"}${titles.length ? ` from ${titles.join(", ")}` : ""}.${missing.length ? ` Nothing retrieved for ${missing.join(", ")}.` : ""}`
    : `No passage was retrieved.${couldnt.length ? ` ${couldnt.join(" ")}` : ""}`;
  const readCount = interpretations.filter((item) => !item.text.startsWith("No separate reading")).length;
  const interpretationDid = quotations.length
    ? (readCount
      ? `Wrote a reading for ${readCount} of ${quotations.length} quotation${quotations.length === 1 ? "" : "s"}, using the analysis sentences already checked against those quotations.`
      : "No separate reading was written. The quotations stand as written.")
    : "No source was interpreted, because nothing was retrieved.";
  const findings = findingsOf(result).filter((item) => item.type !== "verdict");
  const notes = [...new Set(findings.map((item) => item.note || noteForFinding(item)).filter(Boolean))];
  const relationshipDid = notes.length
    ? notes.join(" ")
    : (findings.length
      ? `Marked ${findings.length} relationship${findings.length === 1 ? "" : "s"} (${[...new Set(findings.map((item) => item.type))].join(", ")}).`
      : "No conceptual relationship was marked between the passages.");
  const verdicts = (result?.reasoning?.verdicts || []).flat().filter((item) => item && item.verdict);
  const settled = verdicts.filter((item) => item.verdict === "agree" || item.verdict === "disagree" || item.verdict === "partly");
  const comparisonDid = settled.length
    ? `Compared the sides: ${settled.map((item) => `${item.verdict}${item.how ? ` (${item.how})` : ""}`).join("; ")}.`
    : "No agreement, contradiction, or difference was settled. The passages were not scored against each other.";
  const sure = section(result, "How sure");
  const level = result?.reasoning?.confidence?.level;
  const citationLine = quotations.map((q) => `[${q.n}] ${q.title}${q.where ? `, ${q.where}` : ""}`).join("; ");
  const attributionDid = [level ? `Confidence ${level}.` : "", sure, citationLine].filter(Boolean).join(" ");

  const did = {
    intent: intentDid,
    retrieval: retrievalDid,
    interpretation: interpretationDid,
    relationships: relationshipDid,
    comparison: comparisonDid,
    synthesis: conclusion,
    practical: practical.text,
    attribution: attributionDid || "No source was attributed, because nothing was retrieved."
  };
  return {
    quotations,
    interpretations,
    conclusion,
    practical,
    attribution: did.attribution,
    stages: REASON_STAGES.map((stage) => ({ ...stage, did: did[stage.id] || "" }))
  };
}
