// R17: document identifiers are found by their structure (and a check digit where the scheme has
// one) and held whole BEFORE any privacy scrubbing, so "104-10414-10124" (a NARA JFK record number)
// is never cut to "104--" by a zip-code or phone rule. Real sensitive data (SSNs, phone numbers,
// card numbers, emails, street addresses, coordinates) is still removed, and a sensitive cue word
// ("my SSN", "call me at", "card") wins over an identifier lookalike. Pure; no network; Ask only,
// never on getMappedAction.
import { filingSpans } from "./filing_query.js";

const MARK = "\uF8FE";

function digits(s) {
  return String(s || "").replace(/[^0-9Xx]/g, "").toUpperCase();
}

/** ISBN-10 (mod 11, X = 10) or ISBN-13 (978/979, weights 1,3). */
export function isbnValid(raw) {
  const d = digits(raw);
  if (d.length === 10) {
    if (!/^\d{9}[\dX]$/.test(d)) return false;
    let sum = 0;
    for (let i = 0; i < 10; i += 1) sum += (d[i] === "X" ? 10 : Number(d[i])) * (10 - i);
    return sum % 11 === 0;
  }
  if (d.length === 13) {
    if (!/^97[89]\d{10}$/.test(d)) return false;
    let sum = 0;
    for (let i = 0; i < 13; i += 1) sum += Number(d[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

/** ISSN: 7 digits + check (mod 11, X = 10). */
export function issnValid(raw) {
  const d = digits(raw);
  if (!/^\d{7}[\dX]$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i += 1) sum += Number(d[i]) * (8 - i);
  const check = (11 - (sum % 11)) % 11;
  return (check === 10 ? "X" : String(check)) === d[7];
}

/** Luhn, for payment card numbers. */
export function luhnValid(raw) {
  const d = String(raw || "").replace(/\D/g, "");
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i += 1) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

// Each rule: [kind, regex, validator?]. Order matters only for overlap ties (longer span wins).
const RULES = [
  ["doi", /\b10\.\d{4,9}\/[^\s"'<>]+[^\s"'<>.,;:!?)\]]/g],
  ["arxiv", /\barXiv:\s?\d{4}\.\d{4,5}(?:v\d+)?\b/gi],
  ["isbn", /\bISBN(?:-1[03])?:?\s*(?:97[89][-\s]?)?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?[\dXx]\b/g, (t) => isbnValid(t.replace(/^ISBN(?:-1[03])?:?\s*/i, ""))],
  // Unlabeled ISBN-13 (978/979 + valid check digit) or a hyphenated four-part ISBN-10.
  ["isbn", /\b97[89](?:[-\s]?\d){10}\b/g, isbnValid],
  ["isbn", /\b\d{1,5}-\d{1,7}-\d{1,7}-[\dXx]\b/g, (t) => digits(t).length === 10 && isbnValid(t)],
  ["issn", /\bISSN:?\s*\d{4}-\d{3}[\dXx]\b/gi, (t) => issnValid(t.replace(/^ISSN:?\s*/i, ""))],
  // Military and federal publication numbers: FM 3-05.70, TM 9-1005-319-10, ATP 3-50.21, AR 670-1.
  ["pub", /\b(?:FM|ATP|ATTP|TM|TC|AR|DA\s?PAM|ADP|ADRP|GTA|MCRP|MCWP|NAVEDTRA|AFMAN|AFH|AFI|AFPD|JP|STP|DA\s?Form|DD\s?Form|SF|OPNAVINST|SECNAVINST|NAVSEA|NAVAIR)\s?-?\d{1,4}(?:[-.]\d{1,4}[A-Z]?)*(?:\/\d+)?\b/g],
  ["pub", /\bMIL-(?:STD|SPEC|HDBK|PRF|DTL)-\d+[A-Z]?(?:\/\d+)?\b/gi],
  ["pub", /\bNIST\s(?:SP|IR|FIPS)\s?\d{2,4}(?:-\d{1,4}[A-Za-z]?)*(?:\s?(?:Rev\.?|r)\s?\d)?\b/g],
  ["pub", /\b(?:ISO(?:\/IEC)?|IEC|ANSI|IEEE|RFC)\s?\d{2,5}(?:[-:.]\d{1,4})*\b/g],
  // Law: 28 CFR 16.11, 36 C.F.R. § 1250.2, 5 U.S.C. § 552(b)(1), Public Law 88-408, H.R. 3162.
  ["cfr", /\b\d{1,2}\s?C\.?\s?F\.?\s?R\.?\s?(?:§+\s?|Part\s|pt\.?\s)?\d+(?:\.\d+)*(?:\([a-z0-9]+\))*/gi],
  ["usc", /\b\d{1,2}\s?U\.?\s?S\.?\s?C\.?(?:\s?A\.?)?\s?(?:§+\s?)?\d+[a-z]*(?:-\d+)?(?:\([a-z0-9]+\))*/gi],
  ["law", /\b(?:Public\s+Law|Pub\.?\s?L\.?|P\.\s?L\.)\s*(?:No\.?\s*)?\d{1,3}-\d{1,4}\b/gi],
  ["bill", /\b(?:H\.\s?R\.|H\.\s?J\.\s?Res\.|S\.\s?J\.\s?Res\.|S\.\s?Res\.|H\.\s?Res\.|S\.)\s?\d{1,5}\b/g],
  ["order", /\b(?:Executive\s+Order|E\.O\.|EO)\s*(?:No\.?\s*)?\d{3,5}\b/gi],
  ["directive", /\b(?:NSAM|NSDM|NSDD|NSSM|PDD|PPD|HSPD|NSPM|NSPD|PRD|PDM)[-\s]?\d{1,4}\b/g],
  // Patents: U.S. Patent No. 4,405,829, US 4405829 A, Patent RE28,671.
  ["patent", /\b(?:U\.?\s?S\.?\s*)?Pat(?:ent)?\.?\s*(?:No\.?\s*)?(?:RE|D|PP)?\d{1,2},?\d{3},?\d{3}(?:\s?[AB]\d?)?\b/gi],
  ["patent", /\bUS\s?(?:RE|D|PP)?\d{7,8}\s?[AB]\d?\b/g],
  // Archive record numbers: CIA CREST (CIA-RDP89B01330R000400610010-6), FBI files (100-HQ-439048).
  ["record", /\bCIA-RDP\d{2}[A-Z0-9-]{6,}\b/gi],
  ["record", /\b\d{1,3}-[A-Z]{2,3}-\d{1,7}(?:-\d+)*\b/g],
  // A number written right after a record noun is that record's number, not a zip or phone:
  // "Report No. 94-755", "record number 180-10110-10016", "Document 12345", "File #0042".
  ["cued", /\b(?:report|record|file|document|doc|memo(?:randum)?|serial|directive|order|item|box|folder|accession|catalog|control|form|bulletin|circular|release|resolution|publication|pub|case|docket|rif|number|no\.|#)\s*(?:no\.?\s*|number\s+|#\s*)?[A-Z]{0,4}-?\d[\dA-Z.\-\/]*\d\b/gi]
];

// Any other run of three or more dash-joined digit groups is an identifier (NARA RIFs, report
// numbers) unless its shape is a phone (3-3-4, 1-3-3-4), an SSN (3-2-4) or a Luhn card number.
const DASHED = /\b\d+(?:-\d+){2,}\b/g;

function phoneShape(groups) {
  const s = groups.map((g) => g.length).join("-");
  return s === "3-3-4" || s === "1-3-3-4" || s === "3-4";
}

function ssnShape(groups) {
  return groups.map((g) => g.length).join("-") === "3-2-4";
}

/** Identifier spans in text: [{ start, end, text, kind }], non-overlapping, in order. */
export function identifierSpans(text) {
  const raw = String(text || "");
  const spans = [];
  for (const [kind, re, ok] of RULES) {
    const copy = new RegExp(re.source, re.flags);
    let m;
    while ((m = copy.exec(raw))) {
      let t = m[0];
      if (kind === "cued") {
        // Hold only the number, not the noun, so the words stay searchable.
        const num = /[A-Z]{0,4}-?\d[\dA-Z.\-\/]*\d$/i.exec(t);
        if (!num) continue;
        const g = num[0].split("-");
        if (/^\d[\d-]*$/.test(num[0]) && (phoneShape(g) || ssnShape(g) || luhnValid(num[0]) || /^\d{10,}$/.test(num[0]))) continue;
        const start = m.index + t.length - num[0].length;
        spans.push({ start, end: m.index + t.length, text: num[0], kind });
        continue;
      }
      if (ok && !ok(t)) continue;
      spans.push({ start: m.index, end: m.index + t.length, text: t, kind });
    }
  }
  const dashed = new RegExp(DASHED.source, DASHED.flags);
  let m;
  while ((m = dashed.exec(raw))) {
    const groups = m[0].split("-");
    if (phoneShape(groups) || ssnShape(groups) || luhnValid(m[0])) continue;
    spans.push({ start: m.index, end: m.index + m[0].length, text: m[0], kind: "dashed" });
  }
  spans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const kept = [];
  for (const s of spans) {
    const last = kept[kept.length - 1];
    if (last && s.start < last.end) {
      if (s.end > last.end && s.start === last.start) kept[kept.length - 1] = s;
      continue;
    }
    kept.push(s);
  }
  return kept;
}

export function hasIdentifier(text) {
  return identifierSpans(text).length > 0;
}

// Sensitive data. A cue word right before a number makes it sensitive whatever its shape.
const SENSITIVE_CUED = [
  // An SSN shape (3-2-4) is never one of the identifier schemes above, so it goes before any hold.
  /\b\d{3}-\d{2}-\d{4}\b/g,
  /\b(?:ssn|social security(?: number| no\.?)?|ss#)\s*(?:is|:|#|no\.?)?\s*[\d\s-]{9,11}\d?/gi,
  /\b(?:card|credit card|debit card|visa|mastercard|amex|account)(?: number| no\.?| #)?\s*(?:is|:)?\s*(?:\d[\s-]?){12,19}/gi,
  /\b(?:call|text|phone|cell|mobile|tel|reach)(?: me)?(?: at| on)?(?: number)?\s*(?:is|:)?\s*\+?[\d\s().-]{7,18}\d/gi,
  /\b(?:my|our|his|her|their)\s+(?:phone |cell |mobile |home |work )?(?:number|no\.?|#)\s*(?:is|:)?\s*\+?[\d\s().-]{7,18}\d/gi,
  /\b(?:zip|zip code|postal code|postcode)\s*(?:is|:)?\s*\d{5}(?:-\d{4})?/gi
];

const PII = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ""],
  [/\b\d{3}-\d{2}-\d{4}\b/g, ""],
  [/\b(?:\d[ -]?){12,18}\d\b/g, (m) => (luhnValid(m) ? "" : m)],
  [/\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, ""],
  [/-?\d{1,3}\.\d{3,}\s*[,;]?\s*-?\d{1,3}\.\d{3,}/g, ""],
  [/\b\d{5}(?:-\d{4})?\b/g, ""],
  [/\b\d{1,5}\s+[A-Z][a-z]+\s+(?:St|Street|Ave|Avenue|Rd|Road|Ln|Lane|Dr|Drive|Blvd|Way|Ct|Court)\b/g, ""],
  [/\b\d{9,}\b/g, ""]
];

/** Hold every identifier (and court-filing span) as a placeholder: { text, held }. */
export function holdIdentifiers(text) {
  const raw = String(text || "");
  const spans = [...identifierSpans(raw), ...filingSpans(raw)].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const held = [];
  let out = "";
  let at = 0;
  for (const span of spans) {
    if (span.start < at) continue;
    out += raw.slice(at, span.start);
    out += `${MARK}${held.length}${MARK}`;
    held.push(span.text);
    at = span.end;
  }
  out += raw.slice(at);
  return { text: out, held };
}

export function restoreIdentifiers(text, held) {
  let out = String(text || "");
  for (let i = 0; i < (held || []).length; i += 1) out = out.split(`${MARK}${i}${MARK}`).join(held[i]);
  return out;
}

export function hasHeldMark(text) {
  return new RegExp(`${MARK}\\d+${MARK}`).test(String(text || ""));
}

/**
 * The privacy filter every outgoing search uses: (1) remove numbers a sensitive cue word names,
 * (2) hold identifiers whole, (3) remove the remaining PII shapes, (4) put identifiers back.
 * Returns { text, held, removed } where removed counts what was scrubbed.
 */
export function scrubSensitive(text) {
  let out = String(text || "").replace(/[\r\n\t]+/g, " ");
  let removed = 0;
  for (const re of SENSITIVE_CUED) {
    out = out.replace(new RegExp(re.source, re.flags), (m) => {
      removed += 1;
      return m.replace(/[\d+(][\d\s().+-]*\d/, "").replace(/\s+$/, "");
    });
  }
  const held = holdIdentifiers(out);
  out = held.text;
  for (const [pattern, replacement] of PII) {
    out = out.replace(new RegExp(pattern.source, pattern.flags), (m) => {
      const r = typeof replacement === "function" ? replacement(m) : replacement;
      if (r !== m) removed += 1;
      return r;
    });
  }
  return { text: out, held: held.held, removed };
}

/** scrubSensitive, restored and tidied: the exact words that may leave the phone. */
export function scrubbedQuery(text) {
  const s = scrubSensitive(text);
  return restoreIdentifiers(s.text, s.held).replace(/\s+/g, " ").replace(/\s+([,;:])/g, "$1").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
}
