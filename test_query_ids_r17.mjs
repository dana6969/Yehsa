// R17 (Dana, Dec 1): "Download 104-10414-10124" was sent as "104-- pdf". Identifiers are detected by
// structure (and check digits where the scheme has them) and held whole before privacy scrubbing;
// real sensitive data is still removed. What Ask shows is byte-identical to what is sent.
// The identifiers below were each checked live on 2026-12-01 (eval/fixtures/r17/identifiers.json
// records the address and what it showed). None is the 104-10414-10124 example.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "fs";
import { identifierSpans, isbnValid, issnValid, luhnValid, scrubbedQuery } from "./symbolic/docs/doc_ids.js";
import { outboundQuery } from "./symbolic/web/sources.js";
import { webQuery } from "./symbolic/web/web_search.js";
import { documentIntent, documentQuery, docSearchNotice, findDocuments } from "./symbolic/docs/doc_find.js";
import { planUrls, sourcePlan } from "./symbolic/docs/doc_sources.js";

const REAL = JSON.parse(fs.readFileSync("eval/fixtures/r17/identifiers.json", "utf8")).identifiers;

test("each real identifier survives every outgoing path whole", () => {
  assert.ok(REAL.length >= 15);
  for (const { id, sourceUrl } of REAL) {
    assert.ok(/^https:\/\//.test(sourceUrl), id);
    assert.notEqual(id, "104-10414-10124");
    for (const typed of [`Download ${id}`, `please fetch ${id} for me`, `find the record ${id}`]) {
      const intent = documentIntent(typed);
      assert.ok(intent, typed);
      assert.ok(documentQuery(intent).includes(id), `${typed} -> ${documentQuery(intent)}`);
    }
    assert.ok(outboundQuery(`what is ${id}`).includes(id), `outbound: ${id} -> ${outboundQuery(`what is ${id}`)}`);
    assert.ok(webQuery(`tell me about ${id}`).query.includes(id), `web: ${id}`);
  }
});

test("Dana's report: a record number is never cut to its first group", () => {
  const intent = documentIntent("Download 104-10059-10235");
  assert.equal(documentQuery(intent), "104-10059-10235 pdf");
  assert.equal(outboundQuery("104-10059-10235"), "104-10059-10235");
});

test("check digits decide ISBN / ISSN; a wrong check digit is not treated as an ISBN", () => {
  assert.equal(isbnValid("0-8044-2957-X"), true);
  assert.equal(isbnValid("978-0-14-044913-6"), true);
  assert.equal(isbnValid("978-0-14-044913-7"), false);
  assert.equal(isbnValid("0-8044-2957-1"), false);
  assert.equal(issnValid("0028-0836"), true);
  assert.equal(issnValid("0028-0837"), false);
  assert.ok(!identifierSpans("ISBN 978-0-14-044913-7").some((s) => s.kind === "isbn"));
  assert.equal(luhnValid("4111 1111 1111 1111"), true);
});

// Real PII formats (not real people): these must still be removed.
const PII = [
  ["download the report my ssn is 123-45-6789", "123-45-6789"],
  ["find the Havana Station file call me at 555-201-3344", "555-201-3344"],
  ["download the Havana Station file, my number is (207) 555-0143", "555-0143"],
  ["download records card 4111 1111 1111 1111", "4111"],
  ["download FM 3-05.70 and email it to jane.doe@example.com", "jane.doe@example.com"],
  ["download the deed for 12 Elm Street", "12 Elm"],
  ["download the survey of 44.80123, -68.77812", "44.80123"],
  ["download the zoning report zip 04401", "04401"],
  ["download records for account 4000 0566 5566 5556", "5556"],
  ["download the Havana Station file, my name is Jane Q Public", "Jane"],
  ["download the Tokyo Station report. I live at 12 Elm Street", "Elm"]
];

test("sensitive data is still scrubbed, with cue words deciding lookalikes", () => {
  for (const [typed, secret] of PII) {
    const intent = documentIntent(typed);
    const sent = intent ? documentQuery(intent) : outboundQuery(typed);
    assert.ok(!sent.includes(secret), `${typed} -> ${sent}`);
  }
  // A record-number shape right after "my number is" is still a phone number.
  assert.ok(!scrubbedQuery("my number is 207-555-0143").includes("555"));
  // A dashed 3-2-4 group is an SSN shape even after a record word.
  assert.ok(!scrubbedQuery("report no. 123-45-6789").includes("6789"));
  // The other identifiers in the same request stay.
  assert.equal(scrubbedQuery("FM 3-05.70 call me at 555-201-3344"), "FM 3-05.70 call me at");
  // A run-on disclosure is cut from a document command, cue words included; the docket stays whole.
  assert.equal(documentQuery(documentIntent("download case 1:20-cv-03010 my ssn is 123-45-6789")), "case 1:20-cv-03010 pdf");
  assert.equal(documentQuery(documentIntent("download the Tonkin Gulf Resolution my phone number is 207 555 0143")), "Tonkin Gulf Resolution pdf");
});

test("what Ask shows is byte-identical to every request that is built", async () => {
  const typed = ["Download 104-10059-10235", "Download Havana Station", "find the Maine hunting regulations PDF", "Download U.S. Patent No. 4,405,829", "Download 5 U.S.C. § 552(b)(1)", "Download Lewis and Clark journals", "Download ATP 3-50.21", "download ISBN 0-8044-2957-X"];
  for (const t of typed) {
    const intent = documentIntent(t);
    const notice = docSearchNotice(intent);
    const web = /"([^"]*)" (?:to a web search|leave this phone)\./.exec(notice)[1];
    const steps = sourcePlan(intent);
    const planned = new Set(planUrls(steps));
    for (const s of steps) if (s.term) assert.ok(notice.includes(`"${s.term}" to `), `${t}: ${s.term} not shown`);
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(String(url));
      return new Response("<html><body>no results</body></html>", { status: 200, headers: { "content-type": "text/html" } });
    };
    const found = await findDocuments({ fetchImpl, intent });
    assert.ok(urls.length >= 1, t);
    for (const u of urls) {
      const host = new URL(u).hostname;
      if (host === "html.duckduckgo.com" || host === "www.bing.com") {
        assert.equal(new URL(u).searchParams.get("q"), web, `${t}: sent ${u} shown ${web}`);
        continue;
      }
      // Every other request is one the plan named, carrying only its shown term.
      assert.ok(planned.has(u), `${t}: unplanned request ${u}`);
      const step = steps.find((s) => s.urls.includes(u));
      const plain = decodeURIComponent(u.replace(/\+/g, " "));
      for (const part of step.parts) assert.ok(plain.includes(part) && step.term.includes(part), `${t}: ${u} lacks ${part}`);
      // Nothing typed beyond the shown term: every digit run in the address is part of the term or fixed.
      const typedDigits = (t.match(/\d+/g) || []).filter((d) => plain.includes(d));
      for (const d of typedDigits) assert.ok(step.term.replace(/[^\d]/g, " ").split(/\s+/).some((x) => x.includes(d)) || step.term.replace(/\D/g, "").includes(d), `${t}: ${d} sent but not shown`);
    }
    for (const u of planned) assert.ok(urls.includes(u), `${t}: planned ${u} was not asked`);
    assert.equal(found.sent || documentQuery(intent), web, t);
  }
});
