// Find a document on the web and bring it onto the phone (Dana, Nov 24: "find and download
// documents I ask it and learn from those").
// 1. documentIntent spots "download FM 21-76", "find the Maine hunting regulations PDF",
//    "get me the USDA canning guide". It is checked in Ask only, never on getMappedAction.
// 2. findDocuments sends the cleaned words (outboundQuery: no names, numbers that look personal,
//    emails or addresses) to one keyless search page, then asks each top link what it is (HEAD:
//    type, size, date). Nothing is downloaded until the person taps one.
// 3. downloadDocument fetches the tapped link through fetch_guard (https only, public hosts,
//    redirects re-checked, no cookies), up to 50 MB, and sniffs the bytes: PDF, EPUB, text or a
//    web page only. Programs, archives, pictures and scripts are refused.

import { guardedFetch, guardedHead } from "../web/fetch_guard.js";
import { outboundQuery, queryAllowed } from "../web/sources.js";
import { authority, searchWeb } from "../web/web_search.js";
import {
  describeFilingMatch, extractFilingAtoms, filingNotFoundMessage, hasFilingIdentifier,
  matchFiling, parseFilingQuery
} from "./filing_query.js";
import { blockedType, kindFromUrl, sniffDocument } from "./doc_check.js";
import { cleanDocTitle } from "./doc_title.js";
import { catalogItem, isLandingPage, resolveItem, volumeOf } from "./doc_resolve.js";
import { scrubbedQuery } from "./doc_ids.js";
import { preRoute } from "../intent/action_first.js";
import { askRecordSources, planWords, sourcePlan } from "./doc_sources.js";

export { cleanDocTitle };

export const DOC_LIMITS = { maxBytes: 50 * 1024 * 1024, timeoutMs: 120000, maxRedirects: 3 };
export const MAX_CANDIDATES = 5;
// R17b: at most this many record-source rows are checked, and at most PER_SOURCE shown from one source.
const SOURCE_ROWS = 6;
const PER_SOURCE = 3;

/** Best-first rows -> the first n, with no more than PER_SOURCE from any one record source. */
export function spreadSources(rows, n) {
  const count = new Map();
  const first = [];
  const rest = [];
  for (const r of rows) {
    const k = r.source || null;
    const c = k ? count.get(k) || 0 : 0;
    if (k && c >= PER_SOURCE) rest.push(r);
    else {
      if (k) count.set(k, c + 1);
      first.push(r);
    }
  }
  return [...first, ...rest].slice(0, n);
}

const DOC_WORDS = "pdf|epub|e-?book|manual|field manual|handbook|guide|guidebook|regulations?|regs|law ?book|rule ?book|digest|booklet|pamphlet|brochure|fact ?sheet|document|publication|report|paper|book|textbook|almanac|bulletin|circular|ordinance|statute|code book";
const PUB_CODE = /\b(?:FM|ATP|ATTP|TM|TC|AR|DA PAM|ADP|ADRP|GTA|MCRP|MCWP|NAVEDTRA|AFMAN|AFH|AFI)\s?-?\d{1,3}(?:-\d{1,3})*(?:\.\d+)?\b/i;
const LEAD = /^(?:(?:hey|ok(?:ay)?|yehsa)[, ]+)?(?:please\s+)?(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/i;
const VERB = /^(download|fetch|grab|save|find|get|pull(?: up)?|look up|search(?: for)?|locate|bring(?: me)?|i (?:need|want)(?: to (?:download|get|find|read))?)\s+(?:me\s+)?(?:a copy of\s+)?/i;
// Things that are not documents even with a doc word nearby.
const NOT_DOC = /\b(?:map|maps|map pack|area|tiles?|weather|forecast|directions?|route|radio|station|signal|water|fire|food|shelter|help|location|position|gps|waypoint|my notes?|note)\b/i;

/**
 * "download FM 21-76" -> { query: "FM 21-76", format: "any" }. "find the Maine hunting regulations PDF"
 * -> { query: "Maine hunting regulations PDF" }. Returns null for anything else.
 */
export function documentIntent(text) {
  // R17: an explicit command is read first (symbolic/intent/action_first.js). "Download Mexico City
  // Station" is a document request with its whole title; a place, unit or weather word in the title
  // never sends it to another engine. A command bound to another family is not a document.
  const bound = preRoute(text);
  if (bound?.family === "document") return commandIntent(bound);
  if (bound) return null;
  return legacyDocumentIntent(text);
}

/** The document intent for a bound command: the argument as typed (leading "the/a" dropped). */
// A clause about the person after the title ("..., my name is ...", ". I live at ...") never leaves
// the phone. Only a break followed by a personal word starts such a clause, so "Me and My Shadow",
// "20,000 Leagues" and "Vol. 2" stay part of the title.
const PERSONAL_TAIL = /(?:[.!?;,:]|\s-)\s+(?=(?:and\s+|also\s+|btw\s+|by the way\s+)?(?:i|i'm|im|i've|i'd|i'll|me|my|mine|we|we're|our|ours|us|call|email|text|reach|contact)\b)/i;
// A run-on disclosure with no punctuation ("... my ssn is 123-45-6789") is cut too.
const DISCLOSURE_TAIL = /\s+(?=(?:and\s+)?my\s+(?:ssn|social security(?: number)?|phone(?: number)?|cell(?: number)?|mobile(?: number)?|number|home address|address|email(?: address)?|e-mail|card(?: number)?|credit card(?: number)?|account(?: number)?|zip(?: code)?|date of birth|dob|location)\s*(?:is|was|:)\s)/i;
const POLITE_TAIL = /\s+(?:for me|please|right now|now|thanks|thank you|to (?:my|the|this) phone|onto (?:my|the|this) phone)$/i;

export function commandIntent(bound) {
  const typed = String(bound.bare || bound.arg || "");
  const cut = [PERSONAL_TAIL.exec(typed), DISCLOSURE_TAIL.exec(typed)].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  const head = (cut ? typed.slice(0, cut.index) : typed).replace(/[?!.,;:]+$/, "").replace(POLITE_TAIL, "").trim();
  const rest = head.replace(/^["“'‘]+|["”'’]+$/g, "").trim();
  if (rest.length < 2) return null;
  if (!queryAllowed(scrubbedQuery(rest)).ok) return null;
  const intent = { query: rest, format: /\bepub|e-?book\b/i.test(rest) ? "epub" : /\btxt|plain text\b/i.test(rest) ? "text" : "any" };
  const filing = parseFilingQuery(rest);
  if (Object.keys(filing).length) intent.filing = filing;
  return intent;
}

function legacyDocumentIntent(text) {
  const raw = String(text || "").replace(/[?!.]+\s*$/, "").trim();
  if (raw.length < 6 || raw.length > 280) return null;
  if (/^(?:how|what|why|when|where|who|which|is|are|do|does|should)\b/i.test(raw)) return null;
  const body = raw.replace(LEAD, "");
  const verb = VERB.exec(body);
  if (!verb) return null;
  let rest = body.slice(verb[0].length).replace(/^(?:the|a|an|that|some)\s+/i, "").trim();
  const isDownload = /^(?:download|fetch|grab|save)$/i.test(verb[1]) || /download/i.test(verb[1]);
  const hasDocWord = new RegExp(`\\b(?:${DOC_WORDS})\\b`, "i").test(rest);
  const hasCode = PUB_CODE.test(rest);
  const hasFiling = hasFilingIdentifier(rest);
  if (!hasDocWord && !hasCode && !hasFiling && !isDownload) return null;
  if (!hasCode && !hasFiling && NOT_DOC.test(rest) && !/\b(?:pdf|manual|handbook|guide|regulations?|book|booklet)\b/i.test(rest)) return null;
  rest = rest.replace(/\s+(?:for me|please|to (?:my|the) phone|onto (?:my|the) phone|so (?:i|you) can .*)$/i, "").trim();
  const trail = /\s+(?:for me|please|to (?:my|the) phone|onto (?:my|the) phone)$/i;
  const query = (outboundQuery(rest) || rest).replace(trail, "").trim();
  if (!queryAllowed(query).ok) return null;
  const intent = { query, format: /\bepub|e-?book\b/i.test(rest) ? "epub" : /\btxt|plain text\b/i.test(rest) ? "text" : "any" };
  const filing = parseFilingQuery(rest);
  if (Object.keys(filing).length) intent.filing = filing;
  return intent;
}

/** The words that leave the phone. "pdf" is added when the person did not name a format. */
// R17: this is the one place the outgoing words are built. findDocuments sends exactly this string,
// and Ask shows exactly this string (docSearchNotice), so what the person reads is what leaves.
export function documentQuery(intent) {
  const q = scrubbedQuery(intent?.query || "");
  if (!q) return "";
  if (/\b(?:pdf|epub|e-?book|txt|web ?page|website)\b/i.test(q)) return q;
  return `${q} pdf`;
}

function selectedCatalog(steps) {
  return steps.length === 1 && ["loc", "europepmc"].includes(steps[0].id) ? steps[0] : null;
}

/** The line Ask shows before a document search starts. */
// R17b: with record sources, every source and the exact words it gets are listed (doc_sources.js
// sourcePlan is the one list; findDocuments asks exactly those addresses).
export function docSearchNotice(intent) {
  const steps = sourcePlan(intent);
  const catalog = selectedCatalog(steps);
  if (catalog) return `Searching ${catalog.name} for “${catalog.term}”. No general web search.`;
  if (!steps.length) return `Searching for documents. Only the words "${documentQuery(intent)}" leave this phone.`;
  return `Searching original records first, then the web. Only these words leave this phone: ${planWords(steps).join("; ")}; "${documentQuery(intent)}" to a web search.`;
}

// ---------- R17: what a result really is ----------
// file     a PDF / EPUB / TXT itself
// record   an original record page on the agency's own site (a .gov/.mil reading room or vault)
// search   a search-results or listing page: never saved as a document
// summary  an encyclopedia article about the subject, not the record
// filepage a wiki "File:" description page; its file is at Special:FilePath on the same wiki
// page     any other web page

const SEARCH_PATH = /(?:^|\/)(?:search|results?|find|browse|tags?|category|categories|topics?|subjects?|collections?\/search|query|list(?:ing)?s?)(?:\/|$)/i;
const SEARCH_KEYS = ["q", "query", "s", "search", "keyword", "keywords", "term", "terms", "searchterm", "search_api_fulltext"];
const SEARCH_TITLE = /^search\b|\bsearch results?\b|\bresults? for\b|^\s*search\s*[|\-–:]|\|\s*search\b/i;

function parseUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Is this a search-results or listing page (by its address or its title)? */
export function isSearchPage(url, title = "") {
  const u = parseUrl(url);
  if (!u) return false;
  if (kindFromUrl(url) !== "page") return false;
  if (SEARCH_PATH.test(u.pathname)) return true;
  for (const key of SEARCH_KEYS) if (u.searchParams.get(key)) return true;
  return SEARCH_TITLE.test(String(title || ""));
}

/** A wiki File: description page -> the file itself (MediaWiki's Special:FilePath), else null. */
export function wikiFileUrl(url) {
  const u = parseUrl(url);
  if (!u || u.protocol !== "https:") return null;
  const m = /^\/wiki\/File:(.+\.(?:pdf|epub|txt))$/i.exec(decodeURIComponent(u.pathname));
  if (!m || !/(?:^|\.)(?:wikimedia|wikipedia|wikisource)\.org$/i.test(u.hostname)) return null;
  return `https://${u.hostname.replace(/\.m\./, ".")}/wiki/Special:FilePath/${encodeURIComponent(m[1].replace(/ /g, "_"))}`;
}

export function pageClass(url, title = "") {
  const kind = kindFromUrl(url);
  if (!kind) return null;
  if (wikiFileUrl(url)) return "filepage";
  if (kind !== "page") return "file";
  if (isSearchPage(url, title)) return "search";
  const u = parseUrl(url);
  const host = u ? u.hostname.toLowerCase() : "";
  if (/(?:^|\.)wikipedia\.org$/.test(host) || /(?:^|\.)(?:britannica\.com|encyclopedia\.com|history\.com|fandom\.com)$/.test(host)) return "summary";
  if (/\.(?:gov|mil)$/.test(host) && u && u.pathname.length > 1) return "record";
  return "page";
}

/** 0..1: how close a copy is to the original record. The agency's own site first, then archives of record. */
export function originality(url) {
  const u = parseUrl(url);
  const host = u ? u.hostname.toLowerCase() : "";
  if (/\.(?:gov|mil)$/.test(host) || /\.gov\.[a-z]{2}$/.test(host)) return 1;
  if (/(?:^|\.)archive\.org$/.test(host)) return 0.7;
  if (/\.edu$/.test(host)) return 0.6;
  if (/(?:^|\.)(?:wikimedia\.org|wikisource\.org)$/.test(host)) return 0.5;
  return 0.25;
}

/** A downloaded web page that is a list of search results, not a document. */
export function looksLikeResultsPage(html) {
  const t = String(html || "").slice(0, 200000);
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(t)?.[1] || "").replace(/\s+/g, " ");
  const hits = (t.match(/class=["'][^"']*\b(?:search-?result|result-?item|results?__|search-?hit|views-row)[^"']*["']/gi) || []).length;
  // A search box already filled in with the words searched for: this page is that search's results.
  const box = /<input\b(?=[^>]*\b(?:type=["']?search|name=["'][^"']*search[^"']*["']|name=["']?(?:q|query|s|keys|keywords|term)["'\s>]|class=["'][^"']*search[^"']*["']))(?=[^>]*\bvalue=["'][^"']{2,}["'])[^>]*>/i.test(t);
  return box || (SEARCH_TITLE.test(title) && hits >= 2) || hits >= 5;
}

const SKIP = /(?:^|\.)(?:youtube\.com|youtu\.be|facebook\.com|instagram\.com|tiktok\.com|pinterest\.[a-z.]+|twitter\.com|x\.com|linkedin\.com|quora\.com|reddit\.com|amazon\.[a-z.]+|ebay\.com|duckduckgo\.com|bing\.com|google\.[a-z.]+|scribd\.com|dokumen\.pub|pdfcoffee\.com|studocu\.com|coursehero\.com|issuu\.com|yumpu\.com|slideshare\.net)$/i;

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\d*\./, "");
  } catch {
    return "";
  }
}

// ---------- R14: title matching ----------
// "Download the encyclopedia of the world" must not list "The Encyclopedia of WORLD RELIGIONS" or
// "Encyclopedia of American Indian Contributions to the World": every key word of the asked title has
// to be in the result's title, and a subject word the person did not ask for ("religions",
// "American Indian") counts against it. Exact and near-exact titles come first.

const TITLE_STOP = new Set("the a an of and or in on for to with by from at its his her their our your my".split(" "));
const FORMAT_WORDS = new Set("pdf epub ebook e-book txt text copy download free full online scan scanned version".split(" "));
// Words that change nothing about which book it is.
const GENERIC = new Set("vol vols volume volumes v part parts set series edition editions ed eds new complete illustrated revised unabridged abridged original reprint first second third fourth fifth sixth seventh eighth ninth tenth".split(" "));
const REFERENCE = /\b(?:encyclop(?:a)?edia|dictionar(?:y|ies)|almanac|atlas|thesaurus|gazetteer|anthology|compendium|history of|book of|bible)\b/i;

function stem(word) {
  let w = String(word || "").toLowerCase().replace(/[’']s$/, "").replace(/encyclopaedia/g, "encyclopedia");
  if (w.length > 4 && /ies$/.test(w)) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
  return w;
}

function wordsOf(text) {
  const raw = String(text || "").toLowerCase().replace(/encyclopaedia/g, "encyclopedia");
  const { atoms, rest } = extractFilingAtoms(raw);
  const words = rest.split(/[^a-z0-9’']+/).map((w) => w.replace(/^[’']+|[’']+$/g, "")).filter(Boolean);
  return [...atoms, ...words];
}

function isRoman(w) {
  return /^[ivxlc]{1,6}$/.test(w) && w !== "civil" && w !== "ill";
}

/** The asked-for title's key words: "the encyclopedia of the world" -> ["encyclopedia", "world"]. */
export function keyTitleWords(query) {
  return [...new Set(wordsOf(query).filter((w) => !TITLE_STOP.has(w) && !FORMAT_WORDS.has(w)).map(stem))];
}

/** The title before its subtitle, author or volume: "The world encyclopedia; a library of..." -> "The world encyclopedia". */
export function mainTitle(title) {
  const t = String(title || "");
  const cut = t.split(/\s*[:;/]\s*|\s+[-–—|]\s+|-\s+(?=vol)|,\s*(?=(?:vol|volume|v\.)\b)|\s*\((?=\s*vol)/i)[0];
  return cut.replace(/[\s,.-]*\b(?:vol(?:ume)?\.?|v\.)\s*(?:\d+|[ivxl]+)\s*$/i, "").trim() || t.trim();
}

/** { all, hit, missing, extras, exact } for one result title against the asked title. */
export function titleMatch(title, query) {
  const keys = keyTitleWords(query);
  const have = new Set(wordsOf(title).map(stem));
  const hit = keys.filter((k) => have.has(k));
  const missing = keys.filter((k) => !have.has(k));
  const keySet = new Set(keys);
  const main = wordsOf(mainTitle(title)).filter((w) => !TITLE_STOP.has(w) && !FORMAT_WORDS.has(w));
  const extras = [...new Set(main.map(stem).filter((w) => !keySet.has(w) && !GENERIC.has(w) && !/^\d+$/.test(w) && !isRoman(w)))];
  const allowMiss = keys.length >= 4 ? 1 : 0;
  return { all: keys.length > 0 && missing.length <= allowMiss, hit: hit.length, missing, extras, exact: missing.length === 0 && extras.length === 0 };
}

/** A title that says nothing ("Encyclopedia Of", "Untitled", "Document"). */
export function isVagueTitle(title) {
  const words = wordsOf(title);
  if (!words.length) return true;
  if (TITLE_STOP.has(words[words.length - 1])) return true;
  const content = words.filter((w) => !TITLE_STOP.has(w) && !FORMAT_WORDS.has(w));
  return content.length < 2 || /^(?:untitled|document|file|download|pdf)$/i.test(String(title || "").trim());
}

/** Is this a search for one named book (strict title matching), not a topic? */
export function isTitleQuery(query, { book = false } = {}) {
  if (PUB_CODE.test(String(query || ""))) return false;
  return book || REFERENCE.test(String(query || ""));
}

/** "Encyclopedia of World History- Volume 4" -> "Encyclopedia of World History, Volume 4". */
export function displayTitle(title, volume = null) {
  let t = cleanDocTitle(title).replace(/\s*\[\d+\]\s*$/, "").replace(/\s+\/\s+[^/]+$/, "").replace(/\s*-\s*(?=(?:vol(?:ume)?\.?|v\.)\s*\d)/i, ", ").replace(/\s+/g, " ").trim();
  t = t.replace(/\b[Vv]ol\.?\s*(\d+)\b/, "Volume $1").replace(/^[\s\-–—|:;,.]+/, "");
  if (volume && !/\bvolume\s*\d+/i.test(t)) t = `${t}, Volume ${volume}`;
  return t;
}

/** Search results -> document candidates, files first, official sites first, one copy of each file. */
export function rankDocResults(results, query) {
  const pulled = extractFilingAtoms(String(query || "").toLowerCase());
  const words = [...pulled.atoms, ...pulled.rest.split(/[^a-z0-9.-]+/).filter((w) => w.length > 2 && w !== "pdf")];
  const seen = new Set();
  const out = [];
  results.forEach((result, rank) => {
    const host = hostOf(result.url);
    if (!host || (SKIP.test(host) && !result.source)) return;
    const kind = kindFromUrl(result.url);
    if (!kind) return;
    let file = "";
    try {
      file = decodeURIComponent(new URL(result.url).pathname.split("/").pop() || "").toLowerCase();
    } catch {
      file = "";
    }
    const key = kind === "page" ? result.url.replace(/[#?].*$/, "") : file || result.url;
    if (seen.has(key)) return;
    seen.add(key);
    const text = `${result.title} ${file}`.toLowerCase();
    const match = words.length ? words.filter((w) => text.includes(w)).length / words.length : 0;
    const fileBonus = kind === "pdf" ? 0.35 : kind === "epub" || kind === "text" ? 0.25 : 0;
    const title = cleanDocTitle(result.title || file || host);
    const tm = titleMatch(title, query);
    // R17: an original record before a mirror or a summary; a search-results page last, and never saved.
    // R17b: a row from an original-record source (doc_sources.js) says what it is itself.
    const cls = result.source ? (result.cls || "record") : pageClass(result.url, result.title);
    const classBonus = cls === "search" ? -1.5 : cls === "summary" ? -0.4 : cls === "filepage" ? 0.2 : 0;
    const sourceBonus = result.source ? 1 : 0;
    out.push({
      url: result.url,
      title,
      site: host,
      format: kind,
      longTitle: result.longTitle,
      snippet: result.snippet || "",
      vague: isVagueTitle(title),
      volume: volumeOf(title) || volumeOf(file) || null,
      pageClass: cls,
      original: originality(result.url),
      source: result.source || null,
      sourceName: result.sourceName || null,
      sourceTerm: result.term || null,
      byId: Boolean(result.byId),
      note: result.note || null,
      sourceDownloadable: result.downloadable,
      sourceSize: Number.isFinite(result.size) ? result.size : null,
      score: sourceBonus + authority(result.url) + fileBonus + classBonus + originality(result.url) * 0.3 + match * 0.4 - rank * 0.03 + (tm.exact ? 0.5 : tm.all ? 0.2 - Math.min(0.3, tm.extras.length * 0.1) : 0)
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

function prettySize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function candidateLine(c) {
  const kind = c.pageClass === "search" ? "Search results page, not a document, opens in browser" : c.format === "pdf" ? "PDF" : c.format === "epub" ? "EPUB" : c.format === "text" ? "Text" : c.downloadable === false && c.pageClass === "record" && c.source ? "Record page, opens in browser" : c.downloadable === false ? "Web page, opens in browser" : c.pageClass === "record" ? "Record page" : c.pageClass === "summary" ? "Summary article, not the record" : "Web page";
  const from = c.sourceName ? `from ${c.sourceName}` : null;
  const date = c.modified ? (() => {
    const d = new Date(c.modified);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  })() : null;
  const volume = c.volume ? `Volume ${c.volume} of a multi-volume set` : null;
  return [kind, c.site, from, prettySize(c.size), volume, date ? `updated ${date}` : null, c.note || null].filter(Boolean).join(" · ");
}

export function findDisclosure(sent, engineName) {
  return `Only the words "${sent}" left this phone, to ${engineName || "a web search"}. Each link was then asked for its type and size by its own address. Nothing downloads until you tap one.`;
}

/**
 * Returns { ok, sent, engine, candidates: [{ id, url, title, site, format, size, modified, tooBig, line }], disclosure, tried, offline, reason }.
 */
export async function findDocuments({ fetchImpl, intent, maxCandidates = MAX_CANDIDATES }) {
  if (typeof fetchImpl !== "function") return { ok: false, offline: true, sent: "", candidates: [], reason: "I'm offline, so I can't search for documents right now. Nothing was sent." };
  // R17b: the original-record sources and the web search are asked at the same time; the records
  // are ranked first (rankDocResults sourceBonus, filterByTitle).
  const steps = sourcePlan(intent);
  const catalog = selectedCatalog(steps);
  const sent = catalog ? catalog.term : documentQuery(intent);
  if (catalog) intent = { ...intent, query: sent };
  const [records, web] = await Promise.all([
    steps.length ? askRecordSources({ fetchImpl, steps }) : { results: [], tried: [] },
    catalog ? { ok: false, results: [], tried: [] } : searchWeb({ fetchImpl, query: sent })
  ]);
  const search = { ...web, ok: web.ok || records.results.length > 0, results: [...records.results, ...(web.results || [])], tried: [...records.tried, ...web.tried] };
  const sources = steps.map((s) => ({ source: s.id, name: s.name, term: s.term, urls: s.urls }));
  const reached = search.tried.some((t) => t.ok || !/couldn't reach|took too long|No network/i.test(String(t.reason || "")));
  if (!search.ok) {
    return {
      ok: false,
      offline: !reached,
      sent: reached ? sent : "",
      candidates: [],
      tried: search.tried,
      sources,
      reason: catalog ? (records.tried[0]?.reason === "No records."
        ? `No matching records in ${catalog.name} for “${sent}”. Try a different title or author.`
        : `I couldn't get a response I could use from ${catalog.name}. Try again later.`)
        : reached ? `I searched for "${sent}" and found no documents. Try other words, like the exact title or number.` : "I couldn't reach the internet, so I can't search for documents right now."
    };
  }
  const strict = !catalog && isTitleQuery(intent.query, { book: Boolean(intent.book) });
  // R17b: record-source rows and web rows each get their own places, so twenty catalog hits never
  // push the agency's own page from the web results out before it is checked.
  const allRanked = rankDocResults(search.results, intent.query);
  const webCap = maxCandidates + (strict ? 6 : 2);
  const ranked = [...spreadSources(allRanked.filter((c) => c.source), SOURCE_ROWS), ...allRanked.filter((c) => !c.source).slice(0, webCap)];
  // R14: a catalog item page (loc.gov/item, archive.org/details) is resolved to its real PDF first.
  const resolved = await Promise.all(ranked.map((c) => (catalogItem(c.url) ? resolveItem({ fetchImpl, url: c.url }).catch(() => ({ ok: false }))
    : wikiFileUrl(c.url) ? { ok: true, url: wikiFileUrl(c.url), title: null, size: null } : null)));
  // A record-source row that is a catalog page (or a site that refused the app) is shown as a link
  // and never asked again.
  const heads = await Promise.all(ranked.map((c, i) => (c.source && c.sourceDownloadable === false && !resolved[i]?.ok ? { ok: false, reason: "not asked" }
    : guardedHead({ fetchImpl, url: resolved[i]?.ok ? resolved[i].url : c.url, limits: { maxRedirects: DOC_LIMITS.maxRedirects } }))));
  const candidates = [];
  ranked.forEach((c, i) => {
    const head = heads[i];
    const res = resolved[i];
    if (head.ok && blockedType(head.type)) return;
    const type = head.ok ? head.type.toLowerCase() : "";
    const url = res?.ok ? res.url : c.url;
    let format = res?.ok ? "pdf" : /pdf/.test(type) ? "pdf" : /epub/.test(type) ? "epub" : /text\/plain/.test(type) ? "text" : /html/.test(type) && c.format === "page" ? "page" : c.format;
    if (res?.ok && head.ok && type && !/pdf|octet-stream/.test(type)) format = "page"; // the "PDF" was not one
    if (!res?.ok && head.ok && /html/.test(type) && c.format !== "page") format = "page"; // an address ending .pdf that serves a web page
    const searchPage = c.pageClass === "search";
    const catalogPage = format === "page" && /^(?:https?:\/\/)(?:[a-z0-9-]+\.)*loc\.gov(?:\/|$)/i.test(url);
    const landing = catalogPage || (format === "page" && isLandingPage(c.url)) || searchPage || (c.sourceDownloadable === false && !res?.ok);
    const size = head.ok && head.length ? head.length : res?.ok ? res.size : c.sourceSize;
    const volume = res?.volume || c.volume || null;
    const better = res?.title && (c.vague || res.ok || titleMatch(res.title, intent.query).hit >= titleMatch(c.title, intent.query).hit) ? res.title : null;
    const fullTitle = displayTitle(better || c.longTitle || c.title, volume);
    const row = {
      id: `cand-${i}-${Math.abs(hashCode(url)).toString(36)}`,
      url,
      pageUrl: res?.ok ? c.url : null,
      // Keep the historical ranking input separate from the readable title.
      title: displayTitle(better || c.title, volume).slice(0, 140),
      displayTitle: fullTitle.length > 512 ? fullTitle.slice(0, 511) + "…" : fullTitle,
      site: c.site,
      format,
      size,
      volume,
      downloadable: !landing,
      pageClass: res?.ok && format !== "page" ? "file" : c.pageClass === "file" && format === "page" ? "page" : c.pageClass,
      original: c.original,
      source: c.source,
      sourceName: c.sourceName,
      sourceTerm: c.sourceTerm,
      byId: c.byId,
      note: c.note,
      modified: head.ok ? head.modified : null,
      tooBig: Number.isFinite(size) && size > DOC_LIMITS.maxBytes,
      query: intent.query,
      score: c.score + (res?.ok ? 0.35 : 0)
    };
    row.line = candidateLine(row);
    candidates.push(row);
  });
  const filing = catalog ? null : intent.filing || parseFilingQuery(intent.query);
  const filingKeys = filing && (filing.caseNumber || filing.docket || filing.parties || filing.court || filing.filed);
  if (filingKeys) {
    for (const row of candidates) {
      // A record source found the row by the number itself (CourtListener's exact-phrase search).
      const hay = `${row.title} ${row.snippet || ""} ${row.url} ${row.line || ""} ${row.sourceTerm || ""}`;
      row.filingMatch = matchFiling(filing, hay);
      row.matchLabel = describeFilingMatch(row.filingMatch, filing);
      if (row.filingMatch.exact) row.score += 0.6;
      else if (row.filingMatch.partial) row.score += 0.15;
      else row.score -= 0.4;
    }
    candidates.sort((a, b) => (b.score || 0) - (a.score || 0));
  }
  let shown = spreadSources(filterByTitle(candidates, intent.query, { strict }), maxCandidates);
  let reason = shown.length ? null : strict && candidates.length ? `I searched for "${sent}", but none of the results was that book, only books with other titles.` : `I searched for "${sent}" but none of the results were documents I can read.`;
  if (filingKeys) {
    const useful = shown.filter((r) => r.filingMatch && (r.filingMatch.exact || r.filingMatch.partial));
    if (useful.length) shown = useful;
    else {
      shown = [];
      reason = filingNotFoundMessage(filing, { where: "search" });
    }
  }
  return {
    ok: shown.length > 0,
    sent,
    engine: search.engine?.name || null,
    candidates: shown,
    tried: search.tried,
    filing: filingKeys ? filing : null,
    sources,
    disclosure: catalog ? `Searched ${catalog.name} for “${sent}”. For a broader search, leave out the catalog name.` : steps.length
      ? `Only these words left this phone: ${planWords(steps).join("; ")}; "${sent}" to ${search.engine ? `${search.engine.name} search` : "a web search"}. Each link was then asked for its type and size by its own address. Nothing downloads until you tap one.`
      : findDisclosure(sent, search.engine ? `${search.engine.name} search` : null),
    reason
  };
}

/**
 * R14: for a named book, keep the results whose title has every key word; an exact or near-exact
 * title first; one with a subject word that was not asked for only when nothing exact was found,
 * and never one with several. Downloadable files before web pages. Topic searches are only re-sorted.
 */
export function filterByTitle(rows, query, { strict = false } = {}) {
  const scored = rows.map((r) => ({ r, m: titleMatch(r.title, query) }));
  let keep = scored;
  if (strict) {
    keep = scored.filter(({ m, r }) => m.all || r.source);
    const anyExact = keep.some(({ m }) => m.extras.length === 0);
    keep = keep.filter(({ m, r }) => r.source || (anyExact ? m.extras.length === 0 : m.extras.length <= 1));
  }
  // R17b: an original-record source matched the request on its own side (a phrase, an identifier),
  // so its rows come before web results even when their catalog title words differ.
  // Catalog titles add their own words ("JFK Assassination Records, 104-10414-10124 (2025 release)"),
  // so a source row is not marked down for extra words. Originals before mirrors among them.
  // A source found by identifier (a RIF, an ISBN, a cite) is the thing asked for; one found by a
  // title phrase (the National Archives catalog, the Internet Archive) still counts its title words.
  // A web result on the agency's own site (.gov/.mil) that has every title word is an original too.
  const keys = keyTitleWords(query).length || 1;
  const sourceRank = (r, m) => (r.byId ? 2.5 : m.hit ? 0.8 + 1.2 * (m.hit / keys) : 0.3) + (r.original || 0) * 0.5;
  const webRank = (r, m) => (m.all && r.original === 1 ? 2 + (m.exact ? 0.2 : 0) : m.exact ? 2 : m.all ? 1 - Math.min(0.9, m.extras.length * 0.3) : 0);
  const rank = ({ r, m }) => (r.source && r.pageClass !== "search" ? sourceRank(r, m) : webRank(r, m)) + (r.downloadable === false ? (r.source ? -0.4 : -1) : 0) + (r.tooBig ? -0.3 : 0) + (r.score || 0) * 0.1;
  return keep.sort((a, b) => rank(b) - rank(a)).map(({ r }) => r);
}

function hashCode(text) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

/**
 * Download one tapped candidate. Returns { ok, bytes, format, type, finalUrl } or { ok: false, reason }.
 * fetchBytes is injectable for tests; the default is fetch_guard's capped byte fetch.
 */
export async function downloadDocument({ fetchImpl, candidate, limits = {} }) {
  if (candidate.tooBig) return { ok: false, reason: "That file is over 50 MB, so I won't download it." };
  if (!kindFromUrl(candidate.url)) return { ok: false, reason: "That link isn't a document I can read." };
  if (candidate.downloadable === false || (kindFromUrl(candidate.url) === "page" && isLandingPage(candidate.url))) {
    return { ok: false, reason: "That's a library catalog page, not the book file, and I couldn't find its file. Open it in the browser to see it." };
  }
  if (candidate.pageClass === "search" || isSearchPage(candidate.url, candidate.title)) {
    return { ok: false, reason: "That's a search-results page, not a document, so I won't save it. Open it in the browser, or tap one of the files instead." };
  }
  const got = await guardedFetch({ fetchImpl, url: candidate.url, group: "open", kind: "doc", limits: { ...DOC_LIMITS, ...limits } });
  if (!got.ok) {
    return { ok: false, reason: /bigger than/.test(got.reason) ? "That file is over 50 MB, so I stopped. Nothing was kept." : got.reason };
  }
  const sniff = sniffDocument(got.bytes, got.type, got.finalUrl || candidate.url);
  if (!sniff.ok) return { ok: false, reason: sniff.reason };
  if (sniff.format === "html" && looksLikeResultsPage(new TextDecoder("utf-8").decode(got.bytes.subarray(0, 200000)))) {
    return { ok: false, reason: "That page is a list of search results, not a document. Nothing was kept." };
  }
  return { ok: true, bytes: got.bytes, format: sniff.format, type: got.type, finalUrl: got.finalUrl || candidate.url };
}
