// A user fact is a subject, a slot, and a value. Corrections replace the value.
// They never splice the new words into the old sentence.

const LOCATION = "by|under|near|beside|at|in|on|inside|behind";
const PLACE_VERB = "set|put|left|placed|camped|parked|stored|kept|moved";
const ANAPHOR = /^(it|that|this|they|them)$/i;

function clean(value) {
  return String(value || "").replace(/[?.!]+$/, "").replace(/\s+/g, " ").trim();
}

function bare(value) {
  return clean(value).replace(/^(?:the|a|an)\s+/i, "");
}

function article(value) {
  const text = clean(value);
  if (!text) return text;
  if (ANAPHOR.test(text)) return text;
  if (/^(the|a|an)\b/i.test(text)) return text;
  if (/^\d/.test(text)) return text;
  if (/^(east|west|north|south)\b/i.test(text)) return text;
  return `the ${text}`;
}

export function parseFact(text) {
  const raw = clean(text);
  if (!raw) return null;
  let match = raw.match(new RegExp(`^(?:i|we)\\s+(${PLACE_VERB})\\s+(.+?)\\s+(${LOCATION})\\s+(?:the\\s+)?(.+)$`, "i"));
  if (match) {
    return { subject: bare(match[2]), slot: "location", relation: match[3].toLowerCase(), value: bare(match[4]), verb: match[1].toLowerCase() };
  }
  match = raw.match(new RegExp(`^(?:the\\s+)?(.+?)\\s+(?:is|are|was|were)\\s+(${LOCATION})\\s+(?:the\\s+)?(.+)$`, "i"));
  if (match) {
    return { subject: bare(match[1]), slot: "location", relation: match[2].toLowerCase(), value: bare(match[3]), verb: "is" };
  }
  match = raw.match(/^(?:the\s+)?(.+?)\s+(?:is|are|was|were)\s+(.+)$/i);
  if (match && !/\b(how|what|why|where|when|who)\b/i.test(raw)) {
    return { subject: bare(match[1]), slot: "value", relation: "is", value: clean(match[2]), verb: "is" };
  }
  match = raw.match(new RegExp(`^(${LOCATION})\\s+(?:the\\s+)?(.+)$`, "i"));
  if (match) return { subject: "", slot: "location", relation: match[1].toLowerCase(), value: bare(match[2]), verb: "" };
  return null;
}

export function renderFact(fact) {
  if (!fact?.subject && !fact?.value) return "";
  const subject = article(fact.subject);
  const value = fact.slot === "location" ? article(fact.value) : clean(fact.value);
  if (fact.slot === "location" && fact.verb && fact.verb !== "is") {
    return `I ${fact.verb} ${subject} ${fact.relation} ${value}`;
  }
  if (fact.slot === "location") return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} is ${fact.relation} ${value}`;
  const line = `${subject} is ${value}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function words(text) {
  return clean(text).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !ANAPHOR.test(word));
}

function shareCount(left, right) {
  const bag = new Set(words(right));
  return words(left).filter((word) => bag.has(word)).length;
}

function factOf(record) {
  return record?.fact || parseFact(record?.text || "") || null;
}

function isBareValue(meant) {
  return /^(?:the\s+)?[a-z0-9]+(?:\s+[a-z0-9]+){0,5}$/i.test(meant) && !/\b(is|are|was|were)\b/i.test(meant);
}

function pickRecord(records, meant, parsed) {
  const pool = records.filter((item) => item && !item.deleted && ["user", "unresolved", "imported"].includes(item.category));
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
  if (isBareValue(meant) || (parsed && !parsed.subject)) return pool.at(-1) || null;
  const ranked = pool
    .map((record) => ({ record, score: shareCount(meant, record.text) }))
    .filter((row) => row.score >= 2)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.record || null;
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
  if (current && parsed && (parsed.slot === current.slot || ANAPHOR.test(parsed.subject) || shareCount(parsed.subject, current.subject) > 0)) {
    const fact = {
      ...current,
      slot: parsed.slot || current.slot,
      relation: parsed.relation || current.relation,
      value: parsed.value || current.value,
      verb: current.verb || parsed.verb
    };
    if (!parsed.subject || ANAPHOR.test(parsed.subject)) fact.subject = current.subject;
    else if (shareCount(parsed.subject, current.subject) > 0) fact.subject = current.subject;
    const text = renderFact(fact);
    if (!text || text.toLowerCase() === clean(record.text).toLowerCase()) return null;
    return { record, text, fact };
  }
  if (current && (bareValue || (parsed && !parsed.subject))) {
    const fact = { ...current, value: bare(parsed?.value || next) };
    const text = renderFact(fact);
    if (!text) return null;
    return { record, text, fact };
  }
  if (shareCount(next, record.text) >= 2 || (parsed && current && shareCount(parsed.subject, current.subject) > 0)) {
    return { record, text: next, fact: parsed };
  }
  return null;
}
