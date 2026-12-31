// Educational import. Lessons feed concepts, relations, and evidence.
// Conversational examples and exercise answers are stored apart from facts
// and are not returned as answers to their own prompts.

import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { addEdge } from "./relations.js";
import { learnCycle } from "./learn.js";

function normTitle(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function sourceOnDevice(provenance, extra = []) {
  const title = normTitle(provenance?.source || provenance?.title || "");
  if (title.length < 3) return false;
  const names = [
    ...extra,
    ...BUNDLED_BOOKS.flatMap((book) => [book.title, ...(book.aliases || [])]),
    ...MANUALS.flatMap((book) => [book.title, book.pub, ...(book.aliases || [])])
  ];
  return names.some((name) => normTitle(name) === title);
}

function evidenceText(value) {
  return String(value || "").toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9'\s]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Verification is conservative: a claim must be quoted as a complete passage span.
 * Word-overlap alone cannot distinguish an assertion from its negation.
 * Paraphrases are imported, pending owner verification.
 */
export function lessonSupported(lesson, passages = []) {
  const provenance = lesson?.provenance;
  if (!sourceOnDevice(provenance)) return false;
  const claims = [lesson.definition, ...(lesson.principles || [])].filter(Boolean).map(evidenceText);
  const title = normTitle(provenance.title || provenance.source || "");
  const rows = (passages || []).filter((row) => normTitle(row?.title || row?.source || "") === title);
  return claims.length > 0 && claims.every((claim) => {
    if (claim.split(" ").length < 4) return false;
    return rows.some((row) => {
      // Match from the beginning of a sentence, avoiding "it is false that <claim>".
      return String(row.text || "").split(/(?<=[.!?])\s+/).some((sentence) => {
        const text = evidenceText(sentence);
        if (text === claim) return true;
        const tail = text.startsWith(claim + " ") ? text.slice(claim.length + 1) : "";
        return /^(?:of|in|for|by|with|at)\b/.test(tail) && !/\b(?:not|never|false|except|unless|but|however)\b/.test(tail);
      });
    });
  });
}

const NEED = ["concept"];

export function parseLessons(text) {
  const raw = String(text || "").trim();
  if (!raw) return { lessons: [], errors: ["The file is empty."] };
  try {
    const data = JSON.parse(raw);
    const lessons = Array.isArray(data) ? data : [data];
    return check(lessons);
  } catch {
    const lessons = [];
    const errors = [];
    raw.split(/\n+/).forEach((line, index) => {
      if (!line.trim()) return;
      try {
        lessons.push(JSON.parse(line));
      } catch (error) {
        errors.push(`Line ${index + 1} is not JSON (${error.message}).`);
      }
    });
    const checked = check(lessons);
    return { lessons: checked.lessons, errors: [...errors, ...checked.errors] };
  }
}

function check(lessons) {
  const errors = [];
  const good = [];
  for (const lesson of lessons) {
    if (!lesson || typeof lesson !== "object" || Array.isArray(lesson)) {
      errors.push("A lesson has to be an object.");
      continue;
    }
    const missing = NEED.filter((key) => !String(lesson[key] || "").trim());
    if (missing.length) errors.push(`A lesson is missing ${missing.join(", ")}.`);
    else good.push(lesson);
  }
  return { lessons: good, errors };
}

export function importLessons(text, state, options = {}) {
  const parsed = parseLessons(text);
  const start = options.start || 0;
  const maxItems = options.maxItems || parsed.lessons.length;
  const warnings = [...parsed.errors];
  let applied = 0;
  const slice = parsed.lessons.slice(start, start + maxItems);
  for (const lesson of slice) {
    applyLesson(state, lesson, warnings, options);
    applied += 1;
  }
  const next = start + applied;
  return {
    state,
    applied,
    warnings,
    done: next >= parsed.lessons.length,
    next,
    total: parsed.lessons.length
  };
}

function lessonRecord(provenance, onDevice) {
  return {
    category: onDevice ? "verified" : "imported",
    provenance,
    onDevice,
    evidence: provenance ? [{ source: provenance.source, locator: provenance.locator }] : []
  };
}

function lessonProvenance(lesson) {
  const title = lesson?.provenance?.title || lesson?.provenance?.source || lesson?.source || "";
  if (!String(title).trim()) return null;
  return {
    source: String(title).trim(),
    locator: lesson?.provenance?.locator || lesson?.provenance?.author || lesson?.locator || ""
  };
}

function applyLesson(state, lesson, warnings, options = {}) {
  const provenance = lessonProvenance(lesson);
  const onDevice = options.ownerVerified === true || lessonSupported({ ...lesson, provenance: provenance ? { ...(lesson.provenance || {}), title: provenance.source, source: provenance.source } : lesson.provenance }, options.passages || []);
  const base = lessonRecord(provenance, onDevice);
  if (options.ownerVerified === true) base.ownerVerified = true;
  if (lesson.definition) {
    learnCycle(state, { ...base, text: `${lesson.concept}: ${lesson.definition}` });
  }
  for (const principle of lesson.principles || []) {
    learnCycle(state, { ...base, text: String(principle), concepts: lesson.concept });
  }
  for (const rel of lesson.relationships || lesson.relations || []) {
    const known = ["IS_A", "PART_OF", "CAUSES", "REQUIRES", "CONTRADICTS", "SUPPORTS", "PRECEDES", "IMPLIES", "RESEMBLES", "DIFFERS_FROM", "DEPENDS_ON"];
    if (!known.includes(String(rel.rel || "").toUpperCase())) {
      warnings.push(`Skipped an unknown relation on ${lesson.concept}.`);
      continue;
    }
    const verified = Boolean(options.ownerVerified === true && rel.evidence);
    const added = addEdge(state.relations, {
      rel: rel.rel,
      from: rel.from || lesson.concept,
      to: rel.to,
      status: verified ? "verified" : "inferred",
      provenance,
      inferredBy: verified ? null : { rule: "lesson", fromIds: [] },
      evidence: rel.evidence ? [{ source: provenance?.source || "lesson", locator: provenance?.locator || "", text: String(rel.evidence) }] : []
    });
    if (!added.ok) warnings.push(added.reason);
  }
  for (const item of lesson.supportingEvidence || []) {
    learnCycle(state, {
      text: String(item.text || item),
      category: options.ownerVerified === true ? "verified" : "imported",
      onDevice: options.ownerVerified === true,
      provenance: provenance || { source: item.source || "lesson", locator: "" },
      evidence: [{ source: item.source || provenance?.source || "lesson", locator: provenance?.locator || "" }],
      concepts: lesson.concept
    });
  }
  for (const item of lesson.counterexamples || []) {
    learnCycle(state, { text: `Counterexample for ${lesson.concept}: ${item}`, category: "unresolved", concepts: lesson.concept });
  }
  for (const item of lesson.misconceptions || []) {
    learnCycle(state, { text: `Misconception about ${lesson.concept}: ${item}`, category: "unresolved", concepts: lesson.concept });
    if (lesson.definition) {
      addEdge(state.relations, {
        rel: "CONTRADICTS",
        from: lesson.concept,
        to: String(item).slice(0, 80),
        status: "inferred",
        inferredBy: { rule: "misconception", fromIds: [] },
        evidence: []
      });
    }
  }
  for (const exercise of lesson.exercises || []) {
    learnCycle(state, {
      text: `Exercise: ${exercise.prompt || ""}`,
      category: "exercise",
      concepts: lesson.concept,
      evidence: [{ expected: exercise.expected || [], alternatives: exercise.alternatives || [] }]
    });
  }
  for (const example of lesson.conversationalExamples || []) {
    learnCycle(state, {
      text: `Example only: ${example.user || ""}`,
      category: "example",
      concepts: "example"
    });
  }
}
