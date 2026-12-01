// Court-filing identifiers in a search question or a document.
// Case numbers, docket/ECF numbers, party names, court names and filing dates must stay whole:
// they are not zip codes, sentence endings, or loose word pieces. Pure data; no network.

// PACER-style: 2:23-cv-01234, 5:18-cv-01234-JGB-KK, 1:20-cv-03037/DE
const CASE_TYPE = "cv|cr|misc|mc|md|civ|ca|mj|sw|po|bk|ap|op|hc|dp|tp|gp|mfw|cs|pm|tc|xt|l|r|p";
export const CASE_NUMBER_RE = new RegExp(
  `\\b\\d{1,2}:\\d{2}-(?:${CASE_TYPE})-\\d{3,6}(?:[/-][A-Za-z0-9]+)*\\b`,
  "gi"
);

// "No. 22-1234", "case 22-1234", "docket 21-23456" (not a bare year-year like 2020-2023)
const APPELLATE_RE = /\b(?:(?:case|docket|civ(?:il)?|crim(?:inal)?|appeal)\s+(?:no\.?|number|#)?\s*)?\d{2}-\d{3,5}(?:-[a-z]{1,3})?\b/gi;

// ECF No. 45, ECF No. 45-1, Dkt. 12, Docket No. 12, Doc. 7, Document 7
export const DOCKET_RE = /\b(?:ECF|Dkt\.?|Docket|Doc(?:ument)?)\s*(?:No\.?|Number|#)?\s*\d{1,5}(?:-\d{1,3})?\b(?!:\d{2}-)/gi;

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
export const FILED_DATE_RE = new RegExp(
  `\\b(?:filed(?:\\s+on)?\\s+)?(?:${MONTH}\\.?\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\d{4}-\\d{2}-\\d{2})\\b`,
  "gi"
);

// S.D.N.Y., C.D. Cal., D. Mass., D.D.C., 2d Cir., U.S. District Court for the Southern District of New York
const COURT_ABBR_RE = /\b(?:U\.?\s*S\.?\s+)?(?:(?:S|E|W|N|C|M)\.?\s*D\.?\s*(?:of\s+)?|D\.?\s*)(?:N\.?\s*Y\.?|Cal(?:ifornia)?\.?|Tex(?:as)?\.?|Fla(?:\.|orida)?|Pa\.?|Ill(?:inois)?\.?|Ohio|Mich(?:igan)?\.?|N\.?\s*J\.?|Mass(?:achusetts)?\.?|Va\.?|N\.?\s*C\.?|Ga\.?|Wash(?:ington)?\.?|Colo(?:rado)?\.?|Ariz(?:ona)?\.?|Md\.?|Minn(?:esota)?\.?|Wis(?:consin)?\.?|Mo\.?|Ind(?:iana)?\.?|Tenn(?:essee)?\.?|La\.?|Ala(?:bama)?\.?|S\.?\s*C\.?|Ky\.?|Okla(?:homa)?\.?|Or\.?|Conn?\.?|Iowa|Kan(?:sas)?\.?|Ark(?:ansas)?\.?|Miss(?:issippi)?\.?|Utah|Nev(?:ada)?\.?|N\.?\s*M\.?|Neb(?:raska)?\.?|W\.?\s*Va\.?|Idaho|N\.?\s*H\.?|Maine|R\.?\s*I\.?|Mont(?:ana)?\.?|Del(?:aware)?\.?|S\.?\s*D\.?|N\.?\s*D\.?|Alaska|Haw(?:aii)?\.?|D\.?\s*C\.?|P\.?\s*R\.?|V\.?\s*I\.?)(?=\s|$|[,;:)"'])/gi;
const COURT_NAMED_RE = /\b(?:U\.?S\.?\s+)?(?:District Court for the\s+)?(?:Southern|Eastern|Western|Northern|Central|Middle|District)\s+District of [A-Z][A-Za-z. ]+[A-Za-z.]\b/gi;
const COURT_CIRCUIT_RE = /\b(?:\d{1,2}(?:st|nd|rd|th)|D\.?C\.?|Fed(?:eral)?)\s+(?:Cir(?:cuit)?\.?)\b/gi;
const COURT_FULL_RE = /\bU\.?S\.?\s+District Court(?:\s+for the\s+(?:Southern|Eastern|Western|Northern|Central|Middle)\s+District of [A-Z][A-Za-z. ]+[A-Za-z.])?\b/gi;

export const PARTIES_RE = /\b([A-Z][A-Za-z0-9'&. -]{1,80}?)\s+v(?:ersus|\.|s\.?)\s+([A-Z][A-Za-z0-9'&. -]{1,80}?)(?=\s*(?:,|;|\(|$|No\.?|case|docket|ECF|filed|in\s))/g;

// Abbreviations whose period is not a sentence end.
const ABBREV_RE = /\b(?:v|vs|no|nos|doc|dkt|docket|ecf|inc|ltd|corp|co|jr|sr|esq|al|id|ibid|cir|civ|crim|supp|fed|app|dept|dist|div|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|u\.s|s\.d|e\.d|w\.d|n\.d|c\.d|m\.d)\./gi;
const INITIALISM_RE = /\b(?:[A-Z]\.){2,}/g;

const MARK = "\uF8FF";

function reset(re) {
  re.lastIndex = 0;
  return re;
}

function allMatches(text, re) {
  reset(re);
  const out = [];
  let m;
  const copy = new RegExp(re.source, re.flags);
  while ((m = copy.exec(text))) {
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
    if (m[0].length === 0) copy.lastIndex += 1;
  }
  return out;
}

function firstMatch(text, re) {
  const all = allMatches(text, re);
  return all.length ? all[0].text.trim() : null;
}

function isAppellateBare(text) {
  return /^\d{2}-\d{3,5}(?:-[a-z]{1,3})?$/i.test(String(text || "").trim());
}

function hasLegalCue(text) {
  return /\b(?:case|docket|civ(?:il)?|crim(?:inal)?|appeal|court|filing|complaint|motion|plaintiff|defendant|v(?:ersus|\.|s\.?)\s+[A-Z]|ECF|No\.?)\b/i.test(text)
    || CASE_NUMBER_RE.test(text);
}

export function caseNumbersIn(text) {
  const raw = String(text || "");
  const found = allMatches(raw, CASE_NUMBER_RE).map((m) => m.text);
  if (hasLegalCue(raw)) {
    for (const m of allMatches(raw, APPELLATE_RE)) {
      const num = m.text.replace(/^(?:case|docket|civ(?:il)?|crim(?:inal)?|appeal)\s+(?:no\.?|number|#)?\s*/i, "").trim();
      if (isAppellateBare(num) || /\b(?:case|docket|no\.?)\b/i.test(m.text)) found.push(num);
    }
  }
  return [...new Set(found)];
}

export function hasFilingIdentifier(text) {
  const raw = String(text || "");
  return allMatches(raw, CASE_NUMBER_RE).length > 0
    || allMatches(raw, DOCKET_RE).length > 0
    || (hasLegalCue(raw) && allMatches(raw, APPELLATE_RE).length > 0);
}

function partiesOf(text) {
  const raw = String(text || "");
  const copy = new RegExp(PARTIES_RE.source, PARTIES_RE.flags);
  const m = copy.exec(raw);
  if (!m) return null;
  const left = m[1].replace(/\s+/g, " ").trim();
  const right = m[2].replace(/[,;]+$/, "").replace(/\s+/g, " ").trim();
  if (left.length < 2 || right.length < 2) return null;
  if (/^(?:the|a|an|in|on|for|see|this)$/i.test(left)) return null;
  return `${left} v. ${right}`;
}

function courtOf(text) {
  return firstMatch(text, COURT_FULL_RE)
    || firstMatch(text, COURT_NAMED_RE)
    || firstMatch(text, COURT_ABBR_RE)
    || firstMatch(text, COURT_CIRCUIT_RE);
}

/**
 * Fields named in a question or a result: party names, court, case number,
 * docket/document number, and filing date. Missing fields are omitted.
 */
export function parseFilingQuery(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const cases = caseNumbersIn(raw);
  const docket = firstMatch(raw, DOCKET_RE);
  const filed = firstMatch(raw, FILED_DATE_RE);
  const court = courtOf(raw);
  const parties = partiesOf(raw);
  const out = {};
  if (cases.length) out.caseNumber = cases[0];
  if (docket) out.docket = docket.replace(/\s+/g, " ").trim();
  if (parties) out.parties = parties;
  if (court) out.court = court.replace(/\s+/g, " ").trim();
  if (filed) out.filed = filed.replace(/^filed(?:\s+on)?\s+/i, "").trim();
  return out;
}

export function normalizeCaseNumber(value) {
  const s = String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  const m = s.match(/^(\d{1,2}):(\d{2})-([a-z]{1,4})-(\d{3,6})(?:[/-]([a-z0-9]+(?:-[a-z0-9]+)*))?$/);
  if (!m) return s;
  return `${m[1]}:${m[2]}-${m[3]}-${String(parseInt(m[4], 10))}${m[5] ? `-${m[5].replace(/\//g, "-")}` : ""}`;
}

export function normalizeDocket(value) {
  const s = String(value || "").replace(/\s+/g, " ").trim();
  const m = s.match(/\b(?:ECF|Dkt\.?|Docket|Doc(?:ument)?)\s*(?:No\.?|Number|#)?\s*(\d{1,5}(?:-\d{1,3})?)\b/i);
  return m ? `ecf ${m[1]}` : s.toLowerCase();
}

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
};

export function normalizeDate(value) {
  const s = String(value || "").replace(/^filed(?:\s+on)?\s+/i, "").trim();
  let m = s.match(new RegExp("^(?:" + MONTH + ")\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$", "i"));
  if (m) {
    const word = s.toLowerCase().match(/^[a-z]+/)[0];
    const mo = MONTHS[word];
    if (mo) return `${m[2]}-${String(mo).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return s.toLowerCase();
}

function foldCourtKey(value) {
  let s = String(value || "").toLowerCase();
  s = s.replace(/united states(?:\s+district court(?:\s+for the)?)?|u\.?\s*s\.?\s+district court(?:\s+for the)?/g, " ");
  s = s.replace(/district court for the/g, " ");
  const named = s.match(/\b(southern|eastern|western|northern|central|middle)\s+district of\s+([a-z. ]+)/);
  if (named) {
    const dir = { southern: "s", eastern: "e", western: "w", northern: "n", central: "c", middle: "m" }[named[1]];
    let place = named[2];
    place = place.replace(/new york/g, "ny").replace(/california/g, "cal").replace(/columbia/g, "dc");
    return `${dir}d${place.replace(/[^a-z0-9]+/g, "")}`;
  }
  const dc = /\b(?:d\.?\s*d\.?\s*c\.?|district of columbia)\b/.test(s);
  if (dc) return "ddc";
  return s.replace(/[^a-z0-9]+/g, "");
}

function courtsEqual(wanted, haystack) {
  const want = foldCourtKey(wanted);
  const hay = foldCourtKey(haystack);
  if (!want) return false;
  if (hay.includes(want) || want.includes(hay) && hay.length >= 3) return true;
  // Abbreviation inside a longer haystack: "sdny" in folded "intheusdistrictcourtsdny"
  if (/^[sewncm]d[a-z]{2,}$/.test(want) && hay.includes(want)) return true;
  // hay is "sdny", want is "southern district..." already folded to "sdny"
  return hay.includes(want);
}

function partyWords(side) {
  return String(side || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !/^(the|a|an|of|and|et|al|inc|ltd|llc|co|corp)$/.test(w));
}

function partiesMatch(wanted, haystack) {
  const m = String(wanted || "").match(/^(.*?)\s+v(?:ersus|\.|s\.?)?\s+(.*)$/i);
  if (!m) return partyWords(wanted).every((w) => haystack.toLowerCase().includes(w));
  const left = partyWords(m[1]);
  const right = partyWords(m[2]);
  const hay = haystack.toLowerCase();
  const has = (words) => words.length && words.every((w) => hay.includes(w));
  return has(left) && has(right);
}

function fieldPresent(kind, wanted, haystack) {
  if (kind === "caseNumber") {
    const need = normalizeCaseNumber(wanted);
    for (const found of caseNumbersIn(haystack)) {
      if (normalizeCaseNumber(found) === need) return true;
    }
    // Normalized form written into the haystack, or typography variants
    const folded = String(haystack || "").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-");
    if (folded.includes(String(wanted).toLowerCase())) return true;
    if (need && folded.replace(/\s+/g, "").includes(need)) return true;
    return false;
  }
  if (kind === "docket") {
    const need = normalizeDocket(wanted);
    for (const found of allMatches(haystack, DOCKET_RE)) {
      if (normalizeDocket(found.text) === need) return true;
    }
    return false;
  }
  if (kind === "filed") {
    const need = normalizeDate(wanted);
    for (const found of allMatches(haystack, FILED_DATE_RE)) {
      if (normalizeDate(found.text) === need) return true;
    }
    return String(haystack || "").toLowerCase().includes(String(wanted).toLowerCase());
  }
  if (kind === "court") return courtsEqual(wanted, haystack);
  if (kind === "parties") return partiesMatch(wanted, haystack);
  return false;
}

const FIELD_ORDER = ["caseNumber", "parties", "court", "docket", "filed"];
const FIELD_LABEL = {
  caseNumber: "case number",
  parties: "parties",
  court: "court",
  docket: "docket number",
  filed: "filing date"
};

/** Compare requested filing fields to a result (title, snippet, URL, body). */
export function matchFiling(wanted, haystack) {
  const req = wanted && typeof wanted === "object" && !wanted.raw ? wanted : parseFilingQuery(wanted);
  const keys = FIELD_ORDER.filter((k) => req[k]);
  const matched = [];
  const missing = [];
  for (const key of keys) {
    if (fieldPresent(key, req[key], haystack)) matched.push(key);
    else missing.push(key);
  }
  return {
    exact: keys.length > 0 && missing.length === 0,
    partial: matched.length > 0 && missing.length > 0,
    none: keys.length === 0 ? false : matched.length === 0,
    matched,
    missing,
    requested: keys
  };
}

function listFields(keys, req) {
  return keys.map((k) => {
    if (k === "caseNumber") return `case ${req.caseNumber}`;
    if (k === "docket") return req.docket;
    if (k === "parties") return req.parties;
    if (k === "court") return req.court;
    if (k === "filed") return `filed ${req.filed}`;
    return FIELD_LABEL[k];
  }).join(", ");
}

/** A short, plain label for a result, or a not-found line when nothing matched. */
export function describeFilingMatch(match, wanted) {
  const req = wanted && typeof wanted === "object" ? wanted : parseFilingQuery(wanted);
  if (!match || !match.requested?.length) return null;
  if (match.exact) return `Exact match: ${listFields(match.requested, req)}.`;
  if (match.partial) {
    const hit = match.matched.map((k) => FIELD_LABEL[k]).join(" and ");
    const miss = match.missing.map((k) => FIELD_LABEL[k]).join(" and ");
    return `Partial match: ${hit} match${match.matched.length === 1 ? "es" : ""}; the ${miss} ${match.missing.length === 1 ? "was" : "were"} not in this result.`;
  }
  return `Not the requested filing: this result does not contain ${listFields(match.requested, req)}.`;
}

export function filingNotFoundMessage(wanted, { where = "search" } = {}) {
  const req = typeof wanted === "string" ? parseFilingQuery(wanted) : (wanted || {});
  const keys = FIELD_ORDER.filter((k) => req[k]);
  if (!keys.length && typeof wanted === "string" && !hasFilingIdentifier(wanted)) return null;
  const listed = keys.length ? listFields(keys, req) : String(wanted || "").trim();
  if (where === "book") return `${listed} is not in this book.`;
  if (where === "library") return `That filing is not in the documents on this phone. I looked for ${listed}.`;
  return `I searched for ${listed} and did not find that filing.`;
}

/**
 * Spans that must stay intact through PII stripping, sentence splitting and tokenization.
 */
export function filingSpans(text) {
  const raw = String(text || "");
  const spans = [];
  const add = (re, kind) => {
    for (const m of allMatches(raw, re)) spans.push({ ...m, kind });
  };
  add(CASE_NUMBER_RE, "caseNumber");
  if (hasLegalCue(raw)) {
    for (const m of allMatches(raw, APPELLATE_RE)) {
      const num = m.text.replace(/^(?:case|docket|civ(?:il)?|crim(?:inal)?|appeal)\s+(?:no\.?|number|#)?\s*/i, "").trim();
      if (isAppellateBare(num) || /\b(?:no\.?|case|docket)\b/i.test(m.text)) {
        const start = m.start + m.text.length - num.length;
        spans.push({ start, end: m.end, text: num, kind: "caseNumber" });
      }
    }
  }
  add(DOCKET_RE, "docket");
  add(FILED_DATE_RE, "filed");
  add(COURT_FULL_RE, "court");
  add(COURT_NAMED_RE, "court");
  add(COURT_ABBR_RE, "court");
  add(COURT_CIRCUIT_RE, "court");
  add(ABBREV_RE, "abbrev");
  add(INITIALISM_RE, "abbrev");
  // parties: hold "v." / "vs." only (the names are ordinary words)
  spans.sort((a, b) => {
    const rank = (s) => (s.kind === "caseNumber" ? 0 : s.kind === "docket" ? 1 : s.kind === "filed" ? 2 : s.kind === "court" ? 3 : 4);
    return rank(a) - rank(b) || a.start - b.start || b.end - a.end;
  });
  const kept = [];
  for (const span of spans) {
    if (kept.some((k) => span.start < k.end && span.end > k.start)) continue;
    kept.push(span);
  }
  kept.sort((a, b) => a.start - b.start);
  return kept;
}

export function holdFilingSpans(text) {
  const raw = String(text || "");
  const spans = filingSpans(raw);
  const held = [];
  let out = "";
  let at = 0;
  for (const span of spans) {
    if (span.start < at) continue;
    out += raw.slice(at, span.start);
    const token = `${MARK}${held.length}${MARK}`;
    held.push(span.text);
    out += token;
    at = span.end;
  }
  out += raw.slice(at);
  return { text: out, held };
}

export function restoreHeld(text, held) {
  let out = String(text || "");
  for (let i = 0; i < (held || []).length; i += 1) {
    out = out.replaceAll(`${MARK}${i}${MARK}`, held[i]);
  }
  return out;
}

/** Atomic filing tokens (lowercase) plus the leftover text with those spans removed. */
export function extractFilingAtoms(text) {
  const raw = String(text || "");
  const spans = filingSpans(raw).filter((s) => s.kind !== "abbrev");
  const atoms = [];
  let rest = "";
  let at = 0;
  for (const span of spans) {
    if (span.start < at) continue;
    rest += raw.slice(at, span.start);
    const token = span.text.toLowerCase().replace(/\s+/g, " ").trim();
    if (token) atoms.push(token);
    rest += " ";
    at = span.end;
  }
  rest += raw.slice(at);
  return { atoms: [...new Set(atoms)], rest };
}

export function filingTextHas(text, atom) {
  const needle = String(atom || "").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-").trim();
  if (!needle) return false;
  const hay = String(text || "").toLowerCase().replace(/[\u2010-\u2015\u2212]/g, "-");
  if (hay.includes(needle)) return true;
  if (allMatches(needle, CASE_NUMBER_RE).length || /^\d{1,2}:\d{2}-[a-z]+-\d+/i.test(needle)) {
    return caseNumbersIn(text).some((c) => normalizeCaseNumber(c) === normalizeCaseNumber(needle));
  }
  if (allMatches(needle, DOCKET_RE).length) {
    return allMatches(text, DOCKET_RE).some((m) => normalizeDocket(m.text) === normalizeDocket(needle));
  }
  return false;
}

export function isFilingAtom(token) {
  const t = String(token || "").trim();
  if (!t) return false;
  return allMatches(t, CASE_NUMBER_RE).length > 0
    || allMatches(t, DOCKET_RE).length > 0
    || /^\d{1,2}:\d{2}-[a-z]+-\d+/i.test(t)
    || /^\d{2}-\d{3,5}(?:-[a-z]{1,3})?$/i.test(t);
}

/** Do not cut through a case number, docket, date or court abbreviation. */
export function capQuery(text, { base = 100, filing = 180 } = {}) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const cap = hasFilingIdentifier(raw) || parseFilingQuery(raw).parties || parseFilingQuery(raw).court || parseFilingQuery(raw).filed
    ? Math.max(base, filing)
    : base;
  if (raw.length <= cap) return raw;
  let cut = raw.slice(0, cap);
  // If we landed inside a protected span, either include the whole span or drop it.
  const spans = filingSpans(raw);
  for (const span of spans) {
    if (span.start < cap && span.end > cap) {
      if (span.end <= filing || span.end - span.start < 40) cut = raw.slice(0, span.end);
      else cut = raw.slice(0, span.start).replace(/\s+\S*$/, "");
    }
  }
  if (cut.length > cap && !spans.some((s) => s.start < cap && s.end > cap && cut.length === s.end)) {
    cut = cut.replace(/\s+\S*$/, "");
  }
  return cut.trim();
}

/** The words sent to a search page: preserved filing fields, no extra punctuation loss. */
export function filingSearchQuery(textOrFields) {
  const req = typeof textOrFields === "string" ? parseFilingQuery(textOrFields) : (textOrFields || {});
  const parts = [];
  if (req.parties) parts.push(req.parties);
  if (req.caseNumber) parts.push(req.caseNumber);
  if (req.docket) parts.push(req.docket);
  if (req.court) parts.push(req.court);
  if (req.filed) parts.push(req.filed);
  return parts.join(" ").trim();
}

