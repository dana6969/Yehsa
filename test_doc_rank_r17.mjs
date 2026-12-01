// R17: rank actual documents above search-result pages, original records above mirrors and
// summaries; label search pages and never save one as a document. Real fetched fixtures only:
// eval/fixtures/r17/search/*.json (DuckDuckGo results, 2026-12-01) and r17/pages (see SOURCES.json).
import assert from "node:assert/strict";
import test from "node:test";
import fs from "fs";
import { candidateLine, downloadDocument, isSearchPage, looksLikeResultsPage, pageClass, rankDocResults, wikiFileUrl } from "./symbolic/docs/doc_find.js";

const DIR = "eval/fixtures/r17/search";
const FIX = fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8")));
const asked = (fx) => fx.query.replace(/ pdf$/, "");

test("fixtures are real fetched results with their query, engine and time", () => {
  assert.ok(FIX.length >= 6);
  for (const fx of FIX) {
    assert.ok(fx.query && fx.engine && /^2026-12-01T/.test(fx.fetchedAt), fx.query);
    assert.ok(fx.results.length >= 5, fx.query);
  }
});

test("a search-results page is labeled, ranked below every file and record, and never downloadable", async () => {
  let seen = 0;
  for (const fx of FIX) {
    const ranked = rankDocResults(fx.results, asked(fx));
    const firstSearch = ranked.findIndex((r) => r.pageClass === "search");
    if (firstSearch < 0) continue;
    seen += 1;
    const later = ranked.slice(firstSearch + 1);
    assert.ok(!later.some((r) => r.pageClass === "file" || r.pageClass === "record"), fx.query);
    const row = ranked[firstSearch];
    assert.match(candidateLine({ ...row, format: "page", downloadable: false }), /Search results page, not a document/);
    let fetched = false;
    const got = await downloadDocument({ fetchImpl: async () => { fetched = true; throw new Error("no"); }, candidate: { ...row, format: "page" } });
    assert.equal(got.ok, false);
    assert.match(got.reason, /search-results page/);
    assert.equal(fetched, false, "nothing is fetched for a search page");
  }
  assert.ok(seen >= 1, "the Northwoods fixture holds the CIA reading-room search page");
});

test("original records first: the agency's own file outranks mirrors and the encyclopedia summary", () => {
  const nw = FIX.find((f) => /Northwoods/i.test(f.query));
  const ranked = rankDocResults(nw.results, asked(nw));
  const idx = (re) => ranked.findIndex((r) => re.test(r.url));
  assert.ok(idx(/archives\.gov/) < idx(/theblackvault\.com/));
  assert.ok(idx(/archives\.gov/) < idx(/thedossier\.info/));
  assert.ok(idx(/wikipedia\.org\/wiki\/Operation/) > idx(/thedossier\.info/), "a summary article ranks below every copy of the record");
  assert.equal(pageClass("https://en.wikipedia.org/wiki/Operation_Northwoods"), "summary");
  const eo = FIX.find((f) => /12333/.test(f.query));
  const eoRanked = rankDocResults(eo.results, asked(eo));
  const files = eoRanked.filter((r) => r.pageClass === "file");
  assert.ok(files[0].original === 1, files[0].url);
  assert.ok(eoRanked.findIndex((r) => /myattorneyusa/.test(r.url)) > eoRanked.findIndex((r) => /cia\.gov\/readingroom\/docs/.test(r.url)));
});

test("a wiki File: page is resolved to its file; an index page is not a file", () => {
  assert.equal(wikiFileUrl("https://commons.m.wikimedia.org/wiki/File:Church_Committee_Report_Book_III.pdf"), "https://commons.wikimedia.org/wiki/Special:FilePath/Church_Committee_Report_Book_III.pdf");
  assert.equal(pageClass("https://commons.wikimedia.org/wiki/File:Weather_Underground_(Weathermen)_1a.pdf"), "filepage");
  assert.equal(wikiFileUrl("https://en.wikisource.org/wiki/Index:Project_Blue_Book,_complete_status_reports.pdf"), null);
});

test("search pages by address and by content (real fetched pages)", () => {
  assert.equal(isSearchPage("https://www.cia.gov/readingroom/search/site/operation%20northwood"), true);
  assert.equal(isSearchPage("https://vault.fbi.gov/search?SearchableText=weather+underground"), true);
  assert.equal(isSearchPage("https://www.archives.gov/milestone-documents/tonkin-gulf-resolution"), false);
  assert.equal(isSearchPage("https://vault.fbi.gov/Project%20Blue%20Book%20%28UFO%29%20"), false);
  const page = (n) => fs.readFileSync(`eval/fixtures/r17/pages/${n}`, "utf8");
  assert.equal(looksLikeResultsPage(page("fbi_vault_search.html")), true);
  assert.equal(looksLikeResultsPage(page("nara_eo12333_record.html")), false);
  assert.equal(looksLikeResultsPage(page("nara_tonkin_record.html")), false);
});

test("a downloaded page that turns out to be a results list is not kept", async () => {
  const html = fs.readFileSync("eval/fixtures/r17/pages/fbi_vault_search.html");
  // The real page's bytes, served for an address that does not look like a search.
  const fetchImpl = async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } });
  const got = await downloadDocument({ fetchImpl, candidate: { url: "https://vault.fbi.gov/weather-underground-index", format: "page", title: "Weather Underground" } });
  assert.equal(got.ok, false);
  assert.match(got.reason, /list of search results/);
});
