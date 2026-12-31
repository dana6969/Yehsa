// Temporary conversation versus the persisted archive.
// The session holds the live subject, unresolved questions, and a short turn ring.
// The archive is an inverted index of past snippets. Retrieval returns a few
// scored hits, never the whole history. Neural vectors are used only when one
// is already in the vector cache; this file does not load the embedder.

import { BUNDLED_BOOKS, MANUALS } from "../library/library.js";
import { getVector } from "../meaning/vector_cache.js";
import { clip, contentTokens, cosine, overlap, titleCase } from "./text.js";
import { limitsOf } from "./limits.js";

const NEXT_STOP = "and|or|is|are|was|were|for|to|with|from|on|in|at|by|of|about|into|over|under|after|before|say|says|said|compare|compared|does|do|did|mean|means";
const JUNK = new Set("say says said compare compared comparison does do did mean means fear scared afraid terrified grief grieving lonely panic about how what that this it they them one other true work help safe note lines the a an".split(" "));
const PEOPLE = /^(person|people|man|woman|friend|ranger|child|he|she)$/;
const PLACES = /^(creek|river|mountain|town|city|trail|camp|lake|road|ridge|valley|woods|forest)$/;

function goodName(name) {
  const parts = String(name || "").toLowerCase().replace(/[^a-z0-9'\s-]+/g, " ").split(/\s+/).filter((part) => part && !JUNK.has(part));
  if (!parts.length || parts.length > 8) return false;
  return parts.some((part) => part.length > 2);
}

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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function booksIn(text) {
  const raw = String(text || "");
  const found = [];
  for (const book of [...BUNDLED_BOOKS, ...MANUALS]) {
    const aliases = [book.title, ...(book.aliases || []), book.pub].filter((alias) => String(alias || "").trim().length >= 3);
    let at = -1;
    for (const alias of aliases) {
      const needle = String(alias).toLowerCase().trim();
      const match = raw.toLowerCase().match(new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:[^a-z0-9]|$)`));
      if (!match || match.index == null) continue;
      const pos = match.index + (match[0].toLowerCase().startsWith(needle) ? 0 : 1);
      if (at < 0 || pos < at) at = pos;
    }
    if (at >= 0) found.push({ id: book.id, name: book.title, head: "book", kind: "book", at });
  }
  found.sort((a, b) => a.at - b.at);
  return found;
}

function bookEntities(text) {
  return booksIn(text).map(({ at, ...entity }) => entity);
}

function canonicalId(entity) {
  const book = booksIn(entity?.name || entity?.id || "")[0];
  return book?.id || String(entity?.id || entity?.name || "").toLowerCase();
}

export function extractEntities(text) {
  const raw = String(text || "");
  const found = bookEntities(raw);
  const re = new RegExp(`\\b(?:the|a|an|my|our)\\s+([a-z][a-z'-]*(?:\\s+(?!${NEXT_STOP}\\b)[a-z][a-z'-]*){0,2})`, "gi");
  let match;
  while ((match = re.exec(raw))) {
    const name = match[1].replace(/\b(is|are|was|were|of|and|or)\b.*$/i, "").trim();
    if (!goodName(name)) continue;
    const head = name.split(/\s+/).pop().toLowerCase();
    if (JUNK.has(head)) continue;
    if (booksIn(name).length) continue;
    const kind = PEOPLE.test(head) ? "person" : PLACES.test(head) ? "place" : "thing";
    if (found.some((item) => canonicalId(item) === name.toLowerCase() || item.name.toLowerCase() === name.toLowerCase())) continue;
    found.push({ id: name.toLowerCase(), name, head, kind });
  }
  const place = raw.match(/\b(?:by|near|at|under|on)\s+the\s+([a-z]{3,})\b/i);
  if (place && goodName(place[1]) && !found.some((item) => item.name.toLowerCase() === place[1].toLowerCase())) {
    found.push({ id: place[1].toLowerCase(), name: place[1], head: place[1].toLowerCase(), kind: PLACES.test(place[1]) ? "place" : "thing" });
  }
  return found.filter((item) => item.kind === "book" || item.kind === "place" || item.kind === "thing" || item.kind === "person");
}

export function noteUser(state, text, intent, limits = limitsOf()) {
  const session = state.session;
  const entities = extractEntities(text);
  const at = new Date().toISOString();
  session.turnCount = (session.turnCount || 0) + 1;
  for (const entity of entities) {
    const id = canonicalId(entity);
    session.entities.push({ ...entity, id, at, turn: session.turnCount });
    if (entity.kind === "book" || entity.kind === "place" || entity.kind === "thing") session.focusId = id;
  }
  while (session.entities.length > 32) session.entities.shift();
  const books = entities.filter((entity) => entity.kind === "book");
  const things = entities.filter((entity) => entity.kind !== "book");
  if (books.length >= 2) {
    const members = books.slice(0, 2).map((entity) => ({ id: entity.id, name: entity.name }));
    const subject = compareSubjectId(text, members) || members[0].id;
    session.pair = { members, discussedId: subject, focusId: subject };
    session.discussedId = subject;
    session.focusId = subject;
    session.sourceName = members.find((member) => member.id === subject)?.name || members[0].name;
  } else if (books.length === 1 && /\b(compare|differ|difference|versus|vs\.?)\b/i.test(text) && session.sourceName && session.discussedId !== books[0].id) {
    const previous = { id: session.discussedId, name: session.sourceName };
    const aboutPrevious = /\bhow does (?:the\s+)?(?:that|this|it)\b/i.test(text);
    const focusId = aboutPrevious ? previous.id : books[0].id;
    session.pair = { members: [previous, { id: books[0].id, name: books[0].name }], discussedId: focusId, focusId };
    session.discussedId = focusId;
    session.focusId = focusId;
    if (!aboutPrevious) session.sourceName = books[0].name;
  } else if (books.length === 1) {
    const prevId = session.discussedId;
    const prevName = session.sourceName;
    if (prevId && prevName && prevId !== books[0].id && booksIn(prevName).length) {
      session.pair = {
        members: [{ id: prevId, name: prevName }, { id: books[0].id, name: books[0].name }],
        discussedId: books[0].id,
        focusId: books[0].id
      };
    }
    session.discussedId = books[0].id;
    session.sourceName = books[0].name;
  } else if (things.length >= 2) {
    const members = things.slice(-2).map((entity) => ({ id: canonicalId(entity), name: entity.name }));
    session.pair = { members, discussedId: members.at(-1).id };
    session.discussedId = members.at(-1).id;
  } else if (things.length === 1) {
    session.discussedId = canonicalId(things[0]);
  }
  const about = String(text || "").match(/\b(?:about|on)\s+(?:the\s+)?([a-z][^?.!]{2,40})/i);
  if (about && !/^(that|this|it|them|one)\b/i.test(about[1]) && !booksIn(about[1]).length) {
    session.topic = about[1].replace(/[?.!]+$/, "").trim();
  }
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
  state.session.lastAnswer = { text: clean, answered: true, evidence: Array.isArray(evidence) ? evidence.slice(0, 4) : [], at };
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

function compareSubjectId(text, members) {
  const how = String(text || "").match(/\bhow does (?:the\s+)?(.+?) compare\b/i);
  if (!how || /\b(?:that|this|it)\b/i.test(how[1])) return null;
  const named = booksIn(how[1])[0];
  return members.find((member) => member.id === named?.id)?.id || null;
}

function candidates(session) {
  return distinctEntities(session).filter((entity) => ["book", "place", "thing", "person"].includes(entity.kind) && goodName(entity.name));
}

const LIGHT = new Set("do does did is are was were be work works working help helps matter mean means can could should would will might may that this it they them one other the a an about true too".split(" "));

function barePointer(text) {
  if (!/\b(that|this|it)\b/i.test(text)) return false;
  const words = contentTokens(text).filter((word) => !LIGHT.has(word) && !JUNK.has(word));
  return words.length === 0;
}

const PRONOUN = new Set("it that this they them those these".split(" "));
const NOT_REFERENT = new Set("fit fits fitting work works working open opens hold holds help helps matter mean means belong belongs last lasts long much many soon later often true safe right wrong possible heavy light ready hang hangs squeeze squeezes stay stays ride rides hide hides rest rests sit sits slide slides go goes keep keeps leave leaves put puts move moves carry carries take takes bring brings need needs want wants use uses make makes see sees look looks find finds get gets give gives come comes start starts stop stops run runs walk walks wait waits try tries let lets seem seems sound sounds big small full empty wet dry hot cold drink drinks drinking eat eats eating taste tastes swallow swallows consume consumes".split(" "));

function hasAntecedent(session) {
  return Boolean(session?.entities?.length || session?.subject?.label || session?.focusId || session?.pair?.members?.length);
}

export function unresolvedPronoun(text, session) {
  if (/^(?:why(?:\s+(?:though|not|is that))?|how come|what makes that so)\b/i.test(text)) return false;
  if (hasAntecedent(session)) return false;
  const raw = String(text || "");
  const phrases = raw.matchAll(/\b(?:this|that|these|those)\s+([a-z][a-z'-]+)/gi);
  for (const phrase of phrases) {
    const word = phrase[1].toLowerCase();
    if (!NOT_REFERENT.has(word) && !LIGHT.has(word) && !/^(?:has|have|is|are|was|were|ticks|means)$/.test(word)) return false;
  }
  const withoutDeterminer = raw
    .replace(/\b(?:that|which|who)\s+(?:has|have|is|are|was|were|ticks|means)\b/gi, " ");
  if (!/\b(it|they|them|this|that|these|those)\b/i.test(withoutDeterminer)) return false;
  const withoutContainer = withoutDeterminer.replace(/\b(?:in|into|on|onto|inside|under|from)\s+(?:my|the|a|an|our|your)\s+[a-z][a-z'-]+(?:\s+[a-z][a-z'-]+)?/gi, " ");
  const nouns = contentTokens(withoutContainer).filter((word) => !PRONOUN.has(word) && !LIGHT.has(word) && !NOT_REFERENT.has(word) && !JUNK.has(word));
  return nouns.length === 0;
}

export function resolveReference(text, session) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const focus = focusEntity(session);
  const subject = session?.subject || null;
  const other = /\bthe other one\b/i.test(raw);
  const discussed = /\bwhat we discussed\b/i.test(raw);
  const why = /^(?:why(?:\s+(?:though|not|is that))?|how come|what makes that so)\s*[?.!]*$/i.test(raw);
  const anaphor = /\b(that|this|it|they|them)\b/i.test(raw);

  if (discussed) {
    if (subject?.label) {
      return { text: rewrite(raw, subject.label), referent: subject.label, clarify: null };
    }
    return { text: raw, referent: null, clarify: "Which subject do you mean? The current conversation does not have one stored." };
  }
  if (why) {
    const answer = session?.lastAnswer;
    if (!answer || answer.answered === false || !String(answer.text || "").trim()) {
      return { text: raw, referent: null, why: true, empty: true, clarify: null };
    }
    return { text: raw, referent: answer.text, why: true, clarify: null };
  }
  if (other) {
    const pair = session?.pair?.members || [];
    const discussed = session?.discussedId || session?.pair?.discussedId || session?.focusId;
    const alt = pair.find((member) => member.id !== discussed) || null;
    if (alt) {
      session.focusId = alt.id;
      session.discussedId = alt.id;
      if (session.pair) session.pair.discussedId = alt.id;
      return { text: otherQuestion(raw, alt.name, session), referent: alt.name, clarify: null };
    }
    const namedNow = new Set(extractEntities(raw).map((entity) => canonicalId(entity)));
    const pool = candidates(session).filter((entity) => !namedNow.has(entity.id));
    const fallback = pool.filter((entity) => entity.id !== discussed).at(-1) || pool.at(-1);
    if (!fallback) return { text: raw, referent: null, clarify: "I only have one thing in this conversation, so there isn't another one yet." };
    session.focusId = fallback.id;
    session.discussedId = fallback.id;
    return { text: otherQuestion(raw, fallback.name, session), referent: fallback.name, clarify: null };
  }
  const namedBook = booksIn(raw)[0] || null;
  if (barePointer(raw) && !candidates(session).length && !namedBook) {
    return { text: raw, referent: null, clarify: "What does that refer to?" };
  }
  if (unresolvedPronoun(raw, session)) {
    return { text: raw, referent: null, clarify: "What does that refer to?" };
  }
  if ((anaphor || /^(?:that|this|it)\s*[?.!]*$/i.test(raw)) && !focus && !subject && !why && !other) {
    return { text: raw, referent: null, clarify: null };
  }
  if (anaphor || /^(?:that|this|it)\s*[?.!]*$/i.test(raw)) {
    if (namedBook && /\b(compare|differ|difference|versus|vs\.?)\b/i.test(raw)) {
      return { text: raw, referent: namedBook.name, clarify: null };
    }
    const prevTurn = session?.turnCount || 0;
    const fromPrev = candidates(session).filter((entity) => entity.turn === prevTurn);
    const unique = distinctById(fromPrev.map((entity) => ({ ...entity, id: canonicalId(entity) })));
    if (unique.length >= 2 && !unique.some((entity) => raw.toLowerCase().includes(String(entity.name).toLowerCase())) && !namedBook) {
      const names = unique.map((entity) => entity.name);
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

function otherQuestion(raw, name, session) {
  const source = booksIn(name)[0];
  const topic = session?.topic
    || (session?.subject?.label && !booksIn(session.subject.label).length ? session.subject.label : "");
  // Only a real book is asked "what does X say". A lantern or a hat is just the other thing.
  if (source && topic && !source.name.toLowerCase().includes(String(topic).toLowerCase())) {
    return `What does ${source.name} say about ${topic}?`;
  }
  return rewrite(raw, name);
}

function rewrite(raw, name) {
  const label = name;
  if (/\b(i don't think|i do not think|are you sure|are you certain|does(?:n't| not) sound right)\b/i.test(raw)) return raw;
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
  if (!/\b(compare|comparison|differ|difference|versus|vs\.?)\b/i.test(raw) && !/^(?:compare|comparison)$/i.test(raw)) return null;
  const named = booksIn(raw);
  const topic = session?.topic
    || (session?.subject?.label && !booksIn(session.subject.label).length ? session.subject.label : "");
  const pair = (session?.pair?.members || []).filter((member) => booksIn(member?.name || member?.id || "").length);
  if (named.length < 2 && pair.length >= 2 && (named.length === 0 || /\b(them|those|the two|both)\b/i.test(raw) || /^(?:compare|comparison)$/i.test(raw))) {
    return `How does ${pair[0].name} compare with ${pair[1].name}${topic ? ` on ${topic}` : ""}?`;
  }
  const previous = session?.sourceName || "";
  if (named.length === 1 && /\b(that|this|it)\b/i.test(raw)) {
    const book = named[0].name;
    const partner = previous && !book.toLowerCase().includes(previous.toLowerCase()) && !previous.toLowerCase().includes(named[0].id) ? previous : "";
    if (partner && topic) return `How does ${book} compare with ${partner} on ${topic}?`;
    if (topic) return `How does ${book} compare on ${topic}?`;
    if (partner) return `How does ${book} compare with ${partner}?`;
  }
  if (!named.length && /\bhow does that compare with\b/i.test(raw)) {
    const partner = booksIn(raw.split(/compare with/i)[1] || "")[0];
    if (partner && previous) return `How does ${previous} compare with ${partner.name}${topic ? ` on ${topic}` : ""}?`;
  }
  return null;
}

export function describedSubject(text) {
  const say = String(text || "").match(/\bwhat does (?:the\s+)?(.+?) say about ([^?.]+)/i);
  if (!say) return null;
  return { source: say[1].trim(), label: say[2].trim() };
}
