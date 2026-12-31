// Optional, measured-only: a tiny on-device model fusing the passages Yehsa already retrieved into
// two short sentences. Used by the benchmark to answer "can a small model meet 2 seconds?"; Ask
// does not call it. Pure: builds the prompt and checks the output; the caller runs the model.
import { terms } from "../reasoning/bm25.js";

export const FUSION_LIMITS = Object.freeze({ maxTokens: 64, passageChars: 420, passages: 3 });

/** The passages a fusion step may use: the core answer's first part and the verified quotes. */
export function fusionPassages(composed) {
  const out = [];
  if (composed?.lead) out.push({ title: "Yehsa's notes", text: String(composed.lead).replace(/\s+/g, " ").slice(0, FUSION_LIMITS.passageChars) });
  for (const q of composed?.quotes || []) out.push({ title: `${q.title}, ${q.where}`, text: q.text.slice(0, FUSION_LIMITS.passageChars) });
  return out.slice(0, FUSION_LIMITS.passages);
}

/** Chat messages for an instruct model: question + numbered passages only. No device or owner data. */
export function fusionMessages(question, passages) {
  const block = passages.map((p, i) => `[${i + 1}] (${p.title}) ${p.text}`).join("\n");
  return [
    { role: "system", content: "Answer in at most two short sentences using only the numbered passages. Cite them like [1]. If they do not answer, say: not in the passages." },
    { role: "user", content: `Passages:\n${block}\n\nQuestion: ${question}` }
  ];
}

/**
 * Keep only grounded sentences: every number appears in the passages or question, most content
 * words appear in the passages, and citations point at real passages. Returns { text, kept, dropped }.
 */
export function checkFused(output, question, passages) {
  const source = `${passages.map((p) => p.text).join(" ")} ${question}`;
  const have = new Set(terms(source));
  const nums = new Set(source.match(/\d+(?:\.\d+)?/g) || []);
  const kept = [];
  let dropped = 0;
  const sentences = String(output || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z[])/).filter(Boolean);
  for (const s of sentences) {
    if (/not in the passages/i.test(s)) {
      dropped += 1;
      continue;
    }
    const cites = [...s.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
    if (cites.some((n) => n < 1 || n > passages.length)) {
      dropped += 1;
      continue;
    }
    const bare = s.replace(/\[\d+\]/g, "");
    if ((bare.match(/\d+(?:\.\d+)?/g) || []).some((n) => !nums.has(n))) {
      dropped += 1;
      continue;
    }
    const words = terms(bare);
    const inside = words.filter((w) => have.has(w)).length;
    if (!words.length || inside / words.length < 0.7) {
      dropped += 1;
      continue;
    }
    kept.push(s.trim());
  }
  return { text: kept.join(" "), kept: kept.length, dropped };
}
