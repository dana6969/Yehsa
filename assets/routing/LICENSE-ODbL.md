# OpenStreetMap-derived databases in Yehsa — Open Database License notice

The derivative databases named below are made from OpenStreetMap data, source Geofabrik US state extracts dated 2026-11-24 (the date recorded as `ROUTE_DATA_BUILT` in `symbolic/routing/regions.js`).

**Databases**

- Yehsa offline road graphs, `assets/routing/<state>.yrg` — roads, names, classes, and one-way flags for Colorado, Connecticut, Idaho, Maine, Massachusetts, Michigan, Minnesota, Montana, New Hampshire, New York, Pennsylvania, Rhode Island, Vermont, Wisconsin, and Wyoming.
- Yehsa offline place lists, `assets/routing/<state>_places.ypl` — towns, peaks, lakes, parks, trailheads, and similar places for those same states.
- Place and road results the app caches from Photon and OSRM, which are also OpenStreetMap data.

These files are in this repository at the paths above. The method used to make them is in `tools/routing/` (`build_graph.py`, `build_all.sh`, `make_regions.mjs`), applied to those Geofabrik extracts.

**License**

These databases are made available under the Open Database License (ODbL) v1.0:
https://opendatacommons.org/licenses/odbl/1-0/

Any rights in individual contents of the database are licensed under the Database Contents License:
https://opendatacommons.org/licenses/dbcl/1-0/

You may copy, distribute, and adapt these databases under the ODbL. If you publicly use an adapted version, you must offer that adapted database under the ODbL as well.

On request, Dana Ashey will provide these derivative databases in machine-readable form at no charge: Dana.ashey@outlook.com

**Credit**

© OpenStreetMap contributors — https://www.openstreetmap.org/copyright

**Produced works**

The offline map packs (`map-packs-YYYY-MM` releases, `*.mbtiles`) are Produced Works made from these databases and other sources. They carry the notice: "Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL)."

**Scope**

The ODbL applies only to the databases listed above. It does not apply to Yehsa's source code, user interface, or other content, which are proprietary (see the repository LICENSE).
