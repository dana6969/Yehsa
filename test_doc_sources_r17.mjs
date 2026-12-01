// R17b: original-record sources before general web search, replayed from real recorded responses
// (eval/fixtures/r17/sources, fetched 2026-12-01). Offline and deterministic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { documentIntent, docSearchNotice, documentQuery, downloadDocument, findDocuments } from "./symbolic/docs/doc_find.js";
import {
  armypubsDetailsHref, looksArchival, parseCourtListener, parsePatentPage, planUrls, sourcePlan
} from "./symbolic/docs/doc_sources.js";

const DIR = new URL("./eval/fixtures/r17/sources/", import.meta.url);
const LOG = JSON.parse(readFileSync(new URL("requests.json", DIR), "utf8"));
const LIVE = JSON.parse(readFileSync(new URL("live_results.json", DIR), "utf8"));
const body = (rel) => gunzipSync(readFileSync(new URL(rel, DIR)));

function replay() {
  const byKey = new Map();
  for (const e of LOG) if (!byKey.has(`${e.method} ${e.url}`)) byKey.set(`${e.method} ${e.url}`, e);
  const calls = [];
  const misses = [];
  const fetchImpl = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.push({ method, url: String(url) });
    const e = byKey.get(`${method} ${url}`);
    if (!e) {
      misses.push(`${method} ${url}`);
      throw new TypeError("network request failed");
    }
    // A request that failed live (DNS, TLS, reset) fails the same way here.
    if (e.error) throw new TypeError(`network: ${e.error}`);
    // A response that took longer live than the app waits (6 s for a HEAD) was a timeout there.
    if (method === "HEAD" && e.ms >= 6000) throw new TypeError("timeout");
    return new Response(e.body ? body(e.body) : null, { status: e.status, headers: e.headers });
  };
  return { fetchImpl, calls, misses };
}

const RECORD_HOSTS = /(?:archives\.gov|cia\.gov|archive\.org|openlibrary\.org|crossref\.org|arxiv\.org|courtlistener\.com|armypubs\.army\.mil|patents\.google\.com|govinfo\.gov)$/;

test("each recorded command replays to exactly what the app listed live", async () => {
  for (const live of LIVE) {
    const r = replay();
    const intent = documentIntent(live.typed);
    const found = await findDocuments({ fetchImpl: r.fetchImpl, intent });
    assert.deepEqual(r.misses, [], `${live.typed}: request not in the recording`);
    assert.deepEqual(found.candidates.map((c) => c.url), live.candidates.map((c) => c.url), live.typed);
    assert.equal(docSearchNotice(intent), live.notice, live.typed);
    // Consent: finding never downloads a file; files are only asked what they are (HEAD).
    assert.ok(!r.calls.some((c) => c.method === "GET" && /\.pdf$/i.test(new URL(c.url).pathname)), `${live.typed}: a PDF was downloaded before a tap`);
  }
});

test("shown == sent: every record-source request is a planned address carrying only its shown term", async () => {
  for (const live of LIVE) {
    const r = replay();
    const intent = documentIntent(live.typed);
    const steps = sourcePlan(intent);
    const planned = new Set(planUrls(steps));
    const notice = docSearchNotice(intent);
    for (const s of steps) if (s.term) assert.ok(notice.includes(`"${s.term}" to ${s.name}`) || notice.includes(`"${s.term}" to `), `${live.typed}: ${s.term}`);
    await findDocuments({ fetchImpl: r.fetchImpl, intent });
    const gets = r.calls.filter((c) => c.method === "GET");
    for (const c of gets) {
      const u = new URL(c.url);
      if (u.hostname === "html.duckduckgo.com" || u.hostname === "www.bing.com") {
        assert.equal(u.searchParams.get("q"), documentQuery(intent), live.typed);
      } else if (planned.has(c.url)) {
        const step = steps.find((s) => s.urls.includes(c.url));
        const plain = decodeURIComponent(c.url.replace(/\+/g, " "));
        for (const part of step.parts) assert.ok(plain.includes(part), `${c.url} lacks ${part}`);
      } else {
        // Follow-up hops carry nothing typed: an archive.org item's file list, an Army
        // publication's details page (by its PUB_ID).
        assert.match(c.url, /^https:\/\/(?:archive\.org\/metadata\/|armypubs\.army\.mil\/ProductMaps\/PubForm\/Details\.aspx\?PUB_ID=\d+$)/, `${live.typed}: unplanned GET ${c.url}`);
      }
    }
    for (const u of planned) assert.ok(r.calls.some((c) => c.url === u), `${live.typed}: planned ${u} not asked`);
  }
});

const pick = (typed) => LIVE.find((l) => l.typed === typed);
async function run(typed) {
  const r = replay();
  const found = await findDocuments({ fetchImpl: r.fetchImpl, intent: documentIntent(typed) });
  return { found, calls: r.calls };
}

test("original records come first, by identifier", async () => {
  const cases = [
    ["Download 104-10414-10124", /^https:\/\/www\.archives\.gov\/files\/research\/jfk\/releases\/2025\/0318\/104-10414-10124\.pdf$/, "jfk"],
    ["download CIA-RDP89B01330R000400610010-6", /^https:\/\/www\.cia\.gov\/readingroom\/docs\/CIA-RDP89B01330R000400610010-6\.pdf$/, "cia"],
    ["download arXiv:1706.03762", /^https:\/\/arxiv\.org\/pdf\/1706\.03762$/, "arxiv"],
    ["download ATP 3-50.21", /^https:\/\/armypubs\.army\.mil\/epubs\/DR_pubs\/.+ATP%203-50x21.+\.pdf$/, "armypubs"],
    ["download U.S. Patent No. 4,405,829", /^https:\/\/patentimages\.storage\.googleapis\.com\/.+\/US4405829\.pdf$/, "patents"],
    ["download 5 U.S.C. § 552", /^https:\/\/www\.govinfo\.gov\/content\/pkg\/USCODE-\d{4}-title5\/pdf\/.+sec552\.pdf$/, "govinfo"],
    ["download 36 CFR 1250.2", /^https:\/\/www\.govinfo\.gov\/content\/pkg\/CFR-\d{4}-title36-vol3\/pdf\/.+sec1250-2\.pdf$/, "govinfo"],
    ["get 10.1038/nphys1170", /^https:\/\/doi\.org\/10\.1038\/nphys1170$/, "crossref"],
    ["download ISBN 978-0-14-044913-6", /^https:\/\/(?:archive\.org|openlibrary\.org)\//, "openlibrary"]
  ];
  for (const [typed, url, source] of cases) {
    const { found } = await run(typed);
    assert.ok(found.ok, typed);
    assert.equal(found.candidates[0].source, source, `${typed}: first is ${found.candidates[0].url}`);
    assert.match(found.candidates[0].url, url, typed);
    assert.match(found.candidates[0].line, /from /, typed);
  }
  // The RIF's original (archives.gov) is above the Wikimedia copy of the same file.
  const rif = (await run("Download 104-10414-10124")).found.candidates;
  assert.ok(rif.findIndex((c) => /archives\.gov/.test(c.url)) < rif.findIndex((c) => /wikimedia\.org/.test(c.url)));
});

test("an archival title asks the National Archives and the Internet Archive before the web", async () => {
  const typed = "Download the Mexico City Station file";
  const notice = docSearchNotice(documentIntent(typed));
  assert.match(notice, /"Mexico City Station" to the National Archives catalog and the Internet Archive; "Mexico City Station file pdf" to a web search\./);
  const { found } = await run(typed);
  const top = found.candidates.slice(0, 5);
  assert.ok(top.every((c) => c.source === "nara" || c.source === "ia"), top.map((c) => c.url).join("\n"));
  assert.ok(!top.some((c) => /metro/i.test(`${c.title} ${c.url}`)), "metro maps are not above the records");
  assert.ok(top.some((c) => c.source === "ia" && c.format === "pdf"), "a downloadable record is listed");
  for (const c of top.filter((c) => c.source === "nara")) {
    assert.equal(c.downloadable, false);
    assert.match(c.line, /^Record page, opens in browser · catalog\.archives\.gov · from the National Archives catalog/);
  }
  // An executive order: the agency's own copies are not pushed out by catalog hits that only cite it.
  const eo = (await run("download Executive Order 12333")).found.candidates;
  assert.ok(/\.gov$/.test(new URL(eo[0].url).hostname) && /12333/.test(eo[0].title), eo[0].url);
  // No record source has it: the web results stand, as before.
  const wu = (await run("download the Weather Underground FBI file")).found;
  assert.ok(wu.ok && wu.candidates.every((c) => !c.source));
});

test("a source that refuses the app is shown as a link, asked once, and the web still answers", async () => {
  const { found, calls } = await run("download case 1:20-cv-03010");
  const cl = found.tried.find((t) => t.source === "CourtListener");
  assert.equal(cl.ok, false);
  assert.equal(cl.blocked, true);
  assert.equal(calls.filter((c) => /courtlistener\.com/.test(c.url)).length, 1, "never retried or HEAD-checked");
  assert.ok(found.ok && found.candidates.length >= 1);
  // The real CourtListener page (fetched with curl) parses to dockets, one per case.
  const dockets = parseCourtListener(body("manual/courtlistener_search_1_20-cv-03010.html.gz").toString("utf8"));
  assert.ok(dockets.some((d) => d.url === "https://www.courtlistener.com/docket/71369387/united-states-of-america-v-google-llc/" && /D\.D\.C\./.test(d.title)));
  assert.equal(new Set(dockets.map((d) => d.url)).size, dockets.length);
  // Google Patents page (a run that got 200): the PDF link and title come from its own meta tags.
  const p = parsePatentPage(body("manual/google_patents_US4405829.html.gz").toString("utf8"));
  assert.match(p.pdf, /^https:\/\/patentimages\.storage\.googleapis\.com\/.+US4405829\.pdf$/);
  assert.match(p.title, /^Cryptographic communications system and method/);
  // A catalog page or a refused site is never saved.
  const nara = (await run("Download the Mexico City Station file")).found.candidates.find((c) => c.source === "nara");
  const got = await downloadDocument({ fetchImpl: async () => { throw new Error("must not fetch"); }, candidate: nara });
  assert.equal(got.ok, false);
});

test("the plan: which sources, and what they get", () => {
  const plan = (t) => sourcePlan(documentIntent(t)).map((s) => `${s.id}:${s.term}`);
  assert.deepEqual(plan("Download 104-10414-10124"), ["jfk:104-10414-10124"]);
  assert.deepEqual(plan("download ISBN 0-8044-2957-X"), ["openlibrary:080442957X"]);
  assert.deepEqual(plan("download FM 3-05.70"), ["armypubs:", "ia:FM 3-05.70"]);
  assert.deepEqual(plan("download TM 9-1005-319-10"), ["ia:TM 9-1005-319-10"]);
  assert.deepEqual(plan("download US 4405829 A"), ["patents:US4405829"]);
  assert.deepEqual(plan("download 36 CFR Part 1250"), ["govinfo:36 CFR 1250"]);
  assert.deepEqual(plan("download Public Law 88-408"), ["nara:Public Law 88-408", "ia:Public Law 88-408"]);
  assert.deepEqual(plan("download the Tonkin Gulf Resolution"), ["nara:Tonkin Gulf Resolution", "ia:Tonkin Gulf Resolution"]);
  // Not archival, no identifier: web search only, exactly as before R17b.
  assert.deepEqual(plan("download the Maine hunting regulations"), []);
  assert.deepEqual(plan("download Me and My Shadow sheet music"), []);
  assert.equal(looksArchival("Lewis and Clark journals"), false);
  // Privacy: a phone number or name after the title never reaches a source.
  for (const t of ["download the Havana Station file, call me at 207-555-0143", "download 104-10414-10124 my name is Jane Q Public", "download the Tokyo Station report. I live at 12 Elm Street"]) {
    const steps = sourcePlan(documentIntent(t));
    const sent = steps.flatMap((s) => s.urls).join(" ");
    assert.ok(!/555|0143|Jane|Elm/.test(decodeURIComponent(sent)), `${t} -> ${sent}`);
  }
  // Army list page: an exact publication number only (3-50.21 is not 3-50.22).
  const list = '<a href="Details.aspx?PUB_ID=1005316" target="_parent">ATP 3-50.21</a><a href="Details.aspx?PUB_ID=1003678" target="_parent">ATP 3-50.22</a>';
  assert.equal(armypubsDetailsHref(list, "ATP 3-50.22"), "Details.aspx?PUB_ID=1003678");
  assert.equal(armypubsDetailsHref(list, "ATP 3-50"), null);
});

test("offline: nothing is sent to any source", async () => {
  const found = await findDocuments({ fetchImpl: null, intent: documentIntent("Download 104-10414-10124") });
  assert.equal(found.offline, true);
  assert.equal(found.sent, "");
  assert.match(found.reason, /offline.*Nothing was sent/);
});
