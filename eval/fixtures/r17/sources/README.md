# R17b original-record source fixtures (real, recorded)

`requests.json` is every request the app's own `findDocuments` made for the 13 commands in
`live_results.json`, run live from the build box on 2026-12-01 between 15:48:17Z and 15:48:46Z
(10:48 AM EST), through a recording `fetch`. Each entry has the method, URL, status, the
response headers the app reads (content-type, content-length, location, last-modified), the time it
was fetched, and `body`: the exact response bytes, gzip-compressed (`bodies/*.gz`). HEAD and redirect
responses have no body; a request that failed live (TLS error, 6 s timeout) is recorded with
`error`. Nothing was edited. `live_results.json` is what the app listed from them live.

`test_doc_sources_r17.mjs` replays these responses (offline, deterministic): the same commands
must give the same candidates, and no request may be made that was not recorded.

`manual/` holds three real responses fetched separately (curl, same day):
- `courtlistener_search_1_20-cv-03010.html.gz`: https://www.courtlistener.com/?q=%221%3A20-cv-03010%22&type=r
  fetched 2026-12-01T15:44:30Z with curl (200). The same URL answered the app's fetch with 405
  "Human Verification", which is in `requests.json`; this copy is only for testing the parser.
- `cia_readingroom_document_page.html.gz`: https://www.cia.gov/readingroom/document/cia-rdp89b01330r000400610010-6
  fetched 2026-12-01T15:44Z (302 "Access Denied" bot check). The `/readingroom/docs/<ID>.pdf`
  address answered 200 application/pdf.
- `google_patents_US4405829.html.gz`: https://patents.google.com/patent/US4405829/en fetched
  2026-12-01T15:38:51Z by the app's fetch (200). A later run got 503 (rate limit).
