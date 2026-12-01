# Ask intent routing (R17)

Dana, Dec 1: *"Download CIA Operation Northwoods" works, but "Download Mexico City Station" returns
great-circle navigation. Parse the requested action before interpreting the subject.*

This file maps every handler that competes for a typed request on the phone, the order they run
in, what triggers each one, and the conflicts found. The fix is one pure pre-router,
`symbolic/intent/action_first.js`, that runs first and binds an explicit command to its handler.

## 1. Order on the phone (`src/phone/YehsaApp.js`, `runAsk`)

| # | Handler | Module | Trigger |
|---|---------|--------|---------|
| 0 | **R17 pre-router** | `symbolic/intent/action_first.js` `preRoute` | an imperative command verb at the start + the object type of its argument |
| 1 | Map query card | inline regex | "nearest water", "show water", "where is water", "elevation here" anywhere in the text |
| 2 | Pending correction | `proposeLearned` | the previous answer was marked "Not quite" |
| 3 | Social turn | `symbolic/yehsa_voice.js` `socialTurn` | hello / thanks (+30 chars) / how are you / yes-no to an offer |
| 4 | Directions (Map) | `symbolic/routing/route_intent.js` `routeIntent` | "directions to X", "navigate to X", "take me to X", "how far to X" |
| 5 | Book & document routes | `symbolic/reasoning/ask_route.js` `routeAsk` | 5a Constitution section ("article 1 section 8", "second amendment"); 5b compare two named sources; 5c whole-book request (`docRequest`: open/read/summary/chapters/page/"what does X say about Y"); 5d named saved document; 5e synthesis; 5f relation ("Muslims and Romans"); PR #57 adds 5g native reasoning |
| 6 | Document search | `symbolic/docs/doc_find.js` `documentIntent` | download/fetch/find/get + a document |
| 7 | Assistant actions | `symbolic/assistant_intent.js` `readAssistant` | leave-the-phone refusals, waypoint, measure, mesh scan, hold/unlock position, speak / read aloud, save note, ask the model, convert/calculate |
| 8 | Weather | `symbolic/weather_service.js` `weatherIntent` | weather / forecast / rain / wind / barometer words |
| 9 | Capability / library list | `chat_turn.js`, `library_answer.js` | "what can you do", "what army manuals do you have" |
| 10 | Field notes | `symbolic/phone_field.js` `askField` | safety, how-to on an animal, named note, field guide, calculator, compare, scripture, knowledge recall, **navigation sentence (great-circle, bearing, landscape)**, meaning matcher, learned notes |
| 11 | Section in a saved document, saved-document answer | `documents.section`, `documents.answer` | "section 3 of the canning guide"; questions after the notes miss |
| 12 | Learned web notes, model offer, Look it up | `web_learn`, `buildOutbound` | a miss |

`getMappedAction` (the symbol hot path) is not part of Ask and is untouched: no network, embedder,
camera, LLM or pre-router on it.

The core `ask()` (`symbolic/ask.js`, used by the CLI, eval and Termux) and `askField` also check the
pre-router now, so a document command is never answered by a note on any surface.

## 2. Conflicts found (before R17, measured on the base `6a98c1a`)

Measured with `eval/routing/ask_order.mjs` (the same order as the phone, offline) on 54 invented
document commands; 18 were misrouted or had their title changed:

| Conflict | Example (invented) | Before | Cause |
|----------|--------------------|--------|-------|
| Place + "station" in a title | Download Havana Station | great-circle note | `NOT_DOC` vetoed "station" in `documentIntent`; the notes' navigation sentence matched a place |
| Same, with more words | Download Berlin Station Cable Traffic 1961 | great-circle note | same |
| "station"/"route"/"weather" words without a doc noun the old list knew | Download Denver Union Station Renovation Study; Download Route 66 Corridor Preservation Plan; Download Forecast of the Coming Winter | notes miss | `NOT_DOC` list (map, route, weather, station, water, fire, ...) |
| "file", "records", "chronology", "bulletin" were not document words | Download the Weather Underground FBI file; Fetch the Saigon Station chronology | notes miss | `DOC_WORDS` had no file/record/memo/transcript/cable |
| Map-query regex runs before everything | Download Where Is Water USGS report; Download Elevation Here and There survey; Download Nearest Water Source Inventory Maine | "look for water in map packs" card | regex anywhere in the text, before any command parse |
| Assistant waypoint regex | Download Mark the Waypoint Ottawa County Survey | "where should the waypoint go?" | save/mark/drop + waypoint anywhere |
| Title words cut by the privacy filter | Download Lewis and Clark journals -> "Lewis Clark journals"; Download Me and My Shadow Songbook -> "My Shadow Songbook"; Download 20,000 Leagues Under the Sea -> "20 000 Leagues..." | title changed | `outboundQuery` split clauses on "and" and commas and dropped "personal" clauses |
| Identifiers cut by the zip/phone rules | Download 104-10414-10124 -> "104-- pdf"; Executive Order 12333 -> "Executive Order"; US Patent 7,654,321 -> "654 321" | identifier destroyed | zip rule `\d{5}`, phone and long-number rules ran on identifiers (the #52 fix held only court case numbers) |
| An SSN was not scrubbed at all | "my ssn is 123-45-6789" | sent | no SSN rule |
| Directions verb + document object | navigate to the Havana Station file | Map opened to "the Havana Station file" | `routeIntent` runs before any object check |
| open/find + a document not yet on the phone | open the Berlin Station report; find the Saigon Station records | notes miss | open/find without an old doc word fell through |
| translate / import | translate the Havana Station cable | notes (often a wrong note) | no handler; the subject engines took it |
| "download the weather" | download the weather | great-circle note | weather words vetoed the doc path, but `weatherIntent` needs a question shape |

Other overlaps reviewed and left as they are, because the order already resolves them and the
pre-router never binds questions: scripture vs Constitution vs plain books (R16 rule, `planBookRequest`);
section reference vs exact citation (`isExactRef`); compound questions (`splitCompound`); calculator
vs units in questions (calculator runs in the notes only for questions, assistant card for commands).

## 3. The fix: action first

`preRoute(text)` (pure, ~3.5 µs per request on the box):

1. Strip a polite lead ("hey Yehsa, could you please").
2. If what remains starts with a question word, stop: questions are never bound ("how far is
   Mexico City" still goes to geo/notes).
3. Match one command verb at the start: fetch (download, fetch, retrieve, "save a copy of", "get a
   copy of"), get (get, pull up, bring me, I need), find (find, search for, look up, locate), open
   (open, read, show me, summarize), route (navigate/take me/drive me/directions ... to), calc
   (calculate, convert, compute, solve), speak, save, translate, import.
4. Keep the argument span verbatim (only a trailing "please"/"for me"/"?" is trimmed).
5. Type the object by structure: **document** (a format word, an identifier, a quoted title, or a
   document noun such as file/report/records/manual/memo/transcript), **part** (chapter/page/section
   ...), **weather** (the weather / the forecast [for X]), **map** (maps of X, the X topo map),
   **app** (waypoint/note/position), else **thing**.
6. Verb + object type -> family:

| Verb class | document | part | weather | map | app | thing |
|------------|----------|------|---------|-----|-----|-------|
| fetch | document | document | weather | (unbound) | document* | **document** |
| get | document | – | weather | – | – | – |
| find | document | – | – | – | – | – |
| open | library | library | – | – | – | – |
| route | library | library | route† | route† | route† | route† |
| calc | calc | calc | calc | calc | calc | calc |
| save | document (save/keep/store) | – | – | – | assistant | – |
| speak / translate / import | assistant / cannot / import | | | | | |

`*` a bare "download my waypoints" is not a document. `†` only when the Map's own `routeIntent`
accepts the place (so "directions to purify water" is still a how-to).

A bound family lists the subject engines it skips (`bound.skip`): map query, social turn,
directions, book routes, document search, assistant actions, weather, notes. YehsaApp checks
`preRouteSkips(bound, ...)` before each one. There are no per-title exceptions anywhere.

## 4. Documents: what is sent, what is ranked, what is saved

* **One source of truth for outgoing words.** `documentQuery(intent)` builds the words; the search
  sends exactly that string, and Ask shows it through `docSearchNotice(intent)`. A test captures the
  request URLs (DuckDuckGo and the Bing fallback) and compares the `q` parameter byte for byte with
  the words shown.
* **Identifiers before privacy.** `symbolic/docs/doc_ids.js` finds identifiers by structure and
  check digits (ISBN-10/13 incl. X, ISSN), and holds them whole before any PII rule: NARA/JFK RIF
  numbers and any other 3+ group dashed number that is not a phone/SSN/card shape, DOIs, arXiv ids,
  FM/ATP/TM/AR/MIL-STD/NIST/ISO/RFC numbers, CFR and U.S.C. cites, Public Laws, bills, Executive
  Orders, NSAM/NSDM/PDD-style directives, patents, CIA CREST numbers, FBI file numbers, and a number
  written right after a record noun ("Report No. 94-755"). Court case and docket numbers are still
  held by `filing_query.js`.
* **Sensitive data still removed**: emails, SSN shapes (always), Luhn-valid card numbers, phone
  numbers, coordinates, street addresses, 5-digit zips not attached to a record noun, 9+ digit runs.
  A cue word wins over a lookalike: "my number is ...", "call me at ...", "card ...", "zip ...",
  "SSN ..." are removed whatever their shape. A clause about the person after the title ("..., my
  name is ...", ". I live at ...") is dropped; title words like "Me and My Shadow" stay.
* **Ranking.** Each result gets a `pageClass`: file, record (a page on the agency's own .gov/.mil
  site), filepage (a wiki File: page, resolved to its file via Special:FilePath), summary
  (encyclopedia article), search, page. Files and records rank first, original publishers
  (.gov/.mil) over archives of record (archive.org, .edu) over mirrors; summaries below every copy
  of the record; search-result pages last.
* **Search pages are never saved.** A search/listing page is labeled "Search results page, not a
  document, opens in browser", is not downloadable, and `downloadDocument` refuses it before any
  fetch. A downloaded web page whose content is a results list (a search box pre-filled with the
  query, or many result items) is refused after the fetch too. An address ending in .pdf that
  serves a web page is shown as a web page.
* Consent, privacy and limits unchanged: nothing downloads until a tap; https only; 50 MB cap;
  offline search says it needs a connection and sends nothing; no cloud model is ever used.

## 5. Merging with parallel R16/R17 work

The pre-router is self-contained (`symbolic/intent/`, `symbolic/docs/doc_ids.js`). Expected
textual conflicts:

* **PR #57 (`cursor/yehsa-native-reason`)** edits the same `const route = routeAsk(...)` line in
  `YehsaApp.runAsk` (adds `skipReason`). Resolution: keep both, i.e.
  `const routed = preRouteSkips(bound, "book-routes") ? null : routeAsk(effectiveForRoutes, ...)`
  then its `skipReason` line. Its new `reason` route kind runs inside `routeAsk`, so a bound
  document command skips it, which is what we want. `package.json` test list: keep both additions.
* **`cursor/yehsa-r16-perf`** edits `YehsaApp.js` in `attachLibrary` and the root view, and
  `doc_service.js` indexing; no overlap with the lines here except `package.json`'s test list.

## 6. Tests

* `test_intent_priority.mjs`: 54 invented ambiguous document commands (place names, coordinates,
  units, weather, scripture/Constitution, math, hunting, words other handlers listen for), 9
  verb+object ambiguity cases, 20 negative controls that must still reach their engines, 10
  questions that must never be bound, and a source check that YehsaApp runs the pre-router first.
* `test_query_ids_r17.mjs`: 19 real identifiers verified live on 2026-12-01
  (`eval/fixtures/r17/identifiers.json` records each address and what it showed), 11 PII controls,
  check-digit tests, and the shown == sent byte test.
* `test_doc_rank_r17.mjs`: ranking on 7 real DuckDuckGo result sets and 3 real pages fetched
  2026-12-01 (`eval/fixtures/r17/`).

## 8. R17b: original-record sources before general web search

General web search for "Mexico City Station file pdf" returns metro maps. `symbolic/docs/doc_sources.js`
adds a source plan: when `doc_ids` finds an identifier, or the title reads as an archival record
(`looksArchival`: station, cable, memo, file, report, committee, CIA, FBI, declassified, ...), the free,
keyless record sources for that kind are asked at the same time as the web search, and their rows are
ranked first. No key, account or cookie; all through `fetch_guard` (new `records` host group).

| Detected | Source asked first | What is sent |
| --- | --- | --- |
| NARA/JFK RIF `nnn-nnnnn-nnnnn` | archives.gov JFK release folders (2025/0318, 2023, 2022, 2021, 2018, 2017), HEAD only | the RIF |
| `CIA-RDP...` | cia.gov `/readingroom/docs/<ID>.pdf` (HEAD) + Internet Archive mirror search | the number |
| ISBN-10/13 | Open Library `search.json?isbn=` | the ISBN digits |
| DOI | Crossref `api.crossref.org/works/<doi>` | the DOI |
| arXiv id | `export.arxiv.org/api/query?id_list=` | the id |
| case number | CourtListener public search page | the case number |
| FM/ATP/TC/AR/ADP | armypubs.army.mil series list page, then the publication's Details page | nothing typed (fixed list) |
| other publication numbers (TM, MIL-STD, ...) | Internet Archive advancedsearch | the number |
| US patent | patents.google.com `/patent/US<n>/en` (its `citation_pdf_url`) | `US<n>` |
| U.S.C. / CFR cite | govinfo link service (`/link/uscode/<t>/<s>`, `/link/cfr/<t>/<part>?sectionnum=`) | title and section |
| EO / directive / public law / archival title | NARA catalog (`catalog.archives.gov/proxy/records/search`, the catalog site's own keyless backend) + Internet Archive advancedsearch | the scrubbed title or number |

- **Shown == sent.** `sourcePlan()` is the only list. Ask's notice lists every source and its words
  (`"Mexico City Station" to the National Archives catalog and the Internet Archive; "Mexico City Station file pdf" to a web search.`)
  and `findDocuments` asks exactly those addresses (tests capture every request URL).
- **Ranking.** Identifier sources rank above everything; title-phrase sources rank by title words
  matched; a web result on the agency's own .gov/.mil site with every title word ranks with them; at most
  3 rows per source are shown so one catalog cannot fill the list.
- **Refusals.** A source that answers the app with a bot check (403/405/429/503 or a "Human
  Verification"/"Access Denied" page) is asked once, never retried, and shown as a link to open in the
  browser; the web results still stand. Catalog record pages (NARA, Open Library, Army Details) are
  "Record page, opens in browser" and are never saved or HEAD-checked.
- Consent (nothing downloads before a tap), the 50 MB cap, privacy scrubbing and offline behaviour are
  unchanged; offline, no source is asked.

Fixtures: `eval/fixtures/r17/sources/` (every live request and response of 13 commands, 2026-12-01
15:48Z, replayed by `test_doc_sources_r17.mjs`).
