// A user fact is a subject, a slot, and a value, with the determiner and number
// the user actually used. A correction replaces the value. It never splices.

const LOCATION = "by|under|near|beside|at|in|on|inside|behind";
const PLACE_VERB = "set|put|left|placed|camped|parked|stored|kept|moved";
const ANAPHOR = /^(it|that|this|they|them|it's|its|it is)$/i;
const MONTHS = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i;
const DET = "(the|a|an)";

function clean(value) {
  return String(value || "").replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim();
}

function possessive(value) {
  return /['’]s\b/i.test(value);
}

function pluralSubject(subject, verb) {
  if (/^(are|were)$/i.test(verb)) return true;
  const head = String(subject || "").split(/\s+/).pop() || "";
  if (possessive(head)) return false;
  if (MONTHS.test(head)) return false;
  return /[^s]s$/i.test(head) && !/ss$/i.test(head);
}

function agree(verb, plural) {
  if (/^was$/i.test(verb)) return plural ? "were" : "was";
  if (/^were$/i.test(verb)) return plural ? "were" : "was";
  if (/^are$/i.test(verb)) return plural ? "are" : "is";
  if (/^(is|are)$/i.test(verb) || !verb) return plural ? "are" : "is";
  return verb;
}

function withDet(det, value) {
  const text = clean(value);
  if (!text) return "";
  if (ANAPHOR.test(text) || MONTHS.test(text)) return text;
  if (/^(the|a|an)\b/i.test(text)) return text;
  // A determiner the user said stays, even on a possessive ("the dog's name").
  if (det) return `${det} ${text}`;
  if (possessive(text)) return text;
  return text;
}

function cap(text) {
  const line = clean(text);
  if (!line) return "";
  return line.charAt(0).toUpperCase() + line.slice(1);
}

export function parseFact(text) {
  const raw = clean(text);
  if (!raw) return null;
  let match = raw.match(/^(?:it(?:'s| is)|they(?:'re| are)|that's|that is)\s+(?:(in|on|under|by|near|beside|at|inside|behind)\s+(?:(the|a|an)\s+)?(.+)|(.+))$/i);
  if (match) {
    if (match[1]) {
      return { subject: "", anaphor: true, slot: "location", relation: match[1].toLowerCase(), valueDet: (match[2] || "").toLowerCase(), value: clean(match[3]), verb: "is", number: "singular" };
    }
    return { subject: "", anaphor: true, slot: "value", relation: "is", valueDet: "", value: clean(match[4]), verb: "is", number: "singular" };
  }
  match = raw.match(new RegExp(`^(?:i|we)\\s+(${PLACE_VERB})\\s+(?:${DET}\\s+)?(.+?)\\s+(${LOCATION})\\s+(?:${DET}\\s+)?(.+)$`, "i"));
  if (match) {
    return {
      subject: clean(match[3]),
      subjectDet: (match[2] || "").toLowerCase(),
      slot: "location",
      relation: match[4].toLowerCase(),
      valueDet: (match[5] || "").toLowerCase(),
      value: clean(match[6]),
      verb: match[1].toLowerCase(),
      number: "singular"
    };
  }
  match = raw.match(new RegExp(`^(?:${DET}\\s+)?(.+?)\\s+(is|are|was|were)\\s+(${LOCATION})\\s+(?:${DET}\\s+)?(.+)$`, "i"));
  if (match) {
    const verb = match[3].toLowerCase();
    return {
      subject: clean(match[2]),
      subjectDet: (match[1] || "").toLowerCase(),
      slot: "location",
      relation: match[4].toLowerCase(),
      valueDet: (match[5] || "").toLowerCase(),
      value: clean(match[6]),
      verb,
      number: pluralSubject(match[2], verb) ? "plural" : "singular"
    };
  }
  match = raw.match(new RegExp(`^(?:${DET}\\s+)?(.+?)\\s+(is|are|was|were)\\s+(.+)$`, "i"));
  if (match && !/\b(how|what|why|where|when|who)\b/i.test(raw)) {
    const verb = match[3].toLowerCase();
    return {
      subject: clean(match[2]),
      subjectDet: (match[1] || "").toLowerCase(),
      slot: "value",
      relation: verb,
      valueDet: "",
      value: clean(match[4]),
      verb,
      number: pluralSubject(match[2], verb) ? "plural" : "singular"
    };
  }
  match = raw.match(new RegExp(`^(${LOCATION})\\s+(?:${DET}\\s+)?(.+)$`, "i"));
  if (match) {
    return { subject: "", slot: "location", relation: match[1].toLowerCase(), valueDet: (match[2] || "").toLowerCase(), value: clean(match[3]), verb: "", number: "singular" };
  }
  return null;
}

export function renderFact(fact) {
  if (!fact) return "";
  const plural = fact.number === "plural";
  const subject = withDet(fact.subjectDet, fact.subject);
  const value = fact.slot === "location" ? withDet(fact.valueDet, fact.value) : clean(fact.value);
  if (!subject && !value) return "";
  if (fact.slot === "location" && fact.verb && !/^(is|are|was|were)$/i.test(fact.verb)) {
    return cap(`I ${fact.verb} ${subject} ${fact.relation} ${value}`);
  }
  const verb = agree(fact.verb || "is", plural);
  if (fact.slot === "location") return cap(`${subject} ${verb} ${fact.relation} ${value}`);
  return cap(`${subject} ${verb} ${value}`);
}

function words(text) {
  return clean(text).toLowerCase().split(/[^a-z0-9']+/).filter((word) => word.length > 2 && !ANAPHOR.test(word));
}

function shareCount(left, right) {
  const bag = new Set(words(right));
  return words(left).filter((word) => bag.has(word)).length;
}

function factOf(record) {
  return record?.fact || parseFact(record?.text || "") || null;
}

function isBareValue(meant) {
  return /^(?:the\s+|a\s+|an\s+)?[a-z0-9']+(?:\s+[a-z0-9']+){0,5}$/i.test(meant) && !/\b(is|are|was|were)\b/i.test(meant);
}

function pickRecord(records, meant, parsed) {
  const pool = records.filter((item) => item && !item.deleted && ["user", "unresolved", "imported"].includes(item.category));
  if (parsed?.anaphor) return pool.at(-1) || null;
  if (parsed?.subject && !ANAPHOR.test(parsed.subject)) {
    const ranked = pool
      .map((record) => ({ record, score: shareCount(parsed.subject, factOf(record)?.subject || record.text) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score);
    if (ranked[0]) return ranked[0].record;
  }
  if (parsed?.slot) {
    const sameSlot = pool.filter((record) => factOf(record)?.slot === parsed.slot);
    if (sameSlot.length) return sameSlot.at(-1);
  }
  if (isBareValue(meant) || (parsed && !parsed.subject)) {
    const ranked = pool
      .map((record) => ({ record, score: shareCount(meant, `${factOf(record)?.subject || ""} ${record.text}`) }))
      .sort((a, b) => b.score - a.score);
    return (ranked[0]?.score > 0 ? ranked[0].record : null) || pool.at(-1) || null;
  }
  const ranked = pool
    .map((record) => ({ record, score: shareCount(meant, record.text) }))
    .filter((row) => row.score >= 2)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.record || null;
}

function replacementValue(current, parsed, meant) {
  const incoming = clean(parsed?.value || meant);
  const shared = shareCount(incoming, current.subject || "");
  if (shared > 0 && /\d/.test(incoming)) {
    const number = incoming.match(/\d+/)?.[0];
    if (number) return { value: number, valueDet: "" };
  }
  return { value: incoming, valueDet: parsed?.valueDet ?? current.valueDet ?? "" };
}

/** Replace a stored fact's value, or keep the corrected sentence whole. Never splices. */
export function reviseFact(records, meant) {
  const next = clean(meant);
  if (!next) return null;
  const parsed = parseFact(next);
  const record = pickRecord(records, next, parsed);
  if (!record) return null;
  const current = factOf(record);
  const bareValue = isBareValue(next);
  // A full restatement keeps the user's own words and determiners. It is not spliced onto the old preposition.
  if (current && parsed && !parsed.anaphor && parsed.subject && parsed.slot !== current.slot && shareCount(parsed.subject, current.subject) > 0) {
    const fact = { ...parsed, subjectDet: parsed.subjectDet || current.subjectDet || "" };
    const text = renderFact(fact);
    if (text) return { record, text, fact };
  }
  if (current && (parsed?.anaphor || (parsed && (parsed.slot === current.slot || !parsed.subject || shareCount(parsed.subject, current.subject) > 0)) || bareValue)) {
    const replaced = replacementValue(current, parsed, next);
    const fact = {
      ...current,
      slot: parsed?.slot && parsed.slot !== current.slot && parsed.anaphor ? parsed.slot : current.slot,
      relation: parsed?.relation && parsed.anaphor && parsed.slot === "location" ? parsed.relation : (parsed?.relation && parsed.slot === current.slot ? parsed.relation : current.relation),
      value: replaced.value || current.value,
      valueDet: replaced.valueDet
    };
    if (parsed?.anaphor && parsed.slot === "location") {
      fact.slot = "location";
      fact.relation = parsed.relation;
    }
    const text = renderFact(fact);
    if (!text || text.toLowerCase() === clean(record.text).toLowerCase()) return null;
    return { record, text, fact };
  }
  if (shareCount(next, record.text) >= 2) return { record, text: next, fact: parsed || current };
  return null;
}

/** The replacement phrase inside a correction, including a short "No, …". */
export function correctionBody(text) {
  const raw = clean(text);
  let match = raw.match(/^(?:no[, ]+|nope[, ]+)?(?:i meant|actually|correction)\b[:,]?\s+(.+)$/i);
  if (match) return clean(match[1]);
  match = raw.match(/^(?:no|nope)\b(?:\s+wait)?[:,]\s+(.+)$/i);
  if (!match) return null;
  const body = clean(match[1]);
  if (!body || body.split(/\s+/).length > 6) return null;
  if (/\b(what|how|why|should|every|all|none|never)\b/i.test(body)) return null;
  return body;
}
