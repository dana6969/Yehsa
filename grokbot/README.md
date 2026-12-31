# Yehsa R19.3 — Android handoff

## Start here

Build one signed, downloadable update for Dana Ashey. Keep the working R19.2 app, its identity, local data, companion memory, downloaded content and Maine-to-Florida cellular messaging intact. No uninstall, reset, forced pairing, new signing key, simulation presented as production functionality, or publication without owner approval.

This handoff integrates the December 22 transfer commit `7721e314d33fff111a114454837d69402a5ade32` (branch `cursor/yehsa-r19-transfer`). It is not a replacement for any newer unpublished release source: compare it with the actual release build record and reconcile newer changes before signing. The original APK inspected was versionName 1.0.0, versionCode 2, package `com.dana6969.axi0net`, 385620058 bytes, SHA-256 `e785cb6d1e5feca8adccdc5e60b8b463587761ad6652dfe3c9b72acf1397bf38`. Its embedded signer certificate metadata SHA-256 was `f193d827f12bf8f3ecfd2df65ff8ab95c4ae803d298c63a48ba428be6c9e0de3`; cryptographic verification still requires Android build tools.

## What changed

- Ask: exact premise reasoning, missing/contradictory premises, tighter routing, honest timeout and source diagnostics; retain companion learning, corrections, privacy controls, voice, and backup/restore.
- Field and Hunt: hide redundant map controls, collapse Hunt HUD, validate location freshness/accuracy and waypoint coordinates, use only consented GPS, preserve downloaded maps, switch tools from one browsable command hub.
- People: readable thread, latest-message button, stable reading position, multiline composer, per-contact drafts and guarded sends; protect backup and online-restart lifecycle.
- Research: explicit Library of Congress and Europe PMC catalog requests, source-labeled results; never label a catalog hit a downloaded or verified full document. Test real requests on a connected device.
- Settings: grouped navigation, compact searchable license inventory, real Android version and build commit, truthful offline diagnostics. Preserve citations and notices. Inventory contains 322 unique notice texts covering 666 installed non-development package versions, with 90 missing/platform-specific notice review entries (counts are not an estimate of proprietary code).
- Release configuration: R19.3, versionName 19.3.0, versionCode 3, existing app ID/project. Verify final effective configuration and original signing credentials; if actual installed code is higher, increment accordingly. Check the blocked overlay permission does not break an actual intended native feature.
- Evaluation: 84,000 deterministic generated source-level scenarios in 12 families (1,000× the earlier 84-case count); separate existing 411-question gate passed locally: 349 correct, 62 appropriate abstentions, zero wrong, zero unnecessary refusals. Generated cases are not 84,000 independent user/phone trials, a 1,000× knowledge corpus, or accuracy guarantees.

## Release checks (required before signing)

From a clean, disposable checkout of the integrated commit with Node 24, Android SDK/build-tools, and original authorized build credentials:

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm test
npm run test:scale
node eval/run.mjs
node eval/gate.mjs
bash grokbot/checks.sh
```

The last script includes Expo prebuild; use a disposable copy if native directories are tracked (YEHSA_DISPOSABLE=1). Review generated manifest, package ID, version, permissions, native modules, asset manifest and map packs. Regenerate the npm notice inventory when dependencies change (`npm run licenses:collect`); separately verify Android/Gradle, bundled fonts, data, maps, books, assets and third-party notices. Do not delete required copyright/license notices. The npm inventory is not a complete license clearance or a measure of MIT source lines. Verify any APK build-service version override and keep the previous signer. Never disclose credentials.

Use existing EAS production APK profile only after verifying its original signer and project. Build a privately shared candidate; do not publish a production release or spend money without permission. Compare against the actual previously installed APK:

```sh
python3 grokbot/check-apk.py /path/to/original.apk /path/to/update.apk
```

## Real-device acceptance checklist

- Verify original and candidate signatures with apksigner; package ID, versionCode, versionName and APK SHA-256.
- On two consenting physical Android phones, update one in place (never uninstall). Confirm peer key fingerprints privately, verified contacts, saved chat, offline outbox, delivery both directions, and older/newer protocol compatibility. Test Wi-Fi/Bluetooth disabled with cellular, offline queue and reconnect, background/reboot, keyboard and small-screen readability. Check actual message display on both phones, not relay acceptance alone. Upgrade the second only after the first passes.
- Confirm existing notes, companion memory/corrections and forgetting; encrypted backup export/restore on expendable test data, wrong passphrase and identity-change confirmations. Never restore over owner's data just to test an upgrade.
- Exercise all visible command hub destinations; no fake tool results. Test SOS without placing a real emergency call. Confirm navigation and permission denial, offline library and map packs, map clutter and GPS age/accuracy when outdoors and no-service. Confirm Hunt tracking, coordinates and waypoint behavior.
- Exercise Ask offline, speech and interrupted voice, document results and source link; explicit catalog examples: “download Library of Congress: historic maps” and “download Europe PMC: sleep research”. Verify actual returned records, attribution, timeout and unavailable-source behavior. Do not bypass authentication or access controls.
- Run Settings' AI speed test in airplane mode; record cold startup, first and complete reply, RAM/storage, accuracy and actual device battery use. Repeat on a slower phone. Check APK size, disk requirements and startup before/after optional downloads. No speed claims from host-only benchmarks.
- Expand knowledge using lawful sources, with provenance, deduplication, storage budgets and optional download packs; validate real held-out questions rather than artificially padding source lines. Literal 1,000× corpus expansion is not implemented in this handoff.
- If a check fails, stop before release, fix and retest. Return the exact integrated commit, original and candidate version codes, signature comparison, all test totals and failures/skips, device/OS, remaining risks, checksum, and private signed APK link.

No signed candidate or physical-phone test was produced by this source handoff. See docs/companion-checks.md for the prior companion acceptance checks.
