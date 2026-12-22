// Notes this phone keeps (saved answers, corrections). Lookup only: no model is retrained, nothing is sent.
// A note is stored only when the caller approves it. Hidden notes are not retrieved.
// A trusted safety note wins over a learned one.

import { queryTokens, textHasToken } from "./book_search.js";
import { modelDangerWarning } from "./model_link.js";

const TRUSTED_SAFETY = [
  "Do not rub frostbite with snow or ice.",
  "A tourniquet is a last resort, not the first step for a small wound.",
  "Do not cut or suck a snakebite.",
  "Urine and seawater are not drinking water."
];

export function emptyLearned(deviceId = null) {
  return {
    deviceId: deviceId || null,
    notes: [],
    phrases: [],
    feedback: [],
    stats: { week: weekKey(), learnedAnswers: 0, modelAsks: 0 },
    rejected: false
  };
}

export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function cleanNote(raw) {
  return {
    id: String(raw?.id || `learned-${Date.now()}`),
    title: String(raw?.title || "Learned note").slice(0, 80),
    text: String(raw?.text || "").slice(0, 1200),
    source: String(raw?.source || "this phone").slice(0, 80),
    date: raw?.date || new Date().toISOString(),
    tags: Array.isArray(raw?.tags) ? raw.tags.map((tag) => String(tag).slice(0, 32)).slice(0, 8) : [],
    confidence: raw?.confidence === "confirmed" || raw?.confidence === "hidden" ? raw.confidence : "unverified",
    question: String(raw?.question || "").slice(0, 300),
    helpful: Number(raw?.helpful) || 0,
    hidden: raw?.hidden === true || raw?.confidence === "hidden"
  };
}

export function proposeLearned(input) {
  const note = cleanNote(input);
  if (!note.text.trim()) return { ok: false, note: null, reason: "There is no text to learn." };
  return { ok: true, note, reason: null };
}

export function approveLearned(store, proposal) {
  const current = store || emptyLearned();
  if (!proposal?.ok || !proposal.note) return current;
  const note = cleanNote({ ...proposal.note, confidence: "unverified", hidden: false, helpful: 0 });
  return { ...current, notes: [...current.notes, note].slice(-200) };
}

export function openLearned(stored, deviceId) {
  if (!stored || typeof stored !== "object") return emptyLearned(deviceId);
  if (stored.deviceId && deviceId && stored.deviceId !== deviceId) {
    return { ...emptyLearned(deviceId), rejected: true };
  }
  // R8: notes saved with web page chrome in them stay hidden from answers (see noteHasJunk).
  const notes = (stored.notes || []).map(cleanNote);
  const phrases = (stored.phrases || []).filter((pair) => pair?.from && pair?.to).slice(-80);
  return {
    deviceId: deviceId || stored.deviceId || null,
    notes,
    phrases,
    feedback: Array.isArray(stored.feedback) ? stored.feedback.slice(-80) : [],
    stats: rollWeek(stored.stats),
    rejected: false
  };
}

function noteStamp(note) {
  const at = Date.parse(note?.date);
  return Number.isFinite(at) ? at : 0;
}

function noteContentKey(note) {
  return `${String(note?.title || "").trim().toLowerCase()}\n${String(note?.text || "").trim().toLowerCase()}`;
}

/** Import notes from a file. Default is merge: keep notes already on this phone, and keep the newer copy of a duplicate. */
export function importLearned(stored, deviceId, current = null, { replace = false } = {}) {
  const opened = openLearned({ ...(stored || {}), deviceId: null }, null);
  const incoming = { ...opened, deviceId: deviceId || null, rejected: false };
  if (replace || !current || current.rejected) return incoming;
  const byId = new Map();
  const byContent = new Map();
  const kept = [];
  const remember = (note) => {
    byId.set(note.id, note);
    byContent.set(noteContentKey(note), note);
  };
  for (const note of current.notes || []) {
    kept.push(note);
    remember(note);
  }
  for (const note of incoming.notes || []) {
    const existing = byId.get(note.id) || byContent.get(noteContentKey(note));
    if (!existing) {
      kept.push(note);
      remember(note);
      continue;
    }
    const winner = noteStamp(note) >= noteStamp(existing) ? { ...note, id: existing.id } : existing;
    const index = kept.findIndex((item) => item.id === existing.id);
    if (index >= 0) kept[index] = winner;
    remember(winner);
  }
  const phrases = [...(current.phrases || [])];
  for (const pair of incoming.phrases || []) {
    if (!pair?.from || !pair?.to) continue;
    if (!phrases.some((item) => item.from === pair.from && item.to === pair.to)) phrases.push(pair);
  }
  return {
    deviceId: deviceId || current.deviceId || null,
    notes: kept.slice(-200),
    phrases: phrases.slice(-80),
    feedback: [...(current.feedback || []), ...(incoming.feedback || [])].slice(-80),
    stats: current.stats || incoming.stats,
    rejected: false
  };
}

export function exportLearned(store) {
  const current = store || emptyLearned();
  return JSON.stringify({
    kind: "yehsa-learned-notes",
    deviceId: current.deviceId || null,
    notes: current.notes || [],
    phrases: current.phrases || [],
    feedback: current.feedback || [],
    stats: current.stats || emptyLearned().stats
  });
}

function rollWeek(stats, date = new Date()) {
  const week = weekKey(date);
  if (!stats || stats.week !== week) return { week, learnedAnswers: 0, modelAsks: 0 };
  return {
    week,
    learnedAnswers: Number(stats.learnedAnswers) || 0,
    modelAsks: Number(stats.modelAsks) || 0
  };
}

export function recordLearnedAnswer(store, date = new Date()) {
  const current = store || emptyLearned();
  const stats = rollWeek(current.stats, date);
  return { ...current, stats: { ...stats, learnedAnswers: stats.learnedAnswers + 1 } };
}

export function recordModelAsk(store, date = new Date()) {
  const current = store || emptyLearned();
  const stats = rollWeek(current.stats, date);
  return { ...current, stats: { ...stats, modelAsks: stats.modelAsks + 1 } };
}

export function learnedSummary(store) {
  const current = store || emptyLearned();
  const visible = (current.notes || []).filter((note) => !note.hidden);
  const stats = rollWeek(current.stats);
  const count = visible.length === 1 ? "1 saved note" : `${visible.length} saved notes`;
  const used = stats.learnedAnswers === 1 ? "used once this week" : `used ${stats.learnedAnswers} times this week`;
  return `${count} on this phone, ${used}.`;
}

export function markHelpful(store, id) {
  const current = store || emptyLearned();
  return {
    ...current,
    notes: current.notes.map((note) => {
      if (note.id !== id || note.hidden) return note;
      const helpful = note.helpful + 1;
      return { ...note, helpful, confidence: helpful >= 2 ? "confirmed" : note.confidence };
    }),
    feedback: [...current.feedback, { id, verdict: "helpful", at: new Date().toISOString() }].slice(-80)
  };
}

function firstSentence(text) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  const match = flat.match(/^(.{8,120}?[.!?])(\s|$)/);
  const line = match ? match[1] : flat.slice(0, 80);
  return line.replace(/[.!?]$/, "").slice(0, 80) || "Saved answer";
}

/**
 * The user tapped Yes under a trusted answer. Keep that answer as a learned note on this
 * phone so it shows on "What Yehsa has learned". A second Yes on the same question counts
 * up instead of adding a duplicate. Learned notes are only retrieved when no trusted note
 * answers, so this never overrides a field note.
 */
export function saveHelpfulAnswer(store, answer) {
  const current = store || emptyLearned();
  const text = scrubNoteText(answerBody(answer?.text));
  if (!text) return current;
  const question = String(answer?.question || "").trim().slice(0, 300);
  const key = question.toLowerCase();
  const existing = (current.notes || []).find((note) => !note.hidden && key && note.question.toLowerCase() === key && note.source === "a chat answer");
  if (existing) return markHelpful(current, existing.id);
  const note = cleanNote({
    id: `learned-${Date.now()}-${(current.notes || []).length}`,
    title: answer?.title && !/^guide_|_\d+$/.test(String(answer.title)) ? answer.title : firstSentence(text),
    text,
    source: "a chat answer",
    question,
    tags: answer?.symbol ? [String(answer.symbol)] : [],
    helpful: 1
  });
  return {
    ...current,
    notes: [...(current.notes || []), note].slice(-200),
    feedback: [...(current.feedback || []), { id: note.id, verdict: "helpful", at: new Date().toISOString() }].slice(-80)
  };
}

export function recordFeedback(store, entry) {
  const current = store || emptyLearned();
  const item = {
    id: String(entry?.symbol || entry?.id || "answer").slice(0, 80),
    verdict: String(entry?.verdict || "not-quite").slice(0, 20),
    reason: entry?.reason ? String(entry.reason).slice(0, 60) : null,
    question: String(entry?.question || "").slice(0, 300),
    at: new Date().toISOString()
  };
  return { ...current, feedback: [...(current.feedback || []), item].slice(-80) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

// "From a chat answer · 17 Nov 2026"
export function noteOrigin(note) {
  const source = String(note?.source || "");
  let from = "From this phone";
  if (/correction/i.test(source)) from = "From your correction";
  else if (/chat answer/i.test(source)) from = "From a chat answer";
  else if (/model/i.test(source)) from = "From a connected model";
  else if (/field note|you saved|your note/i.test(source)) from = "From a note you saved";
  else if (/import/i.test(source)) from = "From a file you imported";
  else if (/mesh|peer/i.test(source)) from = "From a nearby phone";
  const when = shortDate(note?.date);
  return when ? `${from} · ${when}` : from;
}

export function confirmLearned(store, id) {
  const current = store || emptyLearned();
  return {
    ...current,
    notes: current.notes.map((note) => note.id === id ? { ...note, confidence: "confirmed", hidden: false } : note)
  };
}

export function markNotRight(store, id) {
  const current = store || emptyLearned();
  return {
    ...current,
    notes: current.notes.map((note) => note.id === id ? { ...note, hidden: true, confidence: "hidden" } : note),
    feedback: [...current.feedback, { id, verdict: "not-right", at: new Date().toISOString() }].slice(-80)
  };
}

export function rememberPhrase(store, from, to) {
  const current = store || emptyLearned();
  const left = String(from || "").trim().toLowerCase();
  const right = String(to || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9 '-]{1,40}$/.test(left) || !/^[a-z0-9][a-z0-9 '-]{1,40}$/.test(right)) return current;
  if (left === right) return current;
  const phrases = current.phrases.filter((pair) => pair.from !== left);
  return { ...current, phrases: [...phrases, { from: left, to: right }].slice(-80) };
}

export function phraseFromFeedback(question, symbol) {
  const tokens = queryTokens(question);
  if (tokens.length < 1 || tokens.length > 4) return null;
  if (!symbol || !/^[a-z0-9_-]{3,32}$/i.test(symbol)) return null;
  return { from: tokens.join(" "), to: String(symbol).replace(/_/g, " ") };
}

export function conflictsTrustedSafety(noteText) {
  return Boolean(modelDangerWarning(noteText));
}

// R8: a learned note answers only when it is about what was asked. Words that say what kind of
// answer is wanted ("explain", "factors", "patterns", "use", "saved") do not count as overlap,
// and most of the question's subject words must be in the note, so a long question cannot be
// "answered" by a hunting note that shares two stray words.
const NOT_SUBJECT = new Set(("explain explained explaining describe tell give show list identify answer answers question questions "
  + "use using used saved save read reading just source sources primary document documents encyclopedia encyclopedias book books "
  + "manual pdf note notes chat yehsa please brief briefly each every biggest greatest most least main major three two four five "
  + "first second third factor factors reason reasons cause causes contributed contribute impact believe think approximately "
  + "about when what which where why how who whose different across look patterns pattern repeatedly consistently emerge "
  + "conclusions conclusion draw explicitly stated actually distinguish facts deductions own yet understand understood humanity "
  + "human humans knowledge things thing kind kinds way ways time times really also know say says").split(" "));

/** The subject words of a question (what it is about), for matching saved notes. */
export function subjectTokens(question) {
  return queryTokens(question).filter((t) => !NOT_SUBJECT.has(t));
}

// Page chrome saved with an old web answer ("com, Nov 24, 2026. _=1795557549451").
const JUNK_NOTE = /(?:^|\s)_=\d{6,}|\b\d{12,13}\b|\b(?:com|org|net|gov),\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+\d{4}/i;

export function noteHasJunk(note) {
  return JUNK_NOTE.test(`${note?.title || ""} ${note?.text || ""}`);
}

/** Strip page chrome from a note's text before it is shown. */
export function scrubNoteText(text) {
  return String(text || "")
    .replace(/(?:^|\s)_=\d+\b/g, " ")
    .replace(/\b\d{12,13}\b/g, " ")
    .replace(/\s*,?\s*\b(?:[a-z0-9-]+\.)*(?:com|org|net|gov|edu)\b,?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s+\d{4}\.?/gi, ".")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\.{2,}/g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function retrieveLearned(question, store) {
  const current = store || emptyLearned();
  const tokens = subjectTokens(question);
  if (!tokens.length) return null;
  // A long, many-part question is not a lookup of one saved answer.
  if (queryTokens(question).length > 14) return null;
  let best = null;
  let bestScore = 0;
  for (const note of current.notes || []) {
    if (note.hidden || note.confidence === "hidden") continue;
    if (conflictsTrustedSafety(note.text)) continue;
    if (noteHasJunk(note)) continue;
    const hay = `${note.title} ${note.text} ${note.question} ${(note.tags || []).join(" ")}`;
    let score = 0;
    for (const token of tokens) {
      if (textHasToken(hay, token)) score += 1;
    }
    if (score > bestScore) {
      best = note;
      bestScore = score;
    }
  }
  const need = tokens.length === 1 ? 1 : Math.max(Math.min(2, tokens.length), Math.ceil(tokens.length * 0.6));
  if (!best || bestScore < need) return null;
  return best;
}

export function learnedShareText(note) {
  return `Learned on this device from ${note?.source || "this phone"}. ${note?.title || "Note"}: ${note?.text || ""}`.slice(0, 500);
}

export function formatLearned(note) {
  return `Learned on this device from ${note.source}. ${scrubNoteText(note.text)}`;
}

// Kinds of answer that are not kept as a new learned note on Yes: they already live in a saved
// document, a book, the web review queue, or are a learned note themselves.
const NOT_SAVED_KINDS = new Set(["web", "live", "document", "library", "learned", "synthesis", "doc-reasoned", "imported", "spiritual"]);

export function savesAsLearned(kind) {
  return !NOT_SAVED_KINDS.has(String(kind || ""));
}

/** The answer text to keep: no "Here is what I have." opener, no follow-up offer line. */
export function answerBody(text) {
  const lines = String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const kept = lines.filter((l, i) => !(i === lines.length - 1 && lines.length > 1 && /^(?:want me to|shall i|would you like|should i)\b.*\?$/i.test(l)));
  return kept.join("\n").replace(/^(?:okay, )?(?:here is what (?:i have|the notes say)|from what you have told me before:|staying with that, here is more)[.:]?\s*/i, "").trim();
}

export function editLearned(store, id, patch) {
  const current = store || emptyLearned();
  return {
    ...current,
    notes: current.notes.map((note) => note.id === id ? cleanNote({ ...note, ...patch, id }) : note)
  };
}

export function deleteLearned(store, id) {
  const current = store || emptyLearned();
  return { ...current, notes: current.notes.filter((note) => note.id !== id) };
}

export function resetLearned(deviceId) {
  return emptyLearned(deviceId);
}

export function searchLearned(store, query) {
  const tokens = queryTokens(query);
  const notes = (store?.notes || []);
  if (!tokens.length) return notes;
  return notes.filter((note) => {
    const hay = `${note.title} ${note.text} ${note.question} ${(note.tags || []).join(" ")}`;
    return tokens.every((token) => textHasToken(hay, token));
  });
}

export function reviewLearned(store) {
  const notes = store?.notes || [];
  const proposals = [];
  const seen = new Map();
  for (const note of notes) {
    if (note.hidden) continue;
    const key = note.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (key && seen.has(key)) {
      proposals.push({
        id: `merge-${note.id}`,
        agent: "curator",
        kind: "merge",
        noteIds: [seen.get(key).id, note.id],
        text: `Curator: “${note.title}” repeats another learned note. Approve to merge them. Nothing changes until you approve.`
      });
    } else if (key) seen.set(key, note);
    if (conflictsTrustedSafety(note.text)) {
      proposals.push({
        id: `safety-${note.id}`,
        agent: "verifier",
        kind: "remove",
        noteIds: [note.id],
        text: "Verifier: this learned note conflicts with a trusted safety note. Approve to hide it. The trusted note stays."
      });
    }
    if (modelDangerWarning(note.text)) {
      proposals.push({
        id: `corpus-${note.id}`,
        agent: "corpus",
        kind: "remove",
        noteIds: [note.id],
        text: "Corpus health: this learned note makes a first-aid claim. Approve to remove it from retrieval. It was never a trusted note."
      });
    }
  }
  return proposals;
}

export function applyLearnedReview(store, proposal, approved) {
  if (approved !== true || !proposal) return store || emptyLearned();
  const current = store || emptyLearned();
  if (proposal.kind === "remove") {
    const ids = new Set(proposal.noteIds || []);
    return {
      ...current,
      notes: current.notes.map((note) => ids.has(note.id) ? { ...note, hidden: true, confidence: "hidden" } : note)
    };
  }
  if (proposal.kind === "merge") {
    const ids = proposal.noteIds || [];
    const parts = current.notes.filter((note) => ids.includes(note.id));
    if (parts.length < 2) return current;
    const [keep, ...rest] = parts;
    const merged = {
      ...keep,
      text: [keep.text, ...rest.map((note) => note.text)].join(" "),
      tags: [...new Set(parts.flatMap((note) => note.tags || []))].slice(0, 8)
    };
    const drop = new Set(rest.map((note) => note.id));
    return { ...current, notes: current.notes.filter((note) => !drop.has(note.id)).map((note) => note.id === keep.id ? merged : note) };
  }
  return current;
}

export const TRUSTED_SAFETY_LINES = TRUSTED_SAFETY;
