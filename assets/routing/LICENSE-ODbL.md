<!-- DRAFT: place at assets/routing/LICENSE-ODbL.md and attach to every map-packs-* GitHub release. -->
# OpenStreetMap-derived data in Yehsa — Open Database License notice

The following databases in Yehsa are derived from OpenStreetMap data, © OpenStreetMap contributors:

- `assets/routing/<state>.yrg` — road graphs (roads, names, classes, one-way flags) for CO, CT, ID, MA,
  ME, MI, MN, MT, NH, NY, PA, RI, VT, WI, WY.
- `assets/routing/<state>_places.ypl` — place lists (towns, peaks, lakes, parks, trailheads, etc.).
- Place and road results the app caches from Photon, Nominatim and OSRM.

**These databases are made available under the Open Database License (ODbL) v1.0:**
https://opendatacommons.org/licenses/odbl/1-0/ . Any rights in individual contents of the
database are licensed under the Database Contents License: https://opendatacommons.org/licenses/dbcl/1-0/ .
You may copy, distribute and adapt these databases under the ODbL. If you publicly use an adapted
version, you must offer it under the ODbL as well.

**Produced works.** The offline map packs (`map-packs-YYYY-MM` releases, `*.mbtiles`) are Produced
Works made from these and other sources. They carry the notice: "Contains information from
OpenStreetMap, which is made available here under the Open Database License (ODbL)."

**How the databases were made (ODbL §4.6).** The method used to make the derivative databases is
in `tools/routing/` (`build_graph.py`, `build_all.sh`, `make_regions.mjs`) and `tools/mappacks/`
(`build_pack.py`, `build_all.sh`, `regions.json`), applied to the Geofabrik US state extracts
dated 2026-11-24 (recorded as ROUTE_DATA_BUILT in symbolic/routing/regions.js, the day these graphs were built from Geofabrik US state extracts; the Geofabrik dump's own publication timestamp is not stored in the repo). On request, Dana Ashey will provide the derivative databases in
machine-readable form at no charge: <FILL IN contact email>  <!-- PLACEHOLDER: Dana must replace this before distribution -->.

**Scope.** The ODbL applies only to the data listed above. It does not apply to Yehsa's source
code, user interface or other content, which are proprietary (see the repository LICENSE).

Map data © OpenStreetMap contributors — https://www.openstreetmap.org/copyright
