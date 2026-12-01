// Document / court-filing search: case numbers, docket numbers, party names, court, and filing
// dates must stay whole through query parsing, search, ranking, Library Find, and result labels.
// Regression: "2:23-cv-01234" was cut to "2:23-cv-" (zip-code strip) and "ECF No. 45" / "Smith v. Jones"
// / "U.S. District Court" / "S.D.N.Y." were cut at the abbreviation period.
import assert from "node:assert/strict";
import test from "node:test";
import { outboundQuery, queryAllowed } from "./symbolic/web/sources.js";
import { webQuery } from "./symbolic/web/web_search.js";
import { queryTokens, textHasToken, searchPassages } from "./symbolic/book_search.js";
import { documentIntent, findDocuments, rankDocResults } from "./symbolic/docs/doc_find.js";
import {
  capQuery,
  describeFilingMatch,
  filingNotFoundMessage,
  hasFilingIdentifier,
  matchFiling,
  normalizeCaseNumber,
  normalizeDate,
  parseFilingQuery
} from "./symbolic/docs/filing_query.js";
import { findPages } from "./symbolic/library/reader_prefs.js";
import { questionGroups } from "./symbolic/web/answer_builder.js";

const FULL = "search for Smith v. Jones, 2:23-cv-01234, ECF No. 45, filed March 12, 2023, S.D.N.Y.";
const COMPLAINT = "find the complaint in Smith v. Jones, No. 2:23-cv-01234 (S.D.N.Y. Mar. 12, 2023), ECF No. 45";

test("outboundQuery keeps case numbers, dockets, parties, courts and dates (does not truncate them)", () => {
  assert.equal(outboundQuery("look up 2:23-cv-01234"), "2:23-cv-01234");
  assert.equal(outboundQuery("find case 2:23-cv-01234"), "find case 2:23-cv-01234");
  assert.equal(outboundQuery("look up docket 1:21-cr-00028"), "docket 1:21-cr-00028");
  assert.equal(outboundQuery("find 1:20-cv-03037/DE"), "find 1:20-cv-03037/DE");
  assert.equal(outboundQuery("find filing 3:19-cv-01743-HZ"), "find filing 3:19-cv-01743-HZ");
  assert.equal(outboundQuery("look up 5:18-cv-01234-JGB-KK"), "5:18-cv-01234-JGB-KK");
  assert.equal(outboundQuery("search ECF No. 45"), "search ECF No. 45");
  assert.match(outboundQuery("find ECF No. 45 in 2:23-cv-01234"), /ECF No\. 45/);
  assert.match(outboundQuery("find ECF No. 45 in 2:23-cv-01234"), /2:23-cv-01234/);
  const sent = outboundQuery(FULL);
  assert.match(sent, /2:23-cv-01234/);
  assert.match(sent, /ECF No\. 45/);
  assert.match(sent, /Smith v\. Jones/);
  assert.match(sent, /S\.D\.N\.Y/);
  assert.match(sent, /March 12, 2023/);
  const long = outboundQuery(COMPLAINT);
  assert.match(long, /2:23-cv-01234/);
  assert.match(long, /ECF No\. 45/);
  assert.match(long, /Smith v\. Jones/);
  assert.match(long, /S\.D\.N\.Y/);
  const dated = outboundQuery("download the motion in United States v. Smith, 1:21-cr-00234, ECF No. 12, filed 1/15/2022");
  assert.match(dated, /1:21-cr-00234/);
  assert.match(dated, /United States v\. Smith/);
  assert.match(dated, /ECF No\. 12/);
  assert.match(dated, /1\/15\/2022/);
  const court = outboundQuery("look up U.S. District Court for the Southern District of New York 1:23-cv-04567");
  assert.match(court, /U\.S\. District Court for the Southern District of New York/);
  assert.match(court, /1:23-cv-04567/);
});

test("outboundQuery still strips personal numbers, addresses and emails", () => {
  assert.equal(outboundQuery("what is a moose? my number is 207-555-1212 and I am at 44.55123, -69.63456 zip 04901"), "a moose");
  assert.equal(outboundQuery("look up how to purify water, I am at 12 Main Street"), "how to purify water");
  assert.doesNotMatch(outboundQuery("email me at dana@example.com about Lyme disease"), /@|dana/);
  assert.equal(outboundQuery("x".repeat(500)).length <= 100, true);
  const mixed = outboundQuery("find 2:23-cv-01234 and my number is 207-555-1212 zip 04901");
  assert.match(mixed, /2:23-cv-01234/);
  assert.doesNotMatch(mixed, /207-555-1212|04901/);
});

test("queryAllowed accepts a case number alone", () => {
  assert.equal(queryAllowed("2:23-cv-01234").ok, true);
  assert.equal(queryAllowed("").ok, false);
  assert.equal(queryAllowed("moose").ok, true);
});

test("parseFilingQuery pulls party names, court, case number, docket and filing date", () => {
  const p = parseFilingQuery(FULL);
  assert.equal(p.caseNumber, "2:23-cv-01234");
  assert.match(p.docket, /ECF No\. 45/);
  assert.equal(p.parties, "Smith v. Jones");
  assert.match(p.court, /S\.D\.N\.Y/);
  assert.equal(p.filed, "March 12, 2023");
  const c = parseFilingQuery(COMPLAINT);
  assert.equal(c.caseNumber, "2:23-cv-01234");
  assert.match(c.docket, /ECF No\. 45/);
  assert.equal(c.parties, "Smith v. Jones");
  assert.ok(hasFilingIdentifier("look up 2:23-cv-01234"));
  assert.equal(hasFilingIdentifier("find the Maine hunting regulations PDF"), false);
  assert.equal(normalizeCaseNumber("2:23-cv-01234"), normalizeCaseNumber("2:23-cv-1234"));
  assert.equal(normalizeDate("March 12, 2023"), "2023-03-12");
  assert.equal(normalizeDate("Mar. 12, 2023"), "2023-03-12");
  assert.equal(normalizeDate("1/15/2022"), "2022-01-15");
});

test("matchFiling only says exact when every requested field is in the result; partial names the fields", () => {
  const wanted = parseFilingQuery(FULL);
  const exactHay = "Smith v. Jones, No. 2:23-cv-01234 (S.D.N.Y. Mar. 12, 2023), ECF No. 45, motion to dismiss";
  const exact = matchFiling(wanted, exactHay);
  assert.equal(exact.exact, true);
  assert.equal(exact.partial, false);
  assert.match(describeFilingMatch(exact, wanted), /Exact match/);
  assert.match(describeFilingMatch(exact, wanted), /2:23-cv-01234/);

  const partialHay = "Smith v. Jones, 2:23-cv-01234, complaint";
  const partial = matchFiling(wanted, partialHay);
  assert.equal(partial.exact, false);
  assert.equal(partial.partial, true);
  assert.deepEqual(partial.matched.sort(), ["caseNumber", "parties"].sort());
  assert.ok(partial.missing.includes("docket"));
  assert.ok(partial.missing.includes("court") || partial.missing.includes("filed"));
  const label = describeFilingMatch(partial, wanted);
  assert.match(label, /Partial match/);
  assert.match(label, /case number/);
  assert.doesNotMatch(label, /Exact match/);

  const other = matchFiling(wanted, "The Encyclopedia of World Religions, Volume 2");
  assert.equal(other.none, true);
  assert.equal(other.exact, false);
  assert.match(describeFilingMatch(other, wanted), /Not the requested filing/);
  assert.match(filingNotFoundMessage(wanted), /2:23-cv-01234/);
  assert.match(filingNotFoundMessage(wanted), /did not find that filing/);
});

test("documentIntent treats a case or docket lookup as a document search and keeps the number", () => {
  const a = documentIntent("look up 2:23-cv-01234");
  assert.ok(a);
  assert.equal(a.query, "2:23-cv-01234");
  assert.equal(a.filing.caseNumber, "2:23-cv-01234");
  const b = documentIntent("find ECF No. 45 in 2:23-cv-01234");
  assert.ok(b);
  assert.match(b.query, /2:23-cv-01234/);
  assert.match(b.query, /ECF No\. 45/);
  assert.deepEqual(documentIntent("download FM 21-76"), { query: "FM 21-76", format: "any" });
  assert.equal(documentIntent("how do I purify water"), null);
});

test("queryTokens and questionGroups keep a case number as one token, offline", () => {
  const tokens = queryTokens("what does 2:23-cv-01234 say about ECF No. 45");
  assert.ok(tokens.includes("2:23-cv-01234"), tokens.join(","));
  assert.ok(tokens.some((t) => /ecf no\.? 45/i.test(t)), tokens.join(","));
  assert.equal(textHasToken("The motion in Smith v. Jones, 2:23-cv-01234, ECF No. 45 was granted.", "2:23-cv-01234"), true);
  assert.equal(textHasToken("Unrelated survival notes about water and fire.", "2:23-cv-01234"), false);
  const groups = questionGroups("find 2:23-cv-01234");
  assert.ok(groups.some((g) => g.some((t) => t.includes("2:23-cv-01234"))), JSON.stringify(groups));
});

test("Library Find keeps hyphens, colons and slashes and reports when a filing is not in the book", () => {
  const pages = [
    "Chapter 1. Water from a stream.",
    "The docket in Smith v. Jones, No. 2:23-cv-01234 (S.D.N.Y.), ECF No. 45, was entered on March 12, 2023.",
    "See also 1:20-cv-03037/DE for a related case."
  ];
  assert.deepEqual(findPages(pages, "2:23-cv-01234"), [2]);
  assert.deepEqual(findPages(pages, "ECF No. 45"), [2]);
  assert.deepEqual(findPages(pages, "1:20-cv-03037/DE"), [3]);
  assert.deepEqual(findPages(pages, "5:18-cv-01234-JGB-KK"), []);
  assert.deepEqual(findPages(pages, "gamma"), []);
  // typography: en-dash in the book still matches a hyphen in the query
  const dashes = ["Case 2:23–cv–01234 on this page."];
  assert.deepEqual(findPages(dashes, "2:23-cv-01234"), [1]);
  assert.match(filingNotFoundMessage("2:23-cv-01234", { where: "book" }), /not in this book/i);
});

test("offline passage search finds a case number in a downloaded document and not a near miss", () => {
  const passages = [
    { symbol: "motion", title: "Motion to dismiss", context: "Smith v. Jones, No. 2:23-cv-01234, ECF No. 45, filed March 12, 2023.", source: "book" },
    { symbol: "water", title: "Purify water", context: "Boil water for one minute at sea level.", source: "survival" }
  ];
  const hits = searchPassages(passages, "2:23-cv-01234", 8);
  assert.equal(hits[0].symbol, "motion");
  assert.ok(!hits.some((h) => h.symbol === "water") || hits[0].symbol === "motion");
  assert.equal(searchPassages(passages, "9:99-cv-99999", 8).length, 0);
});

test("findDocuments labels exact and partial filing matches and says when the filing is not found", async () => {
  const ddgLink = (url) => `//duckduckgo.com/l/?uddg=${encodeURIComponent(url)}&amp;rut=abc`;
  const items = [
    ["https://court.example.gov/2-23-cv-01234.pdf", "Smith v. Jones, No. 2:23-cv-01234 (S.D.N.Y. Mar. 12, 2023), ECF No. 45"],
    ["https://other.example.gov/unrelated.pdf", "The Encyclopedia of World Religions, Volume 2"]
  ];
  const html = `<html><body>${items.map(([url, title]) => `<div class="result"><h2><a rel="nofollow" class="result__a" href="${ddgLink(url)}">${title}</a></h2><a class="result__snippet" href="${ddgLink(url)}">snippet</a></div>`).join("\n")}</body></html>`;
  const fetchImpl = async (url, init = {}) => {
    if (/duckduckgo/.test(url)) return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    if ((init.method || "GET") === "HEAD") {
      return new Response(null, { status: 200, headers: { "content-type": "application/pdf", "content-length": "2048" } });
    }
    return new Response("not found", { status: 404 });
  };
  const found = await findDocuments({ fetchImpl, intent: documentIntent("look up Smith v. Jones, 2:23-cv-01234, ECF No. 45, filed March 12, 2023, S.D.N.Y.") });
  assert.equal(found.ok, true);
  assert.match(found.sent, /2:23-cv-01234/);
  assert.match(found.sent, /ECF No\. 45/);
  assert.equal(found.candidates.length, 1);
  assert.equal(found.candidates[0].filingMatch.exact, true);
  assert.match(found.candidates[0].matchLabel, /Exact match/);
  assert.doesNotMatch(found.candidates[0].title, /World Religions/);

  const missHtml = `<html><body><div class="result"><h2><a rel="nofollow" class="result__a" href="${ddgLink("https://other.example.gov/unrelated.pdf")}">The Encyclopedia of World Religions</a></h2></div></body></html>`;
  const missFetch = async (url, init = {}) => {
    if (/duckduckgo/.test(url)) return new Response(missHtml, { status: 200, headers: { "content-type": "text/html" } });
    if ((init.method || "GET") === "HEAD") return new Response(null, { status: 200, headers: { "content-type": "application/pdf", "content-length": "1024" } });
    return new Response("not found", { status: 404 });
  };
  const missed = await findDocuments({ fetchImpl: missFetch, intent: documentIntent("look up 2:23-cv-01234") });
  assert.equal(missed.ok, false);
  assert.match(missed.reason, /2:23-cv-01234/);
  assert.match(missed.reason, /did not find that filing/);
  assert.equal((missed.candidates || []).length, 0);
});

test("webQuery and capQuery do not cut a case number to make the string shorter", () => {
  const q = webQuery("I need 2:23-cv-01234, ECF No. 45");
  assert.match(q.query, /2:23-cv-01234/);
  assert.match(q.query, /ECF No\. 45/);
  const long = `${"party names ".repeat(8)}2:23-cv-01234 ECF No. 45 filed March 12, 2023 S.D.N.Y.`;
  const capped = capQuery(long, { base: 100, filing: 180 });
  assert.match(capped, /2:23-cv-01234/);
  assert.match(capped, /ECF No\. 45/);
  assert.ok(capped.length <= 200);
});

test("rankDocResults does not split a case number on the colon or hyphen", () => {
  const ranked = rankDocResults([
    { url: "https://court.example.gov/case.pdf", title: "Smith v. Jones, 2:23-cv-01234, ECF No. 45", snippet: "" },
    { url: "https://other.example.gov/world.pdf", title: "The Encyclopedia of World Religions", snippet: "" }
  ], "2:23-cv-01234");
  assert.equal(ranked[0].title.includes("2:23-cv-01234"), true);
});
