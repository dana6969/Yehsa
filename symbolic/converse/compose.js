// Compositional replies. Sentence shape comes from the claim's status and
// number, not from a table of questions. Facts in the claim are not rewritten.

import { clip } from "./text.js";

const OPENINGS = ["", "", ""];

function pronoun(entity) {
  if (!entity) return "it";
  if (entity.kind === "person") return entity.number === "plural" ? "they" : "they";
  if (entity.number === "plural") return "they";
  return "it";
}

function verbFor(claim) {
  if (claim.number === "plural") return claim.verbPlural || "are";
  return claim.verb || "is";
}

export function clause(claim, session) {
  let subject = claim.subject;
  const last = session?.lastMention;
  if (claim.allowPronoun && last && last.id === claim.subjectId && !last.ambiguous) {
    subject = pronoun(last);
  }
  const line = `${subject} ${verbFor(claim)} ${claim.complement}`.replace(/\s+/g, " ").trim();
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function statusLine(claim) {
  if (claim.status === "verified" || claim.status === "conversation") return "";
  if (claim.status === "inferred") return "That step is inferred, not a statement from a source.";
  if (claim.status === "hypothesis") return "That is a hypothesis, not a stored fact.";
  if (claim.status === "user") return "That came from you, and it is not marked verified.";
  if (claim.status === "hypothetical") return "That follows only under the premises just given.";
  if (claim.status === "preference") return "That is a preference stored on this phone.";
  return "The evidence on this phone is not enough to state that as a fact.";
}

function sourceLine(claim) {
  const evidence = claim.evidence || [];
  if (!evidence.length) return "";
  return evidence.slice(0, 2).map((item) => {
    const where = [item.source, item.locator].filter(Boolean).join(", ");
    return where ? `Source: ${where}.` : "";
  }).filter(Boolean).join(" ");
}

function transition(rel, index, session) {
  if (index === 0) return "";
  if (rel === "CONTRADICTS") return "On the other hand, ";
  if (rel === "CAUSES") return "Because of that, ";
  if (rel === "SUPPORTS") return "In support of that, ";
  if (session?.lastTransition === "Also") return "";
  return "Also, ";
}

export function compose(meaning, session, mode) {
  const depth = mode || session?.preferences?.mode || "concise";
  const claims = meaning?.claims || [];
  if (meaning?.clarify) return { text: meaning.clarify, opening: "" };
  if (!claims.length) {
    const missing = [meaning?.missing, meaning?.contradiction].filter(Boolean).join(" ");
    return { text: missing || "I don't have that on this phone.", opening: "" };
  }
  const use = depth === "detailed" ? claims.slice(0, 6) : claims.slice(0, 2);
  const sentences = [];
  let lastTransition = "";
  use.forEach((claim, index) => {
    const lead = transition(claim.rel, index, { ...session, lastTransition });
    lastTransition = lead.trim().replace(/,$/, "") || lastTransition;
    const sentence = `${lead}${clause(claim, session)}`.replace(/\s+/g, " ").trim();
    sentences.push(sentence.endsWith(".") ? sentence : `${sentence}.`);
    const status = statusLine(claim);
    const source = sourceLine(claim);
    if (depth === "detailed" || claim.status !== "verified") {
      if (status) sentences.push(status);
    }
    if (source && (depth === "detailed" || claim.status === "verified")) sentences.push(source);
  });
  if (meaning.contradiction) sentences.push(meaning.contradiction);
  if (meaning.alternatives?.length && depth === "detailed") {
    sentences.push(`Other readings: ${meaning.alternatives.slice(0, 3).join("; ")}.`);
  }
  if (meaning.followUp) sentences.push(meaning.followUp);
  let text = sentences.join(" ").replace(/\s+/g, " ").trim();
  if (session?.lastOpening && text.startsWith(session.lastOpening) && session.lastOpening) {
    text = text.slice(session.lastOpening.length).trim();
  }
  const opening = OPENINGS[0];
  if (session) {
    session.lastOpening = opening;
    session.lastTransition = lastTransition;
    const mentioned = use[0];
    if (mentioned?.subjectId) session.lastMention = { id: mentioned.subjectId, kind: mentioned.kind || "thing", number: mentioned.number || "singular", ambiguous: false };
  }
  return { text: clip(text, depth === "detailed" ? 900 : 420), opening };
}
