# Third-Party Notices — Yehsa

Prepared 2026-12-08. Not legal advice. The repository LICENSE is a draft and should get attorney review before anyone relies on it.

Yehsa is proprietary software of Dana Ashey (see LICENSE). It includes the third-party
components below, which remain under their own licenses. Where a license requires it, the full
license text is collected in `licenses/production-notices.json` when available from the pinned installed npm packages (see "How to complete this file").

## 1. Map and geographic data

| Component | Where | Source | License / terms | Required credit |
|---|---|---|---|---|
| Offline road graphs and place lists | `assets/routing/*.yrg`, `assets/routing/*_places.ypl` | OpenStreetMap via Geofabrik extracts | ODbL 1.0 (see `assets/routing/LICENSE-ODbL.md`) | © OpenStreetMap contributors |
| Offline map packs (raster MBTiles) | GitHub release `map-packs-2026-11` | OSM (water, trails, protected areas, names) + AWS Terrain Tiles + NLCD 2021 + Natural Earth | Produced Work from ODbL data; terrain and NLCD public domain | © OpenStreetMap contributors; terrain credit below; NLCD: USGS/MRLC; Made with Natural Earth |
| World overview | downloaded from github.com/nvkelso/natural-earth-vector | Natural Earth 1:110m | Public domain | "Made with Natural Earth" (requested, not required) |
| Terrain / elevation | AWS Terrain Tiles (Terrarium), s3.amazonaws.com/elevation-tiles-prod | USGS 3DEP, SRTM, GMTED2010, NOAA ETOPO1 and regional sources | Mixed; see `TERRAIN_CREDITS.md` | See `TERRAIN_CREDITS.md` |
| Hunting units, Maine | `symbolic/hunt/gmu_data/ME.js` | Maine Dept. of Inland Fisheries and Wildlife | Redistribution allowed without permission; may not be sold | "Maine Department of Inland Fisheries and Wildlife" |
| Hunting units, Pennsylvania | `symbolic/hunt/gmu_data/PA.js` | Pennsylvania Game Commission | Cite PGC; describe modifications | "Pennsylvania Game Commission. Simplified to about 30 m; unit id only." |
| Public land (fetched on the phone) | PAD-US 4.1 Fee Managers service | USGS Gap Analysis Project | US Government work (public domain) | USGS GAP (2025), PAD-US 4.1, https://doi.org/10.5066/P96WBCHS |
| Property lines (fetched on the phone, cached) | State ArcGIS services (ME, NH, VT, MA, CT, NY, WI, MN, CO, MT, ID, WY) | State GIS agencies | Per state; see `docs/map-layers.md` | Colorado: "State of Colorado Public parcels were accessed on 2026-11-24 from https://gis.colorado.gov/public/rest/services/Address_and_Parcel" |
| Map glyphs | `symbolic/road_glyphs.js` | Noto Sans (Google) via protomaps/basemaps-assets | SIL Open Font License 1.1 (`docs/fonts-OFL.txt`) | — |

## 2. Photographs

632 photographs in `assets/pictures/` (copied to `public/pictures/files/`). Each photo's author,
source page and license are listed in `assets/pictures/manifest.json` and in `images.csv`
(audit). License mix: CC BY 4.0 (442), CC0 (138), public domain (25), CC BY-SA 4.0 (10),
CC BY-SA 3.0 (8), CC BY-SA 2.5 (3), CC BY-SA 2.0 (3), CC BY 2.0 (3).
Photos were resized and converted to WebP. CC BY-SA photos, as modified, are shared under the
same CC BY-SA license. Sources: iNaturalist (https://www.inaturalist.org) and Wikimedia Commons
(https://commons.wikimedia.org).

## 3. Machine-learning models

| Model | File | License | Notice |
|---|---|---|---|
| BAAI bge-small-en-v1.5 (int8 ONNX export by Xenova) | `assets/meaning/bge-small-en-v1.5-int8.onnx`, `symbolic/meaning/vocab.js` | MIT | Copyright (c) BAAI |
| DINOv2-small (onnx-community export), int8 weights | `assets/camera_id/dinov2_small_w8.onnx` | Apache-2.0 | Copyright (c) Meta Platforms, Inc. Modified: weight-only int8 quantization |
| Camera-ID classifier head | `assets/camera_id/index.json` | Yehsa (trained on iNaturalist photos listed in `assets/camera_id/credits.json`, CC0 / CC BY / CC BY-SA) | Photo credits in `credits.json` |

The optional offline download is SmolLM2-135M-Instruct by Hugging Face, quantized to Q4_K_M GGUF by bartowski (Apache-2.0). See https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF and https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct. Model weights are downloaded separately.

Offline inference uses llama.rn 0.9.3, including llama.cpp (MIT, Copyright (c) 2023-2024 The ggml authors).

MIT License

Copyright (c) 2023-2024 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

MIT License

Copyright (c) 2023 Jhen-Jie Hong
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## 4. Texts and reference data

| Component | Where | Source | Status |
|---|---|---|---|
| King James Bible, Dhammapada (Müller), Bhagavad Gita (Arnold, "The Song Celestial"), Tao Teh King, The Kybalion, Story of the Great War vol. V | `assets/books/*.ybk`, `symbolic_books/` | Public-domain texts (United States). The trademark header, footer, and license have been removed from the bundled copies; the book text is kept. | Public domain in the US. KJV is under Crown letters patent in the UK. |
| Barddas (1862), Thrice-Greatest Hermes vol. II (Mead, 1906) | same | archive.org scans | Public domain in the US |
| US Constitution | `assets/books/us_constitution.ybk` | US Government | Public domain |
| Webster's Revised Unabridged Dictionary (1913) | `symbolic_memory/webster_raw.json`, `dictionary_memory.json`, `full_dictionary.json`, `symbolic/symbolic_dictionary.js`, `phone_lexical.js` | Public-domain 1913 text; JSON conversions | Public domain text |
| English word list (~400k) | `wordlist_english_400k.txt` | dwyl/english-words (likely) | The Unlicense |
| Medical term lists | `symbolic_memory/mesh_descriptors.txt`, `symbolic_memory/phone_medical.js` | NLM MeSH 2026 descriptors and entry terms (`desc2026.gz`, retrieved 2026-12-08, https://nlmpubs.nlm.nih.gov/projects/mesh/MESH_FILES/xmlmesh/desc2026.gz). Everyday aliases `diabetes`, `fracture`, and `concussion` name the descriptors Diabetes Mellitus, Fractures, Bone, and Brain Concussion. | Public domain (U.S. government work). The GPL-3.0 Glutanimate list, the unlicensed CodeSante list, `medical_terms_only.txt`, and the error pages `desc2023.xml.gz` / `desc2024.xml` are not included. |
| Army field manuals / ATPs | `assets/atp/atp_sections.json`, `data/knowledge/*` | armypubs.army.mil | US Government work; "Approved for public release; distribution is unlimited" |
| Federal agency text (CDC, NOAA/NWS, FEMA, USDA FS, NPS, FWS, USGS, NIH) | `data/knowledge/*` | listed in `data/knowledge/sources.json` | Public domain (US Government work) |
| State wildlife agency quotes | `data/knowledge/*`, `docs/LEGAL_LIGHT_SOURCES.md` | State agencies | Short quotations with citation; state works may be copyrighted |
| NOAA Weather Radio station list | `assets/radio/nwr_stations.json` | NOAA | Public domain |
| Ballistics presets | `symbolic/hunt/ballistics.js` | Maker-published box data (Winchester, Hornady, Federal) | Facts; trademarks belong to their owners and are used only to name the load |
| WMM2025 test values | `tools/compass/WMM2025_TEST_VALUES.txt` | NOAA NCEI | Public domain |

## 5. Online services used by the app (not bundled)

Photon (Komoot). Public Nominatim is not called. OSRM on routing.openstreetmap.de (FOSSGIS), NWS api.weather.gov,
Open-Meteo, Radio Browser, Wikipedia, DuckDuckGo HTML / Bing RSS (web lookup), state ArcGIS parcel
and hunting-unit services, PAD-US, AWS Terrain Tiles, Kiwix downloads, and optional user-supplied
AI providers (OpenAI, Groq, OpenRouter, local Ollama). Data from OSM-based services:
© OpenStreetMap contributors, ODbL 1.0.

## 6. Open-source software (runtime npm packages)

756 runtime packages from `package-lock.json` (dev-only packages excluded). License counts: MIT (620), ISC (63), BSD-3-Clause (21), Apache-2.0 (13), MPL-2.0 (11), BSD-2-Clause (10), BlueOak-1.0.0 (6), Unlicense (3), 0BSD (2), (MIT OR CC0-1.0) (2), Python-2.0 (1), CC-BY-4.0 (1), (BSD-3-Clause OR GPL-2.0) (1), (MIT AND Zlib) (1), (BSD-2-Clause OR MIT OR Apache-2.0) (1).

Notes:
- `node-forge` is dual-licensed (BSD-3-Clause OR GPL-2.0); Yehsa uses it under BSD-3-Clause.
- `lightningcss` (MPL-2.0) and `caniuse-lite` (CC-BY-4.0) are build tools used by Metro/Expo web
  and are not part of the phone app at run time.
- Native code shipped inside the Android/iOS app by React Native, Expo, Hermes, MapLibre Native,
  ONNX Runtime and their dependencies (e.g. OkHttp, Fresco, SoLoader, folly, boost, double-conversion,
  glog, fmt, protobuf, flatbuffers, ICU) carries its own notices. Generate them at build time with
  the Gradle `com.google.android.gms:oss-licenses-plugin` (Android) or LicensePlist (iOS).

| Package | Version | License |
|---|---|---|
| @0no-co/graphql.web | 1.1.2 | MIT |
| @ampproject/remapping | 2.3.0 | Apache-2.0 |
| @babel/code-frame | 7.10.4 | MIT |
| @babel/code-frame | 7.27.1 | MIT |
| @babel/compat-data | 7.28.0 | MIT |
| @babel/core | 7.28.0 | MIT |
| @babel/generator | 7.28.0 | MIT |
| @babel/helper-annotate-as-pure | 7.27.3 | MIT |
| @babel/helper-compilation-targets | 7.27.2 | MIT |
| @babel/helper-create-class-features-plugin | 7.27.1 | MIT |
| @babel/helper-create-regexp-features-plugin | 7.27.1 | MIT |
| @babel/helper-define-polyfill-provider | 0.6.5 | MIT |
| @babel/helper-globals | 7.28.0 | MIT |
| @babel/helper-member-expression-to-functions | 7.27.1 | MIT |
| @babel/helper-module-imports | 7.27.1 | MIT |
| @babel/helper-module-transforms | 7.27.3 | MIT |
| @babel/helper-optimise-call-expression | 7.27.1 | MIT |
| @babel/helper-plugin-utils | 7.29.7 | MIT |
| @babel/helper-remap-async-to-generator | 7.27.1 | MIT |
| @babel/helper-replace-supers | 7.27.1 | MIT |
| @babel/helper-skip-transparent-expression-wrappers | 7.27.1 | MIT |
| @babel/helper-string-parser | 7.27.1 | MIT |
| @babel/helper-validator-identifier | 7.27.1 | MIT |
| @babel/helper-validator-option | 7.27.1 | MIT |
| @babel/helper-wrap-function | 7.27.1 | MIT |
| @babel/helpers | 7.27.6 | MIT |
| @babel/highlight | 7.25.9 | MIT |
| @babel/parser | 7.28.0 | MIT |
| @babel/plugin-proposal-decorators | 7.28.0 | MIT |
| @babel/plugin-proposal-export-default-from | 7.27.1 | MIT |
| @babel/plugin-syntax-async-generators | 7.8.4 | MIT |
| @babel/plugin-syntax-bigint | 7.8.3 | MIT |
| @babel/plugin-syntax-class-properties | 7.12.13 | MIT |
| @babel/plugin-syntax-class-static-block | 7.14.5 | MIT |
| @babel/plugin-syntax-decorators | 7.27.1 | MIT |
| @babel/plugin-syntax-dynamic-import | 7.8.3 | MIT |
| @babel/plugin-syntax-export-default-from | 7.27.1 | MIT |
| @babel/plugin-syntax-flow | 7.27.1 | MIT |
| @babel/plugin-syntax-import-attributes | 7.27.1 | MIT |
| @babel/plugin-syntax-import-meta | 7.10.4 | MIT |
| @babel/plugin-syntax-json-strings | 7.8.3 | MIT |
| @babel/plugin-syntax-jsx | 7.27.1 | MIT |
| @babel/plugin-syntax-logical-assignment-operators | 7.10.4 | MIT |
| @babel/plugin-syntax-nullish-coalescing-operator | 7.8.3 | MIT |
| @babel/plugin-syntax-numeric-separator | 7.10.4 | MIT |
| @babel/plugin-syntax-object-rest-spread | 7.8.3 | MIT |
| @babel/plugin-syntax-optional-catch-binding | 7.8.3 | MIT |
| @babel/plugin-syntax-optional-chaining | 7.8.3 | MIT |
| @babel/plugin-syntax-private-property-in-object | 7.14.5 | MIT |
| @babel/plugin-syntax-top-level-await | 7.14.5 | MIT |
| @babel/plugin-syntax-typescript | 7.27.1 | MIT |
| @babel/plugin-transform-arrow-functions | 7.27.1 | MIT |
| @babel/plugin-transform-async-generator-functions | 7.28.0 | MIT |
| @babel/plugin-transform-async-to-generator | 7.27.1 | MIT |
| @babel/plugin-transform-block-scoping | 7.28.0 | MIT |
| @babel/plugin-transform-class-properties | 7.27.1 | MIT |
| @babel/plugin-transform-classes | 7.28.0 | MIT |
| @babel/plugin-transform-computed-properties | 7.27.1 | MIT |
| @babel/plugin-transform-destructuring | 7.28.0 | MIT |
| @babel/plugin-transform-export-namespace-from | 7.27.1 | MIT |
| @babel/plugin-transform-flow-strip-types | 7.27.1 | MIT |
| @babel/plugin-transform-for-of | 7.27.1 | MIT |
| @babel/plugin-transform-function-name | 7.27.1 | MIT |
| @babel/plugin-transform-literals | 7.27.1 | MIT |
| @babel/plugin-transform-logical-assignment-operators | 7.27.1 | MIT |
| @babel/plugin-transform-modules-commonjs | 7.27.1 | MIT |
| @babel/plugin-transform-named-capturing-groups-regex | 7.27.1 | MIT |
| @babel/plugin-transform-nullish-coalescing-operator | 7.27.1 | MIT |
| @babel/plugin-transform-numeric-separator | 7.27.1 | MIT |
| @babel/plugin-transform-object-rest-spread | 7.28.0 | MIT |
| @babel/plugin-transform-optional-catch-binding | 7.27.1 | MIT |
| @babel/plugin-transform-optional-chaining | 7.27.1 | MIT |
| @babel/plugin-transform-parameters | 7.27.7 | MIT |
| @babel/plugin-transform-private-methods | 7.27.1 | MIT |
| @babel/plugin-transform-private-property-in-object | 7.27.1 | MIT |
| @babel/plugin-transform-react-display-name | 7.28.0 | MIT |
| @babel/plugin-transform-react-jsx | 7.27.1 | MIT |
| @babel/plugin-transform-react-jsx-development | 7.27.1 | MIT |
| @babel/plugin-transform-react-jsx-self | 7.27.1 | MIT |
| @babel/plugin-transform-react-jsx-source | 7.27.1 | MIT |
| @babel/plugin-transform-react-pure-annotations | 7.27.1 | MIT |
| @babel/plugin-transform-regenerator | 7.28.0 | MIT |
| @babel/plugin-transform-runtime | 7.28.0 | MIT |
| @babel/plugin-transform-shorthand-properties | 7.27.1 | MIT |
| @babel/plugin-transform-spread | 7.27.1 | MIT |
| @babel/plugin-transform-sticky-regex | 7.27.1 | MIT |
| @babel/plugin-transform-template-literals | 7.29.7 | MIT |
| @babel/plugin-transform-typescript | 7.28.0 | MIT |
| @babel/plugin-transform-unicode-regex | 7.27.1 | MIT |
| @babel/preset-react | 7.27.1 | MIT |
| @babel/preset-typescript | 7.27.1 | MIT |
| @babel/runtime | 7.27.6 | MIT |
| @babel/template | 7.27.2 | MIT |
| @babel/traverse | 7.28.0 | MIT |
| @babel/traverse--for-generate-function-map | 7.28.0 | MIT |
| @babel/types | 7.28.0 | MIT |
| @expo/cli | 0.24.18 | MIT |
| @expo/code-signing-certificates | 0.0.5 | MIT |
| @expo/config | 11.0.13 | MIT |
| @expo/config-plugins | 10.1.2 | MIT |
| @expo/config-types | 53.0.5 | MIT |
| @expo/devcert | 1.2.0 | MIT |
| @expo/env | 1.0.7 | MIT |
| @expo/fingerprint | 0.13.4 | MIT |
| @expo/image-utils | 0.7.6 | MIT |
| @expo/json-file | 9.1.5 | MIT |
| @expo/metro-config | 0.20.17 | MIT |
| @expo/metro-runtime | 3.1.3 | MIT |
| @expo/osascript | 2.2.5 | MIT |
| @expo/package-manager | 1.8.6 | MIT |
| @expo/plist | 0.3.5 | MIT |
| @expo/prebuild-config | 9.0.10 | MIT |
| @expo/prebuild-config | 9.0.12 | MIT |
| @expo/sdk-runtime-versions | 1.0.0 | MIT |
| @expo/spawn-async | 1.7.2 | MIT |
| @expo/sudo-prompt | 9.3.2 | MIT |
| @expo/vector-icons | 14.1.0 | MIT |
| @expo/ws-tunnel | 1.0.6 | MIT |
| @expo/xcpretty | 4.3.2 | BSD-3-Clause |
| @isaacs/cliui | 8.0.2 | ISC |
| @isaacs/fs-minipass | 4.0.1 | ISC |
| @isaacs/ttlcache | 1.4.1 | ISC |
| @istanbuljs/load-nyc-config | 1.1.0 | ISC |
| @istanbuljs/schema | 0.1.3 | MIT |
| @jest/create-cache-key-function | 29.7.0 | MIT |
| @jest/environment | 29.7.0 | MIT |
| @jest/fake-timers | 29.7.0 | MIT |
| @jest/schemas | 29.6.3 | MIT |
| @jest/transform | 29.7.0 | MIT |
| @jest/types | 29.6.3 | MIT |
| @jridgewell/gen-mapping | 0.3.12 | MIT |
| @jridgewell/resolve-uri | 3.1.2 | MIT |
| @jridgewell/source-map | 0.3.11 | MIT |
| @jridgewell/sourcemap-codec | 1.5.4 | MIT |
| @jridgewell/trace-mapping | 0.3.29 | MIT |
| @mapbox/geojson-rewind | 0.5.2 | ISC |
| @mapbox/jsonlint-lines-primitives | 2.0.3 | MIT |
| @mapbox/point-geometry | 0.1.0 | ISC |
| @mapbox/tiny-sdf | 2.3.0 | BSD-2-Clause |
| @mapbox/unitbezier | 0.0.1 | BSD-2-Clause |
| @mapbox/vector-tile | 1.3.1 | BSD-3-Clause |
| @mapbox/whoots-js | 3.1.0 | ISC |
| @maplibre/maplibre-gl-style-spec | 23.3.0 | ISC |
| @maplibre/maplibre-react-native | 10.4.2 | MIT |
| @noble/ciphers | 1.3.0 | MIT |
| @noble/curves | 1.9.7 | MIT |
| @noble/hashes | 1.8.0 | MIT |
| @pkgjs/parseargs | 0.11.0 | MIT |
| @react-native-async-storage/async-storage | 2.1.2 | MIT |
| @react-native/assets-registry | 0.79.5 | MIT |
| @react-native/babel-plugin-codegen | 0.79.5 | MIT |
| @react-native/babel-preset | 0.79.5 | MIT |
| @react-native/codegen | 0.79.5 | MIT |
| @react-native/community-cli-plugin | 0.79.5 | MIT |
| @react-native/debugger-frontend | 0.79.5 | BSD-3-Clause |
| @react-native/dev-middleware | 0.79.5 | MIT |
| @react-native/gradle-plugin | 0.79.5 | MIT |
| @react-native/js-polyfills | 0.79.5 | MIT |
| @react-native/normalize-colors | 0.74.89 | MIT |
| @react-native/normalize-colors | 0.79.5 | MIT |
| @react-native/normalize-colors | 0.79.6 | MIT |
| @react-native/virtualized-lists | 0.79.5 | MIT |
| @sinclair/typebox | 0.27.8 | MIT |
| @sinonjs/commons | 3.0.1 | BSD-3-Clause |
| @sinonjs/fake-timers | 10.3.0 | BSD-3-Clause |
| @turf/distance | 7.4.0 | MIT |
| @turf/helpers | 7.4.0 | MIT |
| @turf/invariant | 7.4.0 | MIT |
| @turf/length | 7.4.0 | MIT |
| @turf/meta | 7.4.0 | MIT |
| @turf/nearest-point-on-line | 7.4.0 | MIT |
| @types/babel__core | 7.20.5 | MIT |
| @types/babel__generator | 7.27.0 | MIT |
| @types/babel__template | 7.4.4 | MIT |
| @types/babel__traverse | 7.20.7 | MIT |
| @types/geojson | 7946.0.16 | MIT |
| @types/geojson-vt | 3.2.5 | MIT |
| @types/graceful-fs | 4.1.9 | MIT |
| @types/istanbul-lib-coverage | 2.0.6 | MIT |
| @types/istanbul-lib-report | 3.0.3 | MIT |
| @types/istanbul-reports | 3.0.4 | MIT |
| @types/leaflet | 1.9.22 | MIT |
| @types/mapbox__point-geometry | 0.1.4 | MIT |
| @types/mapbox__vector-tile | 1.3.4 | MIT |
| @types/node | 24.0.10 | MIT |
| @types/pako | 2.0.4 | MIT |
| @types/pbf | 3.0.5 | MIT |
| @types/stack-utils | 2.0.3 | MIT |
| @types/supercluster | 7.1.3 | MIT |
| @types/yargs | 17.0.33 | MIT |
| @types/yargs-parser | 21.0.3 | MIT |
| @urql/core | 5.2.0 | MIT |
| @urql/exchange-retry | 1.3.2 | MIT |
| @xmldom/xmldom | 0.8.10 | MIT |
| abort-controller | 3.0.0 | MIT |
| accepts | 1.3.8 | MIT |
| acorn | 8.19.0 | MIT |
| agent-base | 7.1.3 | MIT |
| anser | 1.4.10 | MIT |
| ansi-escapes | 4.3.2 | MIT |
| ansi-regex | 4.1.1 | MIT |
| ansi-regex | 5.0.1 | MIT |
| ansi-regex | 6.1.0 | MIT |
| ansi-styles | 3.2.1 | MIT |
| ansi-styles | 4.3.0 | MIT |
| ansi-styles | 5.2.0 | MIT |
| ansi-styles | 6.2.1 | MIT |
| any-promise | 1.3.0 | MIT |
| anymatch | 3.1.3 | ISC |
| arg | 5.0.2 | MIT |
| argparse | 1.0.10 | MIT |
| argparse | 2.0.1 | Python-2.0 |
| array-flatten | 1.1.1 | MIT |
| asap | 2.0.6 | MIT |
| async-limiter | 1.0.1 | MIT |
| await-lock | 2.2.2 | MIT |
| babel-jest | 29.7.0 | MIT |
| babel-plugin-istanbul | 6.1.1 | BSD-3-Clause |
| babel-plugin-jest-hoist | 29.6.3 | MIT |
| babel-plugin-polyfill-corejs2 | 0.4.14 | MIT |
| babel-plugin-polyfill-corejs3 | 0.13.0 | MIT |
| babel-plugin-polyfill-regenerator | 0.6.5 | MIT |
| babel-plugin-react-native-web | 0.19.13 | MIT |
| babel-plugin-syntax-hermes-parser | 0.25.1 | MIT |
| babel-plugin-transform-flow-enums | 0.0.2 | MIT |
| babel-preset-current-node-syntax | 1.1.0 | MIT |
| babel-preset-expo | 13.2.3 | MIT |
| babel-preset-jest | 29.6.3 | MIT |
| balanced-match | 1.0.2 | MIT |
| base64-js | 1.5.1 | MIT |
| better-opn | 3.0.2 | MIT |
| big-integer | 1.6.52 | Unlicense |
| body-parser | 1.20.9 | MIT |
| bplist-creator | 0.1.0 | MIT |
| bplist-parser | 0.3.1 | MIT |
| bplist-parser | 0.3.2 | MIT |
| brace-expansion | 1.1.12 | MIT |
| brace-expansion | 2.0.2 | MIT |
| braces | 3.0.3 | MIT |
| browserslist | 4.25.1 | MIT |
| bser | 2.1.1 | Apache-2.0 |
| buffer | 5.7.1 | MIT |
| buffer-from | 1.1.2 | MIT |
| bytes | 3.1.2 | MIT |
| call-bind-apply-helpers | 1.0.2 | MIT |
| call-bound | 1.0.4 | MIT |
| caller-callsite | 2.0.0 | MIT |
| caller-path | 2.0.0 | MIT |
| callsites | 2.0.0 | MIT |
| camelcase | 5.3.1 | MIT |
| camelcase | 6.3.0 | MIT |
| caniuse-lite | 1.0.30001726 | CC-BY-4.0 |
| chalk | 2.4.2 | MIT |
| chalk | 4.1.2 | MIT |
| chownr | 3.0.0 | BlueOak-1.0.0 |
| chrome-launcher | 0.15.2 | Apache-2.0 |
| chromium-edge-launcher | 0.2.0 | Apache-2.0 |
| ci-info | 2.0.0 | MIT |
| ci-info | 3.9.0 | MIT |
| cli-cursor | 2.1.0 | MIT |
| cli-spinners | 2.9.2 | MIT |
| cliui | 6.0.0 | ISC |
| cliui | 8.0.1 | ISC |
| clone | 1.0.4 | MIT |
| color-convert | 1.9.3 | MIT |
| color-convert | 2.0.1 | MIT |
| color-name | 1.1.3 | MIT |
| color-name | 1.1.4 | MIT |
| commander | 12.1.0 | MIT |
| commander | 2.20.3 | MIT |
| commander | 4.1.1 | MIT |
| commander | 7.2.0 | MIT |
| compressible | 2.0.18 | MIT |
| compression | 1.8.0 | MIT |
| concat-map | 0.0.1 | MIT |
| connect | 3.7.0 | MIT |
| content-disposition | 0.5.4 | MIT |
| content-type | 1.0.5 | MIT |
| convert-source-map | 2.0.0 | MIT |
| cookie | 0.7.2 | MIT |
| cookie-signature | 1.0.7 | MIT |
| core-js-compat | 3.43.0 | MIT |
| cosmiconfig | 5.2.1 | MIT |
| cross-fetch | 3.2.0 | MIT |
| cross-spawn | 7.0.6 | MIT |
| crypto-random-string | 2.0.0 | MIT |
| css-in-js-utils | 3.1.0 | MIT |
| debounce | 2.2.0 | MIT |
| debug | 2.6.9 | MIT |
| debug | 3.2.7 | MIT |
| debug | 4.4.1 | MIT |
| decamelize | 1.2.0 | MIT |
| deep-extend | 0.6.0 | MIT |
| deepmerge | 4.3.1 | MIT |
| defaults | 1.0.4 | MIT |
| define-lazy-prop | 2.0.0 | MIT |
| depd | 2.0.0 | MIT |
| destroy | 1.2.0 | MIT |
| detect-libc | 1.0.3 | Apache-2.0 |
| dijkstrajs | 1.0.3 | MIT |
| dotenv | 16.4.7 | BSD-2-Clause |
| dotenv-expand | 11.0.7 | BSD-2-Clause |
| dunder-proto | 1.0.1 | MIT |
| earcut | 3.2.4 | ISC |
| eastasianwidth | 0.2.0 | MIT |
| ee-first | 1.1.1 | MIT |
| electron-to-chromium | 1.5.179 | ISC |
| emoji-regex | 8.0.0 | MIT |
| emoji-regex | 9.2.2 | MIT |
| encodeurl | 1.0.2 | MIT |
| encodeurl | 2.0.0 | MIT |
| encodeurl | 2.0.1 | MIT |
| env-editor | 0.4.2 | MIT |
| error-ex | 1.3.2 | MIT |
| error-stack-parser | 2.1.4 | MIT |
| es-define-property | 1.0.1 | MIT |
| es-errors | 1.3.0 | MIT |
| es-object-atoms | 1.1.1 | MIT |
| escalade | 3.2.0 | MIT |
| escape-html | 1.0.3 | MIT |
| escape-string-regexp | 1.0.5 | MIT |
| escape-string-regexp | 2.0.0 | MIT |
| escape-string-regexp | 4.0.0 | MIT |
| esprima | 4.0.1 | BSD-2-Clause |
| etag | 1.8.1 | MIT |
| event-target-shim | 5.0.1 | MIT |
| eventemitter3 | 4.0.7 | MIT |
| exec-async | 2.2.0 | MIT |
| expo | 53.0.17 | MIT |
| expo-application | 6.1.5 | MIT |
| expo-asset | 11.1.7 | MIT |
| expo-audio | 0.4.9 | MIT |
| expo-battery | 9.1.4 | MIT |
| expo-camera | 16.1.11 | MIT |
| expo-clipboard | 7.1.5 | MIT |
| expo-constants | 17.1.7 | MIT |
| expo-crypto | 14.1.5 | MIT |
| expo-document-picker | 13.1.6 | MIT |
| expo-file-system | 18.1.11 | MIT |
| expo-font | 13.3.2 | MIT |
| expo-image-loader | 5.1.0 | MIT |
| expo-image-manipulator | 13.1.7 | MIT |
| expo-image-picker | 16.1.4 | MIT |
| expo-intent-launcher | 12.1.5 | MIT |
| expo-keep-awake | 14.1.4 | MIT |
| expo-location | 18.1.6 | MIT |
| expo-modules-autolinking | 2.1.13 | MIT |
| expo-modules-core | 2.4.2 | MIT |
| expo-secure-store | 14.2.4 | MIT |
| expo-sensors | 14.1.4 | MIT |
| expo-sharing | 13.1.5 | MIT |
| expo-speech | 13.1.7 | MIT |
| expo-speech-recognition | 2.1.5 | MIT |
| expo-splash-screen | 0.30.10 | MIT |
| expo-sqlite | 15.2.14 | MIT |
| expo-status-bar | 1.11.1 | MIT |
| exponential-backoff | 3.1.2 | Apache-2.0 |
| express | 4.22.3 | MIT |
| fast-base64-decode | 1.0.0 | MIT |
| fast-json-stable-stringify | 2.1.0 | MIT |
| fast-png | 6.2.0 | MIT |
| fb-watchman | 2.0.2 | Apache-2.0 |
| fbjs | 3.0.5 | MIT |
| fbjs-css-vars | 1.0.2 | MIT |
| fflate | 0.8.3 | MIT |
| fill-range | 7.1.1 | MIT |
| finalhandler | 1.1.2 | MIT |
| finalhandler | 1.3.2 | MIT |
| find-up | 4.1.0 | MIT |
| find-up | 5.0.0 | MIT |
| flow-enums-runtime | 0.0.6 | MIT |
| fontfaceobserver | 2.3.0 | BSD-2-Clause |
| foreground-child | 3.3.1 | ISC |
| forwarded | 0.2.0 | MIT |
| freeport-async | 2.0.0 | MIT |
| fresh | 0.5.2 | MIT |
| fs.realpath | 1.0.0 | ISC |
| fsevents | 2.3.3 | MIT |
| function-bind | 1.1.2 | MIT |
| fzstd | 0.1.1 | MIT |
| gensync | 1.0.0-beta.2 | MIT |
| geojson-vt | 4.0.3 | ISC |
| get-caller-file | 2.0.5 | ISC |
| get-intrinsic | 1.3.0 | MIT |
| get-package-type | 0.1.0 | MIT |
| get-proto | 1.0.1 | MIT |
| get-stream | 6.0.1 | MIT |
| getenv | 2.0.0 | MIT |
| gl-matrix | 3.4.4 | MIT |
| glob | 10.4.5 | ISC |
| glob | 7.1.6 | ISC |
| global-prefix | 4.0.0 | MIT |
| gopd | 1.2.0 | MIT |
| graceful-fs | 4.2.11 | ISC |
| graphql | 15.8.0 | MIT |
| has-flag | 3.0.0 | MIT |
| has-flag | 4.0.0 | MIT |
| has-symbols | 1.1.0 | MIT |
| hasown | 2.0.2 | MIT |
| hermes-estree | 0.25.1 | MIT |
| hermes-estree | 0.28.1 | MIT |
| hermes-parser | 0.25.1 | MIT |
| hermes-parser | 0.28.1 | MIT |
| hosted-git-info | 7.0.2 | ISC |
| http-errors | 2.0.0 | MIT |
| http-errors | 2.0.1 | MIT |
| https-proxy-agent | 7.0.6 | MIT |
| hyphenate-style-name | 1.1.0 | BSD-3-Clause |
| iconv-lite | 0.4.24 | MIT |
| ieee754 | 1.2.1 | BSD-3-Clause |
| ignore | 5.3.2 | MIT |
| image-size | 1.2.1 | MIT |
| import-fresh | 2.0.0 | MIT |
| imurmurhash | 0.1.4 | MIT |
| inflight | 1.0.6 | ISC |
| inherits | 2.0.4 | ISC |
| ini | 1.3.8 | ISC |
| ini | 4.1.3 | ISC |
| inline-style-prefixer | 7.0.1 | MIT |
| invariant | 2.2.4 | MIT |
| iobuffer | 5.4.0 | MIT |
| ipaddr.js | 1.9.1 | MIT |
| is-arrayish | 0.2.1 | MIT |
| is-core-module | 2.16.1 | MIT |
| is-directory | 0.3.1 | MIT |
| is-docker | 2.2.1 | MIT |
| is-fullwidth-code-point | 3.0.0 | MIT |
| is-number | 7.0.0 | MIT |
| is-plain-obj | 2.1.0 | MIT |
| is-wsl | 2.2.0 | MIT |
| isexe | 2.0.0 | ISC |
| isexe | 3.1.5 | BlueOak-1.0.0 |
| istanbul-lib-coverage | 3.2.2 | BSD-3-Clause |
| istanbul-lib-instrument | 5.2.1 | BSD-3-Clause |
| jackspeak | 3.4.3 | BlueOak-1.0.0 |
| jest-environment-node | 29.7.0 | MIT |
| jest-get-type | 29.6.3 | MIT |
| jest-haste-map | 29.7.0 | MIT |
| jest-message-util | 29.7.0 | MIT |
| jest-mock | 29.7.0 | MIT |
| jest-regex-util | 29.6.3 | MIT |
| jest-util | 29.7.0 | MIT |
| jest-validate | 29.7.0 | MIT |
| jest-worker | 29.7.0 | MIT |
| jimp-compact | 0.16.1 | MIT |
| js-tokens | 4.0.0 | MIT |
| js-yaml | 3.14.1 | MIT |
| js-yaml | 4.1.0 | MIT |
| jsc-safe-url | 0.2.4 | 0BSD |
| jsesc | 3.0.2 | MIT |
| jsesc | 3.1.0 | MIT |
| json-parse-better-errors | 1.0.2 | MIT |
| json-stringify-pretty-compact | 4.0.0 | MIT |
| json5 | 2.2.3 | MIT |
| kdbush | 4.1.0 | ISC |
| kind-of | 6.0.3 | MIT |
| kleur | 3.0.3 | MIT |
| lan-network | 0.1.7 | MIT |
| leven | 3.1.0 | MIT |
| lighthouse-logger | 1.4.2 | Apache-2.0 |
| llama.rn | 0.9.3 | MIT |
| lightningcss | 1.27.0 | MPL-2.0 |
| lightningcss-darwin-arm64 | 1.27.0 | MPL-2.0 |
| lightningcss-darwin-x64 | 1.27.0 | MPL-2.0 |
| lightningcss-freebsd-x64 | 1.27.0 | MPL-2.0 |
| lightningcss-linux-arm-gnueabihf | 1.27.0 | MPL-2.0 |
| lightningcss-linux-arm64-gnu | 1.27.0 | MPL-2.0 |
| lightningcss-linux-arm64-musl | 1.27.0 | MPL-2.0 |
| lightningcss-linux-x64-gnu | 1.27.0 | MPL-2.0 |
| lightningcss-linux-x64-musl | 1.27.0 | MPL-2.0 |
| lightningcss-win32-arm64-msvc | 1.27.0 | MPL-2.0 |
| lightningcss-win32-x64-msvc | 1.27.0 | MPL-2.0 |
| lines-and-columns | 1.2.4 | MIT |
| locate-path | 5.0.0 | MIT |
| locate-path | 6.0.0 | MIT |
| lodash.debounce | 4.0.8 | MIT |
| lodash.throttle | 4.1.1 | MIT |
| log-symbols | 2.2.0 | MIT |
| loose-envify | 1.4.0 | MIT |
| lru-cache | 10.4.3 | ISC |
| lru-cache | 5.1.1 | ISC |
| makeerror | 1.0.12 | BSD-3-Clause |
| maplibre-gl | 5.6.1 | BSD-3-Clause |
| marky | 1.3.0 | Apache-2.0 |
| math-intrinsics | 1.1.0 | MIT |
| media-typer | 0.3.0 | MIT |
| memoize-one | 5.2.1 | MIT |
| memoize-one | 6.0.0 | MIT |
| merge-descriptors | 1.0.3 | MIT |
| merge-options | 3.0.4 | MIT |
| merge-stream | 2.0.0 | MIT |
| methods | 1.1.2 | MIT |
| metro | 0.82.4 | MIT |
| metro-babel-transformer | 0.82.4 | MIT |
| metro-cache | 0.82.4 | MIT |
| metro-cache-key | 0.82.4 | MIT |
| metro-config | 0.82.4 | MIT |
| metro-core | 0.82.4 | MIT |
| metro-file-map | 0.82.4 | MIT |
| metro-minify-terser | 0.82.4 | MIT |
| metro-resolver | 0.82.4 | MIT |
| metro-runtime | 0.82.4 | MIT |
| metro-source-map | 0.82.4 | MIT |
| metro-symbolicate | 0.82.4 | MIT |
| metro-transform-plugins | 0.82.4 | MIT |
| metro-transform-worker | 0.82.4 | MIT |
| micromatch | 4.0.8 | MIT |
| mime | 1.6.0 | MIT |
| mime-db | 1.52.0 | MIT |
| mime-db | 1.54.0 | MIT |
| mime-types | 2.1.35 | MIT |
| mimic-fn | 1.2.0 | MIT |
| minimatch | 3.1.2 | ISC |
| minimatch | 9.0.5 | ISC |
| minimist | 1.2.8 | MIT |
| minipass | 7.1.2 | ISC |
| minizlib | 3.0.2 | MIT |
| mkdirp | 1.0.4 | MIT |
| mkdirp | 3.0.1 | MIT |
| ms | 2.0.0 | MIT |
| ms | 2.1.3 | MIT |
| murmurhash-js | 1.0.0 | MIT |
| mz | 2.7.0 | MIT |
| nanoid | 3.3.11 | MIT |
| negotiator | 0.6.3 | MIT |
| negotiator | 0.6.4 | MIT |
| nested-error-stacks | 2.0.1 | MIT |
| node-fetch | 2.7.0 | MIT |
| node-forge | 1.3.1 | (BSD-3-Clause OR GPL-2.0) |
| node-int64 | 0.4.0 | MIT |
| node-releases | 2.0.19 | MIT |
| normalize-path | 3.0.0 | MIT |
| npm-package-arg | 11.0.3 | ISC |
| nullthrows | 1.1.1 | MIT |
| ob1 | 0.82.4 | MIT |
| object-assign | 4.1.1 | MIT |
| object-inspect | 1.13.4 | MIT |
| on-finished | 2.3.0 | MIT |
| on-finished | 2.4.1 | MIT |
| on-finished | 2.4.2 | MIT |
| on-headers | 1.0.2 | MIT |
| once | 1.4.0 | ISC |
| onetime | 2.0.1 | MIT |
| onnxruntime-common | 1.24.3 | MIT |
| onnxruntime-react-native | 1.24.3 | MIT |
| open | 7.4.2 | MIT |
| open | 8.4.2 | MIT |
| ora | 3.4.0 | MIT |
| p-limit | 2.3.0 | MIT |
| p-limit | 3.1.0 | MIT |
| p-locate | 4.1.0 | MIT |
| p-locate | 5.0.0 | MIT |
| p-try | 2.2.0 | MIT |
| package-json-from-dist | 1.0.1 | BlueOak-1.0.0 |
| pako | 2.2.0 | (MIT AND Zlib) |
| parse-json | 4.0.0 | MIT |
| parse-png | 2.1.0 | MIT |
| parseurl | 1.3.3 | MIT |
| path-exists | 4.0.0 | MIT |
| path-is-absolute | 1.0.1 | MIT |
| path-key | 3.1.1 | MIT |
| path-parse | 1.0.7 | MIT |
| path-scurry | 1.11.1 | BlueOak-1.0.0 |
| path-to-regexp | 0.1.13 | MIT |
| pbf | 3.3.0 | BSD-3-Clause |
| picocolors | 1.1.1 | ISC |
| picomatch | 2.3.1 | MIT |
| picomatch | 3.0.1 | MIT |
| pirates | 4.0.7 | MIT |
| plist | 3.1.0 | MIT |
| pmtiles | 3.2.0 | BSD-3-Clause |
| pngjs | 3.4.0 | MIT |
| pngjs | 5.0.0 | MIT |
| postcss | 8.4.49 | MIT |
| postcss-value-parser | 4.2.0 | MIT |
| potpack | 2.1.0 | ISC |
| pretty-bytes | 5.6.0 | MIT |
| pretty-format | 29.7.0 | MIT |
| proc-log | 4.2.0 | ISC |
| progress | 2.0.3 | MIT |
| promise | 7.3.1 | MIT |
| promise | 8.3.0 | MIT |
| prompts | 2.4.2 | MIT |
| protocol-buffers-schema | 3.6.1 | MIT |
| proxy-addr | 2.0.8 | MIT |
| punycode | 2.3.1 | MIT |
| qrcode | 1.5.4 | MIT |
| qrcode-terminal | 0.11.0 | Apache-2.0 |
| qs | 6.16.2 | BSD-3-Clause |
| queue | 6.0.2 | MIT |
| quickselect | 3.0.0 | ISC |
| range-parser | 1.2.1 | MIT |
| raw-body | 2.5.3 | MIT |
| rc | 1.2.8 | (BSD-2-Clause OR MIT OR Apache-2.0) |
| react | 19.0.0 | MIT |
| react-devtools-core | 6.1.4 | MIT |
| react-dom | 19.0.0 | MIT |
| react-is | 18.3.1 | MIT |
| react-native | 0.79.5 | MIT |
| react-native-ble-plx | 3.5.1 | MIT |
| react-native-edge-to-edge | 1.6.0 | MIT |
| react-native-get-random-values | 1.11.0 | MIT |
| react-native-is-edge-to-edge | 1.1.7 | MIT |
| react-native-is-edge-to-edge | 1.3.1 | MIT |
| react-native-keyboard-controller | 1.17.5 | MIT |
| react-native-reanimated | 3.17.5 | MIT |
| react-native-safe-area-context | 5.4.0 | MIT |
| react-native-tcp-socket | 6.4.3 | MIT |
| react-native-web | 0.20.0 | MIT |
| react-refresh | 0.14.2 | MIT |
| regenerate | 1.4.2 | MIT |
| regenerate-unicode-properties | 10.2.0 | MIT |
| regenerator-runtime | 0.13.11 | MIT |
| regexpu-core | 6.2.0 | MIT |
| regjsgen | 0.8.0 | MIT |
| regjsparser | 0.12.0 | BSD-2-Clause |
| require-directory | 2.1.1 | MIT |
| require-from-string | 2.0.2 | MIT |
| require-main-filename | 2.0.0 | ISC |
| requireg | 0.2.2 | MIT |
| resolve | 1.22.10 | MIT |
| resolve | 1.7.1 | MIT |
| resolve-from | 3.0.0 | MIT |
| resolve-from | 5.0.0 | MIT |
| resolve-protobuf-schema | 2.1.0 | MIT |
| resolve-workspace-root | 2.0.0 | MIT |
| resolve.exports | 2.0.3 | MIT |
| restore-cursor | 2.0.0 | MIT |
| rimraf | 3.0.2 | ISC |
| rw | 1.3.3 | BSD-3-Clause |
| safe-buffer | 5.2.1 | MIT |
| safer-buffer | 2.1.2 | MIT |
| sax | 1.4.1 | ISC |
| scheduler | 0.25.0 | MIT |
| semver | 6.3.1 | ISC |
| semver | 7.7.2 | ISC |
| semver | 7.8.6 | ISC |
| send | 0.19.0 | MIT |
| send | 0.19.1 | MIT |
| send | 0.19.2 | MIT |
| serialize-error | 2.1.0 | MIT |
| serve-static | 1.16.2 | MIT |
| set-blocking | 2.0.0 | ISC |
| setimmediate | 1.0.5 | MIT |
| setprototypeof | 1.2.0 | ISC |
| shebang-command | 2.0.0 | MIT |
| shebang-regex | 3.0.0 | MIT |
| shell-quote | 1.8.3 | MIT |
| side-channel | 1.1.1 | MIT |
| side-channel-list | 1.0.1 | MIT |
| side-channel-map | 1.0.1 | MIT |
| side-channel-weakmap | 1.0.2 | MIT |
| signal-exit | 3.0.7 | ISC |
| signal-exit | 4.1.0 | ISC |
| simple-plist | 1.3.1 | MIT |
| sisteransi | 1.0.5 | MIT |
| slash | 3.0.0 | MIT |
| slugify | 1.6.6 | MIT |
| source-map | 0.5.7 | BSD-3-Clause |
| source-map | 0.6.1 | BSD-3-Clause |
| source-map-js | 1.2.1 | BSD-3-Clause |
| source-map-support | 0.5.21 | MIT |
| sprintf-js | 1.0.3 | BSD-3-Clause |
| stack-utils | 2.0.6 | MIT |
| stackframe | 1.3.4 | MIT |
| stacktrace-parser | 0.1.11 | MIT |
| statuses | 1.5.0 | MIT |
| statuses | 2.0.1 | MIT |
| statuses | 2.0.2 | MIT |
| stream-buffers | 2.2.0 | Unlicense |
| string-width | 4.2.3 | MIT |
| string-width | 5.1.2 | MIT |
| string-width-cjs | 4.2.3 | MIT |
| strip-ansi | 5.2.0 | MIT |
| strip-ansi | 6.0.1 | MIT |
| strip-ansi | 7.1.0 | MIT |
| strip-ansi-cjs | 6.0.1 | MIT |
| strip-json-comments | 2.0.1 | MIT |
| structured-headers | 0.4.1 | MIT |
| styleq | 0.1.3 | MIT |
| sucrase | 3.35.0 | MIT |
| supercluster | 8.0.1 | ISC |
| supports-color | 5.5.0 | MIT |
| supports-color | 7.2.0 | MIT |
| supports-color | 8.1.1 | MIT |
| supports-hyperlinks | 2.3.0 | MIT |
| supports-preserve-symlinks-flag | 1.0.0 | MIT |
| tar | 7.4.3 | ISC |
| temp-dir | 2.0.0 | MIT |
| terminal-link | 2.1.1 | MIT |
| terser | 5.51.2 | BSD-2-Clause |
| test-exclude | 6.0.0 | ISC |
| thenify | 3.3.1 | MIT |
| thenify-all | 1.6.0 | MIT |
| throat | 5.0.0 | MIT |
| tinyqueue | 3.0.0 | ISC |
| tmpl | 1.0.5 | BSD-3-Clause |
| to-regex-range | 5.0.1 | MIT |
| toidentifier | 1.0.1 | MIT |
| tr46 | 0.0.3 | MIT |
| ts-interface-checker | 0.1.13 | Apache-2.0 |
| tslib | 2.8.1 | 0BSD |
| tweetnacl | 1.0.3 | Unlicense |
| type-detect | 4.0.8 | MIT |
| type-fest | 0.21.3 | (MIT OR CC0-1.0) |
| type-fest | 0.7.1 | (MIT OR CC0-1.0) |
| type-is | 1.6.18 | MIT |
| ua-parser-js | 1.0.41 | MIT |
| undici | 6.21.3 | MIT |
| undici-types | 7.8.0 | MIT |
| unicode-canonical-property-names-ecmascript | 2.0.1 | MIT |
| unicode-match-property-ecmascript | 2.0.0 | MIT |
| unicode-match-property-value-ecmascript | 2.2.0 | MIT |
| unicode-property-aliases-ecmascript | 2.1.0 | MIT |
| unique-string | 2.0.0 | MIT |
| unpipe | 1.0.0 | MIT |
| update-browserslist-db | 1.1.3 | MIT |
| utils-merge | 1.0.1 | MIT |
| uuid | 7.0.3 | MIT |
| validate-npm-package-name | 5.0.1 | ISC |
| vary | 1.1.2 | MIT |
| vlq | 1.0.1 | MIT |
| vt-pbf | 3.1.3 | MIT |
| walker | 1.0.8 | Apache-2.0 |
| wcwidth | 1.0.1 | MIT |
| webidl-conversions | 3.0.1 | BSD-2-Clause |
| webidl-conversions | 5.0.0 | BSD-2-Clause |
| whatwg-fetch | 3.6.20 | MIT |
| whatwg-url | 5.0.0 | MIT |
| whatwg-url-without-unicode | 8.0.0-3 | MIT |
| which | 2.0.2 | ISC |
| which | 4.0.0 | ISC |
| which-module | 2.0.1 | ISC |
| wonka | 6.3.5 | MIT |
| wrap-ansi | 6.2.0 | MIT |
| wrap-ansi | 7.0.0 | MIT |
| wrap-ansi | 8.1.0 | MIT |
| wrap-ansi-cjs | 7.0.0 | MIT |
| wrappy | 1.0.2 | ISC |
| write-file-atomic | 4.0.2 | ISC |
| ws | 6.2.3 | MIT |
| ws | 7.5.10 | MIT |
| ws | 7.5.13 | MIT |
| ws | 8.18.3 | MIT |
| xcode | 3.0.1 | Apache-2.0 |
| xml2js | 0.6.0 | MIT |
| xmlbuilder | 11.0.1 | MIT |
| xmlbuilder | 15.1.1 | MIT |
| y18n | 4.0.3 | ISC |
| y18n | 5.0.8 | ISC |
| yallist | 3.1.1 | ISC |
| yallist | 5.0.0 | BlueOak-1.0.0 |
| yargs | 15.4.1 | MIT |
| yargs | 17.7.2 | MIT |
| yargs-parser | 18.1.3 | ISC |
| yargs-parser | 21.1.1 | ISC |
| yocto-queue | 0.1.0 | MIT |

## How to complete this file

1. After `npm ci`, run `node scripts/build_license_inventory.mjs`. Review every missing/platform-specific entry in the generated inventory; the generated file is not a complete native/data compliance audit.
2. Add the native-library notices from step above.
3. Shown in the app under About → Licenses (`LicensesScreen`).
