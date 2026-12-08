// Temporary conversation versus the persisted archive.
// The session holds the live subject, unresolved questions, and a short turn ring.
// The archive is an inverted index of past snippets. Retrieval returns a few
// scored hits, never the whole history. Neural vectors are used only when one
// is already in the vector cache; this file does not load the embedder.

import { getVector } from "../meaning/vector_cache.js";
import { clip, contentTokens, cosine, overlap, titleCase } from "./text.js";
import { limitsOf } from "./limits.js";

const NEXT_STOP = "and|or|is|are|was|were|for|to|with|from|on|in|at|by|of|about|into|over|under|after|before";
const PEOPLE = /^(person|people|man|woman|friend|ranger|child|he|she)$/;
const PLACES = /^(creek|river|mountain|town|city|trail|camp|lake|road)$/;

export function emptySession() {
  return {
    subject: null,
    stack: [],
    turns: [],
    entities: [],
    unresolved: [],
    conclusions: [],
    intentions: [],
    explained: [],
    preferences: { mode: "concise" },
    lastOpening: "",
    lastMeta: null
  };
}

export function emptyArchive() {
  return { items: [], index: {} };
}

export function extractEntities(text) {
  const raw = String(text || "");
  const found = [];
  const re = new RegExp(`\\b(?:the|a|an|my|our)\\s+([a-z][a-z'-]*(?:\\s+(?!${NEXT_STOP}\\b)[a-z][a-z'-]*){0,2})`, "gi");
  let match;
  while ((match = re.exec(raw))) {
    const name = match[1].replace(/\b(is|are|was|were|of|and|or)\b.*$/i, "").trim();
    if (!name || /^(one|other|same|thing|stuff|way|time|other one)$/i.test(name)) continue;
    const head = name.split(/\s+/).pop().toLowerCase();
    const kind = PEOPLE.test(head) ? "person" : PLACES.test(head) ? "place" : "thing";
    found.push({ name, head, kind });
  }
  const pair = raw.match(new RegExp(`\\b(?:the\\s+)?([a-z][a-z'-]+(?:\\s+(?!${NEXT_STOP}\\b)[a-z][a-z'-]+)?)\\s+and\\s+(?:the\\s+)?([a-z][a-z'-]+(?:\\s+(?!${NEXT_STOP}\\b)[a-z][a-z'-]+)?)`, "i"));
  if (pair) {
    for (const name of [pair[1], pair[2]]) {
      const clean = name.trim();
      if (!clean || found.some((item) => item.name.toLowerCase() === clean.toLowerCase())) continue;
      const head = clean.split(/\s+/).pop().toLowerCase();
      found.push({ name: clean, head, kind: PEOPLE.test(head) ? "person" : PLACES.test(head) ? "place" : "thing" });
    }
  }
  const say = raw.match(/\bwhat does (?:the\s+)?(.+?) say about ([^?.]+)/i);
  if (say) {
    found.push({ name: say[1].trim(), head: say[1].trim().split(/\s+/).pop().toLowerCase(), kind: "thing", source: say[1].trim() });
    found.push({ name: say[2].trim(), head: say[2].trim().split(/\s+/).pop().toLowerCase(), kind: "concept", source: say[1].trim() });
  }
  return found;
}

export function noteUser(state, text, intent, limits = limitsOf()) {
  const session = state.session;
  const entities = extractEntities(text);
  const at = new Date().toISOString();
  session.turnCount = (session.turnCount || 0) + 1;
  for (const entity of entities) {
    session.entities.push({ id: entity.name.toLowerCase(), ...entity, at, turn: session.turnCount });
  }
  while (session.entities.length > 32) session.entities.shift();
  const say = String(text || "").match(/\bwhat does (?:the\s+)?(.+?) say about ([^?.]+)/i);
  if (say) {
    const previous = session.subject;
    if (previous) session.stack.push(previous);
    session.subject = { label: say[2].trim(), source: say[1].trim(), at };
  } else if (intent?.kind === "direction") {
    const back = String(text).match(/^back to (.+)$/i);
    const talk = String(text).match(/(?:let's|lets) talk about (.+)$/i);
    const label = (back || talk)?.[1]?.replace(/[?.!]+$/, "").trim();
    if (label) {
      if (session.subject) session.stack.push(session.subject);
      session.subject = { label, source: null, at };
    }
  } else if (entities.length && intent?.kind !== "execute" && !intent?.anaphor) {
    const last = entities[entities.length - 1];
    session.subject = { label: last.name, source: last.source || session.subject?.source || null, at };
  }
  if (/understand|figure out|trying to|i need/i.test(text)) {
    session.intentions.push({ text: clip(text, 120), at });
    session.intentions = session.intentions.slice(-12);
  }
  session.turns.push({ role: "user", text, at, kind: intent?.kind || "statement" });
  while (session.turns.length > limits.maxTurns) session.turns.shift();
  archiveAdd(state, { role: "user", text, at }, limits);
  return state;
}

export function noteReply(state, text, meta, limits = limitsOf(), evidence = []) {
  const clean = String(text || "").trim();
  if (!clean) return state;
  const last = state.session.turns.at(-1);
  if (last?.role === "yehsa" && last.text === clean) return state;
  const at = new Date().toISOString();
  state.session.turns.push({ role: "yehsa", text: clean, at });
  while (state.session.turns.length > limits.maxTurns) state.session.turns.shift();
  const conclusion = {
    id: `c-${(state.seq = (state.seq || 0) + 1)}`,
    text: clip(clean, 400),
    status: meta?.status || "conversation",
    evidence: Array.isArray(evidence) ? evidence.slice(0, 4) : [],
    at
  };
  state.session.conclusions.push(conclusion);
  state.session.conclusions = state.session.conclusions.slice(-12);
  if (meta) state.session.lastMeta = meta;
  archiveAdd(state, { role: "yehsa", text: clean, at, generated: true }, limits);
  return state;
}

function archiveAdd(state, item, limits) {
  const archive = state.archive || (state.archive = emptyArchive());
  const id = `a-${(state.seq = (state.seq || 0) + 1)}`;
  const words = contentTokens(item.text);
  const row = { id, ...item, tokens: words };
  archive.items.push(row);
  for (const word of new Set(words)) {
    if (!archive.index[word]) archive.index[word] = [];
    archive.index[word].push(id);
  }
  while (archive.items.length > limits.maxArchive) {
    const dropped = archive.items.shift();
    for (const word of new Set(dropped.tokens || [])) {
      archive.index[word] = (archive.index[word] || []).filter((itemId) => itemId !== dropped.id);
      if (!archive.index[word].length) delete archive.index[word];
    }
  }
}

export function retrieveArchive(state, query, limit = 4) {
  const archive = state?.archive;
  if (!archive?.items?.length) return [];
  const words = contentTokens(query);
  const ids = new Set();
  for (const word of words) for (const id of archive.index[word] || []) ids.add(id);
  const pool = ids.size
    ? archive.items.filter((item) => ids.has(item.id))
    : [];
  const qv = getVector(query);
  return pool
    .map((item) => {
      let score = overlap(query, item.text);
      if (qv && item.vector) {
        const neural = cosine(qv, item.vector);
        if (neural != null) score = (score + Math.max(0, neural)) / 2;
      }
      return { ...item, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ tokens, vector, ...rest }) => rest);
}

function focusEntity(session) {
  return session.entities.at(-1) || null;
}

function distinctById(list) {
  const out = [];
  const seen = new Set();
  for (const entity of list || []) {
    const id = String(entity?.id || entity?.name || "").toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(entity);
  }
  return out;
}

function distinctEntities(session) {
  return distinctById(session?.entities || []);
}

export function resolveReference(text, session) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const focus = focusEntity(session);
  const subject = session?.subject || null;
  const other = /\bthe other one\b/i.test(raw);
  const discussed = /\bwhat we discussed\b/i.test(raw);
  const why = /^(?:why|how come)\s*[?.!]*$/i.test(raw) || /^why is that\b/i.test(raw);
  const anaphor = /\b(that|this|it|they|them)\b/i.test(raw);

  if (discussed) {
    if (subject?.label) {
      return { text: rewrite(raw, subject.label), referent: subject.label, clarify: null };
    }
    return { text: raw, referent: null, clarify: "Which subject do you mean? The current conversation does not have one stored." };
  }
  if (why) {
    const last = session?.conclusions?.at(-1);
    if (last?.text) return { text: raw, referent: last.text, why: true, clarify: null };
    if (subject?.label) return { text: `Why ${subject.label}?`, referent: subject.label, clarify: null };
    return { text: raw, referent: null, clarify: "Why about what? I don't have a previous conclusion in this conversation." };
  }
  if (other) {
    const list = distinctEntities(session);
    const subjectLabel = String(session?.subject?.label || "").toLowerCase();
    const others = list.filter((entity) => entity.id !== focus?.id && entity.name.toLowerCase() !== subjectLabel);
    const alt = others.at(-1);
    if (!alt) return { text: raw, referent: null, clarify: "I only have one thing in this conversation, so there isn't another one yet." };
    return { text: rewrite(raw, alt.name), referent: alt.name, clarify: null };
  }
  if ((anaphor || /^(?:that|this|it)\s*[?.!]*$/i.test(raw)) && !focus && !subject && !why && !other) {
    return { text: raw, referent: null, clarify: null };
  }
  if (anaphor || /^(?:that|this|it)\s*[?.!]*$/i.test(raw)) {
    const prevTurn = session?.turnCount || 0;
    const fromPrev = distinctById((session?.entities || []).filter((entity) => entity.turn === prevTurn));
    if (fromPrev.length >= 2) {
      const names = fromPrev.map((entity) => entity.name);
      return {
        text: raw,
        referent: null,
        clarify: `Do you mean ${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}?`
      };
    }
    const name = focus?.name || subject?.label;
    if (!name) return { text: raw, referent: null, clarify: "What does that refer to? Nothing earlier in this conversation is stored as the subject." };
    return { text: rewrite(raw, name), referent: name, clarify: null };
  }
  return { text: raw, referent: null, clarify: null };
}

function rewrite(raw, name) {
  const label = name;
  if (/^(?:why|how come)\b/i.test(raw)) return `Why ${label}?`;
  if (/\bcompare|differ|difference|versus|vs\.?\b/i.test(raw)) return raw;
  if (/^(?:that|this|it|the other one|that one|this one)\s*[?.!]*$/i.test(raw)) return label;
  return raw
    .replace(/\bthe other one\b/ig, label)
    .replace(/\bwhat we discussed\b/ig, label)
    .replace(/\b(that|this|it)\b/i, label);
}

export function compareRewrite(text, session) {
  const raw = String(text || "").replace(/[?.!]+$/, "").trim();
  if (!/\b(compare|differ|difference|versus|vs\.?)\b/i.test(raw)) return null;
  const withWhat = raw.match(/\b(?:with|from|to|and)\s+(?:the\s+)?([A-Z][^?.!]{2,60}|[a-z][^?.!]{2,40})$/);
  const other = withWhat?.[1]?.replace(/[?.!]+$/, "").trim();
  const subject = session?.subject;
  if (!other || !subject?.label) return null;
  const left = subject.source ? titleCase(subject.source) : titleCase(subject.label);
  return `compare ${left} and ${other} on ${subject.label}`;
}

export function describedSubject(text) {
  const say = String(text || "").match(/\bwhat does (?:the\s+)?(.+?) say about ([^?.]+)/i);
  if (!say) return null;
  return { source: say[1].trim(), label: say[2].trim() };
}
