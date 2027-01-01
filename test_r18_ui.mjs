// R18 UI model: Connect compartments, field profiles, map freshness. No React Native.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { COMPARTMENTS, chatPreview, confirmCopy, conversationLayout } from "./symbolic/connect_view.js";
import { ACTIVITY_PROFILES, arrangeField, toggleFavorite, toggleCollapsed } from "./symbolic/activity_profile.js";
import { mapFreshness, nextSheetFraction, huntMapShare, huntCoverageAt, huntTopChrome, windFreshness, lightFreshness, LIVE_MS } from "./symbolic/map_chrome.js";
import * as nav from "./src/phone/nav_model.js";

const FIELD_GROUPS = [
  { id: "everyday", label: "Everyday", tiles: [{ id: "pictures", label: "Pictures" }, { id: "weather", label: "Weather" }, { id: "radio", label: "Radio" }, { id: "calculator", label: "Calculator" }] },
  { id: "hunt-wild", label: "Hunt", tiles: [{ id: "before", label: "Before" }, { id: "sightings", label: "Sightings" }, { id: "ballistics", label: "Ballistics" }, { id: "wind", label: "Wind" }] },
  { id: "more", label: "More", tiles: [{ id: "identify", label: "Identify" }, { id: "compass", label: "Compass" }] },
  { id: "safety", label: "Safety", tiles: [{ id: "first-aid", label: "First aid" }, { id: "kit", label: "Kit" }, { id: "sos", label: "SOS" }] }
];

test("Connect is four compartments and a full-screen thread", () => {
  assert.deepEqual(COMPARTMENTS.map((item) => item.id), ["chats", "contacts", "groups", "connection"]);
  const preview = chatPreview({ id: "c1", name: "Sam", messages: [{ id: "m", mine: false, text: "hello", ts: 10, status: "received" }] }, 20);
  assert.equal(preview.preview, "hello");
  assert.equal(preview.mine, false);
  const layout = conversationLayout();
  assert.equal(layout.history, "flex");
  assert.equal(layout.composer, "pinned");
  assert.equal(layout.nestedScroll, false);
  assert.equal(layout.minTargetDp, 48);
  assert.equal(layout.header, "hidden");
  assert.equal(layout.minHeight, 0);
  assert.match(confirmCopy("delete-thread").confirm, /Delete/);
  assert.match(confirmCopy("remove-contact").body, /this phone/);
  assert.match(confirmCopy("sos-location").title, /location/i);
  const chat = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.match(chat, /COMPARTMENTS/);
  assert.match(chat, /flex: 1/);
  assert.match(chat, /askConfirm\("delete-thread"/);
  assert.match(chat, /askConfirm\("remove-contact"/);
  assert.match(chat, /askConfirm\("sos-location"/);
  assert.match(chat, /diagnostics\(\)/);
  assert.match(chat, /markRead/);
  assert.match(chat, /minHeight: 0/);
  assert.match(chat, /inChat \? null : header/);
});

test("activity profiles reorder shortcuts and do not drop tools", () => {
  assert.equal(ACTIVITY_PROFILES.length, 6);
  const all = arrangeField({ groups: FIELD_GROUPS, profileId: "everyday" });
  const hunt = arrangeField({ groups: FIELD_GROUPS, profileId: "hunting" });
  assert.equal(hunt.sections[0].id, "hunt-wild");
  assert.equal(hunt.toolCount, all.toolCount);
  assert.ok(hunt.favorites.some((tile) => tile.id === "before"));
  const custom = arrangeField({ groups: FIELD_GROUPS, profileId: "custom", favorites: ["kit"] });
  assert.deepEqual(custom.favorites.map((tile) => tile.id), ["kit"]);
  const next = toggleFavorite(["kit"], "kit");
  assert.deepEqual(next, []);
  const collapsed = toggleCollapsed({}, "everyday");
  assert.equal(collapsed.everyday, true);
  assert.equal(toggleCollapsed(collapsed, "everyday").everyday, false);
  const folded = arrangeField({ groups: FIELD_GROUPS, profileId: "everyday", collapsed });
  assert.equal(folded.sections.find((group) => group.id === "everyday").collapsed, true);
  assert.equal(folded.sections.find((group) => group.id === "everyday").tiles.length > 0, true);
});

test("map freshness words and a draggable sheet", () => {
  const now = 1_000_000;
  assert.equal(mapFreshness({ consent: false, tilesReady: false }).key, "unavailable");
  assert.equal(mapFreshness({ consent: false, tilesReady: true }).key, "cached");
  assert.equal(mapFreshness({ consent: true, status: "locked", fixAt: now, now, tilesReady: true }).key, "live");
  assert.equal(mapFreshness({ consent: true, status: "locked", fixAt: now, now, tilesReady: true }).icon, "radio-button-on-outline");
  assert.ok(mapFreshness({ consent: false, tilesReady: false }).icon);
  assert.equal(mapFreshness({ consent: true, status: "locked", fixAt: now - LIVE_MS - 1000, now, tilesReady: true }).key, "cached");
  assert.equal(mapFreshness({ consent: true, status: "locked", fixAt: now - 60 * 60 * 1000, now, tilesReady: true }).key, "stale");
  assert.equal(mapFreshness({ mapFailed: true, consent: true, status: "locked", fixAt: now, now }).key, "unavailable");
  assert.equal(nextSheetFraction(0.72, -40), 0.92);
  assert.equal(nextSheetFraction(0.72, 40), 0.42);
  assert.equal(huntTopChrome(), 48);
  const phones = [
    huntCoverageAt(360, 640),
    huntCoverageAt(360, 800),
    huntCoverageAt(412, 915)
  ];
  assert.deepEqual(phones.map((row) => [row.width, row.height]), [[360, 640], [360, 800], [412, 915]]);
  // Second-stage hunt chrome: one 48dp bar. Measured shares are about 0.706, 0.778, and 0.812.
  assert.ok(phones[0].share >= 0.70, `360x640 share ${phones[0].share}`);
  assert.ok(phones[1].share >= 0.70, `360x800 share ${phones[1].share}`);
  assert.ok(phones[2].share >= 0.70, `412x915 share ${phones[2].share}`);
  for (const row of phones) {
    assert.ok(row.share <= 0.85, JSON.stringify(row));
  }
  assert.ok(Math.abs(huntMapShare({ contentHeight: phones[0].content }) - phones[0].share) < 0.001);
  assert.equal(windFreshness({ ok: false }).key, "unavailable");
  assert.equal(windFreshness({ ok: true, source: "manual", enteredAt: 1_000_000 }, 1_000_000).key, "live");
  assert.equal(windFreshness({ ok: true, source: "saved forecast", stale: true }).key, "stale");
  assert.equal(windFreshness({ ok: true, source: "saved forecast" }).icon, "time-outline");
  assert.equal(lightFreshness({ ok: false }).key, "unavailable");
  assert.equal(lightFreshness({ ok: true, source: { read: "2026-11-17" } }).key, "cached");
  assert.equal(JSON.stringify(mapFreshness({ consent: true, status: "locked", fixAt: now, now })).includes("45."), false);
});

test("the shell nav is Ask, Navigate, Field, Connect, Library, and SOS stays global", () => {
  assert.deepEqual(nav.TABS.map((item) => item.label), ["Ask", "Map", "Field", "Connect", "Library"]);
  assert.ok(nav.TAB_IDS.includes("library"));
  assert.equal(nav.DESTINATIONS.find((item) => item.id === "library").target, "library");
  const home = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  assert.match(home, /accessibilityLabel="SOS emergency"/);
  assert.match(home, /pane\("library"\)/);
  assert.match(home, /mapFreshness/);
  assert.match(home, /nextSheetFraction/);
  assert.match(home, /title="Map"/);
  const field = fs.readFileSync("src/phone/FieldPane.js", "utf8");
  assert.match(field, /arrangeField/);
  assert.match(field, /ACTIVITY_PROFILES/);
  const tile = field.slice(field.indexOf("function Tile("), field.indexOf("function ManualBearing"));
  assert.equal(tile.match(/<Pressable/g)?.length, 1, "No nested buttons on a launch tile");
  assert.match(field, /accessibilityLabel="Edit favorites"/);
  assert.match(field, /accessibilityRole="checkbox"/);
  assert.match(field, /toggleFavorite\(selected, tile.id\)/);
  const rail = fs.readFileSync("src/phone/MapRail.js", "utf8");
  assert.match(rail, /hunt \? null : <RailButton icon="compass-outline" word="North"/);
  assert.match(rail, /North up/);
  assert.match(rail, /Lock position/);
  assert.match(rail, /Full screen/);
  const chat = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.match(chat, /accessibilityLabel="Contact settings"/);
  assert.match(chat, /accessibilityLabel="Back"/);
  assert.doesNotMatch(chat, /People you have paired/);
  assert.doesNotMatch(chat, /label="Contact settings"/);
});
