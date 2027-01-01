// R17b: original-record sources before general web search (Dana: "prioritize original records").
// A general search for "Mexico City Station pdf" returns metro maps. When the request carries an
// identifier doc_ids can name (a NARA RIF, a CIA CREST number, an ISBN, a DOI, a case number, an Army
// publication, a patent, a U.S. Code or CFR cite), or its title reads as an archival record, the
// free, keyless record sources for that kind are asked first, then the web search as before.
//
// Privacy: each source gets one short term, built here and nowhere else. The identifier text itself
// (taken from the already-scrubbed query) or the scrubbed title. sourcePlan() is the single list of
// what leaves the phone; Ask shows it (sourceNotice) and findDocuments fetches exactly its URLs.
// No source needs a key, an account or a cookie. All fetches go through fetch_guard ("records" group).
// Nothing here runs on getMappedAction; it is only called after a document command, with a connection.

import { guardedFetch, guardedHead } from "../web/fetch_guard.js";
import { identifierSpans, scrubbedQuery } from "./doc_ids.js";
import { parseFilingQuery } from "./filing_query.js";

// archives.gov JFK Assassination Records release folders, newest first. A RIF released in several
// releases is in several folders; the newest has the fewest redactions.
export const JFK_RELEASES = ["2025/0318", "2023", "2022", "2021", "2018", "2017"];
// Army Publishing Directorate list pages (one per series) that link each current publication.
export const ARMYPUBS_SERIES = ["FM", "ATP", "TC", "AR", "ADP"];

const RECORD_LIMITS = { maxBytes: 3 * 1024 * 1024, timeoutMs: 12000, maxRedirects: 3 };
// loc.gov search JSON is often slower than the other record APIs.
const LOC_LIMITS = { ...RECORD_LIMITS, timeoutMs: 40000 };
const HEAD_LIMITS = { maxRedirects: 3, timeoutMs: 8000 };

// A title that reads as an archival record. Words about kinds of records and the agencies and bodies
// that hold them; a title with none of these is searched on the web only, as before.
const ARCHIVAL = /\b(?:station|cables?|memo(?:randum|randa|s)?|dossiers?|files?|records?|reports?|declassified|classified|operations?|committee|commission|hearings?|testimony|transcripts?|depositions?|directives?|cia|fbi|nsa|dia|kgb|oss|jfk|hsca|nara|vault|project|resolution|treaty|executive order|papers|minutes|correspondence|intelligence|assassinations?|investigation|inquiry|archives?|telegrams?|dispatch(?:es)?|briefing)\b/i;
const FORMAT_TAIL = /\s+(?:pdf|epub|e-?book|txt|plain text|web ?page)$/i;
// "the Mexico City Station file": the catalogs match the name, not the word for a folder.
const RECORD_NOUN_TAIL = /\s+(?:files?|records?|documents?|docs|papers|pdfs?)$/i;
const BOT_CHECK = /<title>\s*(?:Human Verification|Access Denied|Just a moment|Attention Required|Are you a robot|Captcha)/i;

const RIF = /^\d{3}-\d{5}-\d{5}$/;
const SRC = {
  jfk: "the National Archives JFK releases",
  cia: "the CIA reading room",
  nara: "the National Archives catalog",
  ia: "the Internet Archive",
  openlibrary: "Open Library",
  crossref: "Crossref",
  arxiv: "arXiv",
  courtlistener: "CourtListener",
  armypubs: "the Army Publishing Directorate",
  patents: "Google Patents",
  govinfo: "govinfo (GPO)",
  loc: "the Library of Congress",
  europepmc: "Europe PMC"
};

export function looksArchival(text) {
  return ARCHIVAL.test(String(text || ""));
}

function iaUrl(term) {
  return `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`"${term}"`)}+AND+mediatype%3Atexts&fl%5B%5D=identifier&fl%5B%5D=title&rows=8&output=json`;
}
function naraUrl(term) {
  return `https://catalog.archives.gov/proxy/records/search?q=${encodeURIComponent(`"${term}"`)}&availableOnline=true`;
}
function cfrParts(text) {
  const m = /(\d{1,2})\s?C\.?\s?F\.?\s?R\.?\s?(?:§+\s?|Part\s|pt\.?\s)?(\d+)(?:\.(\d+))?/i.exec(text);
  return m ? { title: m[1], part: m[2], section: m[3] || null } : null;
}
function uscParts(text) {
  const m = /(\d{1,2})\s?U\.?\s?S\.?\s?C\.?(?:\s?A\.?)?\s?(?:§+\s?)?(\d+[a-z]*(?:-\d+)?)/i.exec(text);
  return m ? { title: m[1], section: m[2] } : null;
}
function patentNumber(text) {
  const m = /((?:RE|D|PP)?)\s?(\d{1,2},?\d{3},?\d{3})/i.exec(text);
  return m ? `${m[1].toUpperCase()}${m[2].replace(/,/g, "")}` : null;
}
function pubSeries(text) {
  const m = /^(FM|ATP|TC|AR|ADP)\s?-?(\d.*)$/.exec(text.trim());
  return m && ARMYPUBS_SERIES.includes(m[1]) ? { series: m[1], number: `${m[1]} ${m[2]}` } : null;
}

/**
 * The record sources for one document intent, in the order they are trusted.
 * -> [{ id, name, term, urls, kind }]. term is the exact text sent ("" for a fixed list page that
 * carries nothing typed). urls are every address that carries the term.
 */
export function sourcePlan(intent) {
  const scrubbed = scrubbedQuery(intent?.query || "");
  if (!scrubbed) return [];
  const steps = [];
  const add = (id, term, urls, extra = {}) => {
    // parts: the pieces of term that the address carries (a cite is sent as /5/552, an ISBN as digits).
    if (!steps.some((s) => s.id === id && s.term === term)) steps.push({ id, name: SRC[id], term, urls, parts: term ? [term] : [], ...extra });
  };
  // Explicit catalog selection: no account, no bulk automatic searches, only cleaned words.
  const loc = scrubbed.match(/^(?:the )?library of congress\s*[:–-]?\s+(.+)$/i);
  const pmc = scrubbed.match(/^(?:europe pmc|pubmed|biomedical research)\s*[:–-]?\s+(.+)$/i);
  if (loc) {
    const term = loc[1].trim().slice(0, 120);
    add("loc", term, [`https://www.loc.gov/search/?fo=json&c=8&q=${encodeURIComponent(term)}`]);
  }
  if (pmc) {
    const term = pmc[1].trim().slice(0, 120);
    add("europepmc", term, [`https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=8&query=${encodeURIComponent(term)}`]);
  }
  if (steps.length) return steps; // A named catalog takes precedence over identifiers.
  for (const span of identifierSpans(scrubbed)) {
    const t = span.text;
    if (span.kind === "dashed" && RIF.test(t)) add("jfk", t, JFK_RELEASES.map((r) => `https://www.archives.gov/files/research/jfk/releases/${r}/${t}.pdf`));
    else if (span.kind === "record" && /^CIA-RDP/i.test(t)) {
      add("cia", t.toUpperCase(), [`https://www.cia.gov/readingroom/docs/${t.toUpperCase()}.pdf`]);
      add("ia", t, [iaUrl(t)], { byId: true });
    } else if (span.kind === "isbn") {
      const d = t.replace(/^ISBN(?:-1[03])?:?\s*/i, "").replace(/[^\dXx]/g, "").toUpperCase();
      add("openlibrary", d, [`https://openlibrary.org/search.json?isbn=${d}&fields=key,title,author_name,ia,ebook_access,first_publish_year&limit=3`]);
    } else if (span.kind === "doi") add("crossref", t, [`https://api.crossref.org/works/${encodeURI(t)}`]);
    else if (span.kind === "arxiv") {
      const id = t.replace(/^arXiv:\s?/i, "");
      add("arxiv", id, [`https://export.arxiv.org/api/query?id_list=${id}`]);
    } else if (span.kind === "pub") {
      const ser = pubSeries(t);
      if (ser) add("armypubs", "", [`https://armypubs.army.mil/ProductMaps/PubForm/${ser.series}.aspx`], { number: ser.number });
      add("ia", t, [iaUrl(t)], { byId: true });
    } else if (span.kind === "patent") {
      const n = patentNumber(t);
      if (n) add("patents", `US${n}`, [`https://patents.google.com/patent/US${n}/en`]);
    } else if (span.kind === "usc") {
      const p = uscParts(t);
      if (p) add("govinfo", `${p.title} U.S.C. ${p.section}`, [`https://www.govinfo.gov/link/uscode/${p.title}/${p.section}?link-type=pdf`], { cite: p, what: "usc", parts: [p.title, p.section] });
    } else if (span.kind === "cfr") {
      const p = cfrParts(t);
      if (p) {
        const url = `https://www.govinfo.gov/link/cfr/${p.title}/${p.part}?${p.section ? `sectionnum=${p.section}&` : ""}year=mostrecent&link-type=pdf`;
        add("govinfo", `${p.title} CFR ${p.part}${p.section ? `.${p.section}` : ""}`, [url], { cite: p, what: "cfr", parts: [p.title, p.part, p.section].filter(Boolean) });
      }
    } else if (span.kind === "record" || span.kind === "dashed" || span.kind === "directive" || span.kind === "order" || span.kind === "law") {
      // A record number names one record; an order, directive or law number is also cited by many.
      const exact = span.kind === "record" || span.kind === "dashed";
      add("nara", t, [naraUrl(t)], { byId: exact });
      add("ia", t, [iaUrl(t)], { byId: exact });
    }
  }
  const filing = intent?.filing || parseFilingQuery(intent?.query || "");
  if (filing?.caseNumber && scrubbed.includes(filing.caseNumber)) {
    add("courtlistener", filing.caseNumber, [`https://www.courtlistener.com/?q=${encodeURIComponent(`"${filing.caseNumber}"`)}&type=r`]);
  }
  // A title that reads as a record, with or without a number: the archives' own catalogs.
  if (!steps.length && looksArchival(scrubbed)) {
    let title = scrubbed.replace(FORMAT_TAIL, "").trim();
    if (RECORD_NOUN_TAIL.test(title) && title.replace(RECORD_NOUN_TAIL, "").trim().split(/\s+/).length >= 2) title = title.replace(RECORD_NOUN_TAIL, "").trim();
    if (title.length >= 3) {
      add("nara", title, [naraUrl(title)]);
      add("ia", title, [iaUrl(title)]);
    }
  }
  return steps;
}

/** Every address the plan will ask, in order (for the shown == sent test and the disclosure). */
export function planUrls(steps) {
  return steps.flatMap((s) => s.urls);
}

/** "…": the plan in words, grouped by term. */
export function planWords(steps) {
  const byTerm = new Map();
  for (const s of steps) {
    const key = s.term;
    if (!byTerm.has(key)) byTerm.set(key, []);
    if (!byTerm.get(key).includes(s.name)) byTerm.get(key).push(s.name);
  }
  const list = (names) => (names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
  return [...byTerm.entries()].map(([term, names]) => (term ? `"${term}" to ${list(names)}` : `nothing you typed to ${list(names)} (its publication list is read)`));
}

// ---------- reading each source's answer (pure, for tests) ----------

function decodeHtml(text) {
  return String(text || "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

/** Catalog records are not files or verified evidence until read and checked. */
function locItemUrl(value) {
  let raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.startsWith("//")) raw = `https:${raw}`;
  raw = raw.replace(/^http:\/\//i, "https://");
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const item = /^\/item\/([A-Za-z0-9._-]+)\/?$/.exec(url.pathname);
  if ((host === "www.loc.gov" || host === "loc.gov") && item) return `https://www.loc.gov/item/${item[1]}/`;
  const lccn = /^\/([A-Za-z0-9._-]+)\/?$/.exec(url.pathname);
  if (host === "lccn.loc.gov" && lccn) return `https://www.loc.gov/item/${lccn[1]}/`;
  return null;
}

export function parseLoc(json) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(json?.results) ? json.results.slice(0, 8) : []) {
    if (typeof r.title !== "string" || !r.title.trim()) continue;
    const candidates = [r?.id, r?.url, ...(Array.isArray(r?.aka) ? r.aka : [])];
    let href = null;
    for (const candidate of candidates) {
      href = locItemUrl(candidate);
      if (href) break;
    }
    if (!href || seen.has(href)) continue;
    seen.add(href);
    out.push({ url: href, title: r.title.trim(), cls: "record", downloadable: false, note: "Catalog entry; check the item's rights and available formats." });
  }
  return out;
}

export function parseEuropePmc(json) {
  const out = [];
  for (const r of Array.isArray(json?.resultList?.result) ? json.resultList.result.slice(0, 8) : []) {
    const source = String(r?.source || "");
    const id = String(r?.id || "");
    if (!/^(?:MED|PMC|PPR|AGR|CBA|ETH|HIR|PAT|CTX|NBK)$/.test(source) || !/^[A-Za-z0-9._-]{1,64}$/.test(id) || typeof r.title !== "string" || !r.title.trim()) continue;
    out.push({ url: `https://europepmc.org/article/${source}/${id}`, title: r.title.trim(), cls: "record", downloadable: false, note: "Research citation; check the full text, date, study quality and access rights." });
  }
  return out;
}

export function parseIa(json) {
  const docs = json?.response?.docs || [];
  return docs.filter((d) => d.identifier).map((d) => ({ url: `https://archive.org/details/${d.identifier}`, title: String(Array.isArray(d.title) ? d.title[0] : d.title || d.identifier), cls: "file" }));
}

export function parseNara(json) {
  const hits = json?.body?.hits?.hits || [];
  const out = [];
  for (const h of hits) {
    const r = h?._source?.record;
    if (!r?.naId) continue;
    const title = String(r.title || `National Archives record ${r.naId}`);
    const pdf = (r.digitalObjects || []).find((o) => /pdf/i.test(String(o.objectType || "")) && /^https:\/\//.test(String(o.objectUrl || "")));
    if (pdf) out.push({ url: pdf.objectUrl, title, cls: "file", size: Number(pdf.objectFileSize) || null });
    const pages = (r.digitalObjects || []).length;
    out.push({ url: `https://catalog.archives.gov/id/${r.naId}`, title, cls: "record", downloadable: false, note: pages ? `${pages} scanned page${pages === 1 ? "" : "s"} in the catalog viewer` : null });
  }
  return out;
}

export function parseOpenLibrary(json) {
  const out = [];
  for (const d of json?.docs || []) {
    const by = Array.isArray(d.author_name) && d.author_name.length ? ` by ${d.author_name[0]}` : "";
    const title = `${d.title || "Book"}${by}`;
    if (d.ebook_access === "public" && Array.isArray(d.ia) && d.ia.length) out.push({ url: `https://archive.org/details/${d.ia[0]}`, title, cls: "file" });
    if (d.key) out.push({ url: `https://openlibrary.org${d.key}`, title, cls: "record", downloadable: false, note: d.ebook_access === "public" ? null : "catalog record; no free copy" });
  }
  return out;
}

export function parseCrossref(json, doi) {
  const m = json?.message;
  if (!m) return [];
  const title = Array.isArray(m.title) ? m.title[0] : m.title;
  const out = [];
  for (const l of m.link || []) {
    if (/pdf/i.test(String(l["content-type"] || "")) && /^https:\/\//.test(String(l.URL || ""))) out.push({ url: l.URL, title: String(title || doi), cls: "file" });
  }
  out.push({ url: `https://doi.org/${doi}`, title: String(title || doi), cls: "record" });
  return out;
}

export function parseArxiv(xml, id) {
  const entry = /<entry>([\s\S]*?)<\/entry>/.exec(String(xml || ""));
  if (!entry || !/<id>[^<]*arxiv\.org\/abs\//.test(entry[1])) return [];
  const title = decodeHtml((/<title>([\s\S]*?)<\/title>/.exec(entry[1]) || [])[1] || id);
  return [{ url: `https://arxiv.org/pdf/${id}`, title, cls: "file" }, { url: `https://arxiv.org/abs/${id}`, title, cls: "record" }];
}

export function parseCourtListener(html) {
  const out = [];
  const seen = new Set();
  const re = /<a href="(\/docket\/(\d+)\/[a-z0-9-]+\/)"\s+class="visitable">([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(String(html || "")))) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ url: `https://www.courtlistener.com${m[1]}`, title: decodeHtml(m[3]), cls: "record" });
  }
  return out;
}

export function armypubsDetailsHref(listHtml, number) {
  const want = number.replace(/\s+/g, " ").trim().toUpperCase();
  const re = /href="(Details\.aspx\?PUB_ID=\d+)"[^>]*>\s*([^<]+?)\s*<\/a>/g;
  let m;
  while ((m = re.exec(String(listHtml || "")))) if (m[2].replace(/\s+/g, " ").toUpperCase() === want) return m[1];
  return null;
}

export function armypubsPdf(detailsHtml, detailsUrl) {
  const m = /href=['"]([^'"]*\/epubs\/DR_pubs\/[^'"]+\.pdf)['"]/i.exec(String(detailsHtml || ""));
  if (!m) return null;
  const title = decodeHtml((/Pub\/Form Title\s*<\/td>\s*<td[^>]*>([^<]*)/i.exec(detailsHtml) || [])[1] || "");
  return { url: new URL(m[1], detailsUrl).toString(), title };
}

export function parsePatentPage(html) {
  const pdf = /<meta name="citation_pdf_url" content="([^"]+)"/.exec(String(html || ""));
  const title = /<meta name="DC\.title" content="([^"]+)"/.exec(String(html || ""));
  return { pdf: pdf ? pdf[1] : null, title: title ? decodeHtml(title[1]) : null };
}

// ---------- asking each source ----------

async function getText(fetchImpl, url, kind, limits = RECORD_LIMITS) {
  return guardedFetch({ fetchImpl, url, group: "records", kind, limits });
}

function parseJson(got) {
  try {
    return JSON.parse(got.text);
  } catch {
    return null;
  }
}

// A source that answers an app with a bot check (cia.gov "Access Denied", CourtListener "Human
// Verification") is never retried or worked around: its own address is shown to open in the browser.
function refused(got) {
  return /answered (?:202|401|403|405|429|503)\b/.test(String(got?.reason || "")) || (got?.ok && BOT_CHECK.test(String(got.text || "").slice(0, 4000)));
}

function blockedRow(step) {
  const url = step.urls[0];
  return { url, title: `${step.name}: "${step.term}" (the site asks for a human check)`, cls: /[?&]q=/.test(url) ? "search" : "record", downloadable: false, note: `${step.name.replace(/^the /, "")} refused an app request. Open it in the browser.` };
}

const BY_ID = new Set(["jfk", "cia", "openlibrary", "crossref", "arxiv", "courtlistener", "armypubs", "patents", "govinfo"]);

async function runStep(fetchImpl, step) {
  const byId = BY_ID.has(step.id) || Boolean(step.byId);
  const tag = (rows) => rows.map((r) => ({ ...r, source: step.id, sourceName: step.name, term: step.term, byId }));
  if (step.id === "jfk" || step.id === "cia" || step.id === "govinfo") {
    const heads = await Promise.all(step.urls.map((url) => guardedHead({ fetchImpl, url, group: "records", limits: HEAD_LIMITS })));
    const rows = [];
    heads.forEach((h, i) => {
      if (!h.ok || !/pdf|octet-stream/i.test(h.type)) return;
      const title = step.id === "jfk" ? `JFK Assassination Records, ${step.term} (${JFK_RELEASES[i].slice(0, 4)} release)`
        : step.id === "cia" ? `CIA reading room ${step.term}`
          : step.what === "usc" ? `${step.cite.title} U.S.C. § ${step.cite.section}, United States Code (govinfo)`
            : `${step.term}, Code of Federal Regulations (govinfo)`;
      rows.push({ url: h.finalUrl || step.urls[i], title, cls: "file", size: h.length, modified: h.modified });
    });
    if (!rows.length && step.id === "cia" && heads.some(refused)) return { ok: false, blocked: true, reason: heads[0]?.reason || "refused", results: tag([blockedRow(step)]) };
    return { ok: rows.length > 0, results: tag(rows), reason: rows.length ? null : heads.map((h) => h.reason).filter(Boolean)[0] || "not found" };
  }
  if (step.id === "armypubs") {
    const list = await getText(fetchImpl, step.urls[0], "html");
    if (!list.ok) return { ok: false, results: [], reason: list.reason };
    const href = armypubsDetailsHref(list.text, step.number);
    if (!href) return { ok: false, results: [], reason: `${step.number} is not on the current ${step.number.split(" ")[0]} list` };
    const detailsUrl = new URL(href, step.urls[0]).toString();
    const details = await getText(fetchImpl, detailsUrl, "html");
    const pdf = details.ok ? armypubsPdf(details.text, detailsUrl) : null;
    const title = `${step.number}${pdf?.title ? ` ${pdf.title}` : ""}`;
    const rows = [];
    if (pdf) rows.push({ url: pdf.url, title, cls: "file" });
    rows.push({ url: detailsUrl, title, cls: "record", downloadable: false });
    return { ok: true, results: tag(rows) };
  }
  if (step.id === "patents") {
    const got = await getText(fetchImpl, step.urls[0], "html");
    if (!got.ok) return { ok: false, results: [], reason: got.reason };
    const p = parsePatentPage(got.text);
    const title = `${step.term}${p.title ? ` ${p.title}` : ""}`;
    const rows = [];
    if (p.pdf && /^https:\/\//.test(p.pdf)) rows.push({ url: p.pdf, title, cls: "file" });
    rows.push({ url: got.finalUrl || step.urls[0], title, cls: "record" });
    return { ok: true, results: tag(rows) };
  }
  const kind = step.id === "arxiv" ? "xml" : step.id === "courtlistener" ? "html" : "json";
  const got = await getText(fetchImpl, step.urls[0], kind, step.id === "loc" ? LOC_LIMITS : RECORD_LIMITS);
  if (refused(got)) return { ok: false, blocked: true, results: tag([blockedRow(step)]), reason: got.reason || "The site asked for a human check." };
  if (!got.ok) return { ok: false, results: [], reason: got.reason };
  const data = kind === "json" ? parseJson(got) : got.text;
  if (kind === "json" && !data) return { ok: false, results: [], reason: "The answer was not readable." };
  const rows = step.id === "ia" ? parseIa(data) : step.id === "nara" ? parseNara(data) : step.id === "openlibrary" ? parseOpenLibrary(data)
    : step.id === "crossref" ? parseCrossref(data, step.term) : step.id === "arxiv" ? parseArxiv(data, step.term)
      : step.id === "loc" ? parseLoc(data) : step.id === "europepmc" ? parseEuropePmc(data) : parseCourtListener(data);
  return { ok: rows.length > 0, results: tag(rows), reason: rows.length ? null : "No records." };
}

/** Ask every planned source at once. -> { results, tried: [{ source, term, ok, reason }] } */
export async function askRecordSources({ fetchImpl, steps }) {
  const outs = await Promise.all(steps.map((s) => runStep(fetchImpl, s).catch(() => ({ ok: false, results: [], reason: "I couldn't reach the site." }))));
  const results = [];
  const tried = [];
  outs.forEach((o, i) => {
    results.push(...o.results);
    tried.push({ source: steps[i].name, term: steps[i].term, ok: Boolean(o.ok), blocked: Boolean(o.blocked), reason: o.reason || null });
  });
  return { results, tried };
}
