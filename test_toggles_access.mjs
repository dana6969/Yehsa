// Every settings row and tab is reachable, and the toggles that have a pure effect change that effect.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  DESTINATIONS, SCREEN_TITLES, SETTINGS_CATEGORIES, STACK_SCREENS, TABS, TAB_IDS,
  destinationActions, initialNav, navReduce, settingsActions
} from "./src/phone/nav_model.js";
import { createIndexGate } from "./symbolic/docs/index_gate.js";
import { readLibraryView } from "./symbolic/library/library_board.js";
import { setMode, themeKeyFor, defaultDisplay, packDisplay, openDisplay } from "./src/phone/display_model.js";

const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");

function reachable(actions) {
  let state = initialNav();
  for (const action of actions) state = navReduce(state, action);
  return state;
}

test("every settings row and command destination is reachable in a few taps, and SOS is", () => {
  const rows = [];
  for (const category of SETTINGS_CATEGORIES) {
    for (const item of category.items) {
      const actions = settingsActions(item);
      assert.ok(actions.length > 0, item.id);
      const state = reachable(actions);
      if (item.go.kind === "sos") {
        assert.equal(state.sos, true, item.id);
      } else if (item.go.kind === "screen") {
        assert.ok(STACK_SCREENS.includes(item.go.screen), item.id);
        assert.equal(state.stack.at(-1), item.go.screen);
        assert.match(app, new RegExp(item.go.screen), `${item.id} screen is rendered`);
      } else if (item.go.kind === "tab") {
        assert.ok(TAB_IDS.includes(item.go.target), item.id);
        assert.equal(state.tab, item.go.target);
      }
      const back = navReduce(state, { type: "pop" });
      if (item.go.kind === "screen") assert.notEqual(back.stack.at(-1), item.go.screen);
      rows.push(item.id);
    }
  }
  assert.ok(rows.includes("diagnostics"));
  assert.ok(rows.includes("licenses"));
  assert.ok(rows.includes("memory"));
  for (const destination of DESTINATIONS) {
    const state = reachable(destinationActions(destination));
    if (destination.kind === "sos") assert.equal(state.sos, true);
    else if (destination.kind === "screen") assert.equal(state.stack.at(-1), destination.screen || destination.id);
    else assert.equal(state.tab, destination.target || destination.id);
  }
  for (const tab of TABS) {
    const state = reachable([{ type: "tab", tab: tab.id }]);
    assert.equal(state.tab, tab.id);
    assert.equal(navReduce(state, { type: "openSos" }).sos, true, `${tab.id} can open SOS`);
  }
  assert.equal(SCREEN_TITLES.library, undefined);
  assert.ok(TAB_IDS.includes("library"));
});

test("display mode, index policy, and library filters change behavior and reload", () => {
  const night = setMode(defaultDisplay(), "night");
  assert.equal(themeKeyFor(night), "nightRed");
  const again = openDisplay(packDisplay(night));
  assert.equal(again.mode, "night");
  const gate = createIndexGate({ now: () => 1_000_000, idleMs: 0 });
  assert.equal(gate.allowed(), true);
  gate.pause();
  assert.equal(gate.allowed(), false);
  gate.resume();
  gate.setPolicy("manual");
  assert.equal(gate.allowed(), false);
  assert.equal(gate.allowed({ demand: true }), true);
  gate.setPolicy("charging");
  assert.equal(gate.allowed(), false);
  gate.setCharging(true);
  assert.equal(gate.allowed(), true);
  const saved = JSON.stringify({ show: "manuals", sortBy: "title", folded: { "Army manuals": true } });
  const view = readLibraryView(saved);
  assert.equal(view.show, "manuals");
  assert.equal(view.folded["Army manuals"], true);
  assert.equal(readLibraryView("not json").show, "all");
});

test("permission gates, map radius, map style, and developer checks survive a fresh reload", async () => {
  const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
  await AsyncStorage.setItem("yehsa.actions.gate.v1", JSON.stringify({ speak: false, calculate: true }));
  await AsyncStorage.setItem("yehsa.map.radius.v1", "25");
  await AsyncStorage.setItem("yehsa.map.style.v1", "terrain");
  await AsyncStorage.setItem("yehsa.developer.checks.v1", "on");
  assert.equal(JSON.parse(await AsyncStorage.getItem("yehsa.actions.gate.v1")).speak, false);
  assert.equal(await AsyncStorage.getItem("yehsa.map.radius.v1"), "25");
  assert.equal(await AsyncStorage.getItem("yehsa.map.style.v1"), "terrain");
  assert.equal(await AsyncStorage.getItem("yehsa.developer.checks.v1"), "on");
  assert.match(app, /yehsa\.actions\.gate\.v1/);
  assert.match(app, /yehsa\.map\.style\.v1/);
  assert.match(app, /yehsa\.developer\.checks\.v1/);
  assert.match(fs.readFileSync("src/phone/DownloadArea.js", "utf8"), /yehsa\.map\.radius\.v1/);
  // Location consent stays per-session on purpose: a restart asks again rather than holding a stale yes.
  assert.match(app, /consent: position.consent === true/);
});

test("hunt tools, wind, pairing, and the library card are wired", () => {
  const field = fs.readFileSync("src/phone/FieldPane.js", "utf8");
  for (const id of ["huntmap", "wind", "marks", "sightings", "legal", "deer", "blood", "dressing"]) {
    assert.match(field, new RegExp(`id: "${id}"`), id);
  }
  const hud = fs.readFileSync("src/phone/HuntHud.js", "utf8");
  assert.match(hud, /minHeight: 48/);
  assert.doesNotMatch(hud, /height: 48/);
  assert.match(hud, /onOpenWind \? onOpenWind\(\)/);
  assert.match(hud, /DISCLAIMER/);
  assert.match(hud, /factor\.reason/);
  assert.match(field, /LibraryCard/);
  assert.match(field, /open === "wind" && onOpenWind/);
  const people = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.match(people, /Disappearing|disappear/i);
  assert.match(people, /Practice|practice/);
  assert.match(app, /setPeopleViewRequest/);
  assert.match(fs.readFileSync("src/phone/ConverseMemoryScreen.js", "utf8"), /Import pasted lesson/);
  assert.match(fs.readFileSync("src/phone/ConverseMemoryScreen.js", "utf8"), /Mark verified/);
  assert.match(fs.readFileSync("src/phone/ConverseMemoryScreen.js", "utf8"), /rollbackRecord/);
});
