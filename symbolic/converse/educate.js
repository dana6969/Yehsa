// Educational import. Lessons feed concepts, relations, and evidence.
// Conversational examples and exercise answers are stored apart from facts
// and are not returned as answers to their own prompts.

import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { addEdge } from "./relations.js";
import { learnCycle } from "./learn.js";
import { limitsOf } from "./limits.js";

export function sourceOnDevice(provenance, extra = []) {
  const title = String(provenance?.source || provenance?.title || "").toLowerCase().trim();
  if (title.length < 4) return false;
  const names = [
    ...extra,
    ...BUNDLED_BOOKS.flatMap((book) => [book.title, ...(book.aliases || [])]),
    ...MANUALS.flatMap((book) => [book.title, book.pub, ...(book.aliases || [])])
  ];
  return names.some((name) => {
    const value = String(name || "").toLowerCase().trim();
    return value.length >= 4 && (title === value || title.includes(value));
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
  const limits = limitsOf(options.limits);
  const parsed = parseLessons(text);
  const start = options.start || 0;
  const maxItems = options.maxItems || parsed.lessons.length;
  const warnings = [...parsed.errors];
  let applied = 0;
  const slice = parsed.lessons.slice(start, start + maxItems);
  for (const lesson of slice) {
    if (Date.now() - (options.startedAt || Date.now()) > limits.timeMs && applied > 0 && options.startedAt) break;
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

function applyLesson(state, lesson, warnings, options = {}) {
  const provenance = lesson.provenance && lesson.provenance.title
    ? { source: lesson.provenance.title, locator: lesson.provenance.locator || lesson.provenance.author || "" }
    : null;
  const onDevice = options.ownerVerified === true || sourceOnDevice(provenance, options.sources || []);
  const base = lessonRecord(provenance, onDevice);
  if (options.ownerVerified === true) base.ownerVerified = true;
  if (lesson.definition) {
    learnCycle(state, { ...base, text: `${lesson.concept}: ${lesson.definition}` });
  }
  for (const principle of lesson.principles || []) {
    learnCycle(state, { ...base, text: String(principle), concepts: lesson.concept });
  }
  for (const rel of lesson.relationships || []) {
    const known = ["IS_A", "PART_OF", "CAUSES", "REQUIRES", "CONTRADICTS", "SUPPORTS", "PRECEDES", "IMPLIES", "RESEMBLES", "DIFFERS_FROM", "DEPENDS_ON"];
    if (!known.includes(String(rel.rel || "").toUpperCase())) {
      warnings.push(`Skipped an unknown relation on ${lesson.concept}.`);
      continue;
    }
    const verified = Boolean(onDevice && rel.evidence);
    const added = addEdge(state.relations, {
      rel: rel.rel,
      from: rel.from || lesson.concept,
      to: rel.to,
      status: verified ? "verified" : "unresolved",
      provenance: verified ? provenance : null,
      evidence: rel.evidence ? [{ source: provenance?.source || "lesson", locator: provenance?.locator || "", text: String(rel.evidence) }] : []
    });
    if (!added.ok) warnings.push(added.reason);
  }
  for (const item of lesson.supportingEvidence || []) {
    learnCycle(state, {
      text: String(item.text || item),
      category: onDevice ? "verified" : "imported",
      onDevice,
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
