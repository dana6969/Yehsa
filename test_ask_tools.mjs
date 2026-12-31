// Phone Ask path (routeTyped is the same order as YehsaApp runAsk) reaches every function,
// and a compound request runs each step and carries numbers forward.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { routeTyped } from "./eval/routing/ask_order.mjs";
import { ASK_FUNCTIONS, runAskChain } from "./symbolic/ask_tools.js";
import { solve, presetById } from "./symbolic/hunt/ballistics.js";
import { toMorse } from "./symbolic/morse_signal.js";
import { compassToDegrees } from "./symbolic/hunt/nws.js";
import { scentCone } from "./symbolic/hunt/scent.js";

test("every function is reachable from the phone Ask path", () => {
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  const run = app.slice(app.indexOf("function runAsk("));
  const chainAt = run.indexOf("runAskChain(");
  const assistantAt = run.indexOf("readAssistant(");
  assert.ok(chainAt > 0 && chainAt < assistantAt, "functions run before the assistant clarify and the field notes");
  for (const item of ASK_FUNCTIONS) {
    const got = routeTyped(item.single);
    assert.equal(got.handler, item.singleHandler, `${item.id}: ${item.single}`);
  }
});

test("a function question is not answered with an unrelated note", () => {
  const radio = routeTyped("scan for radio");
  assert.equal(radio.handler, "tool:radio");
  assert.doesNotMatch(radio.detail.text, /arrow|stone/);
  assert.match(radio.detail.text, /weather-radio|NOAA|location/i);
  const morse = routeTyped("how do i signal with morse");
  assert.equal(morse.handler, "tool:morse");
  assert.match(morse.detail.text, /Morse/);
  assert.doesNotMatch(morse.detail.text, /lost/);
  const sos = routeTyped("send an sos");
  assert.match(sos.detail.text, /Nothing was called or sent/);
  assert.equal(sos.detail.steps[0].go.sos, true);
  const drop = routeTyped("calculate bullet drop at 300 yards");
  assert.match(drop.detail.text, /ballistic coefficient/);
  assert.doesNotMatch(drop.detail.text, /in of drop/);
});

test(".308 drop uses the solver and the published preset, not a made-up table", () => {
  const got = routeTyped("ballistics for .308");
  const preset = presetById("308");
  const solved = solve({ bc: preset.bc, grains: preset.grains, fps: preset.fps, windMph: 0, windClock: 3 });
  const row = solved.rows.find((item) => item.yd === 100);
  assert.match(got.detail.text, new RegExp(`${row.dropIn} in of drop`));
  assert.match(got.detail.text, /Check your own ammo/);
});

test("chains run each function and pass yards and wind forward", () => {
  const now = Date.now();
  const hunt = {
    saved: {
      source: "nws",
      sourceName: "National Weather Service",
      savedAt: now,
      hourly: [{ start: now - 1000, end: now + 3600000, windFrom: "W", windMph: 8, tempF: 40 }],
      alerts: [],
      daily: []
    }
  };
  const wind = runAskChain("what's the weather and which way is the wind for my scent cone", { now, hunt });
  assert.equal(wind.handler, "chain");
  assert.deepEqual(wind.steps.map((step) => step.tool), ["weather", "scent"]);
  assert.equal(wind.steps[1].ran, true);
  const cone = scentCone({ fromDeg: compassToDegrees("W"), mph: 8 });
  assert.match(wind.text, new RegExp(`${Math.round(cone.downwindDeg)}°`));
  assert.match(wind.text, /W 8 mph/);

  const drop = routeTyped("convert 300 yards to meters and give me bullet drop for .308");
  assert.equal(drop.handler, "chain");
  assert.match(drop.detail.text, /274\.32 meters/);
  const preset = presetById("308");
  const solved = solve({ bc: preset.bc, grains: preset.grains, fps: preset.fps, windMph: 0, windClock: 3 });
  const row = solved.rows.find((item) => item.yd === 300);
  assert.match(drop.detail.text, new RegExp(`${row.dropIn} in of drop`));

  const route = routeTyped("check the weather, then plan a route to the lake");
  assert.deepEqual(route.detail.steps.map((step) => step.tool), ["weather", "map"]);
  assert.equal(route.detail.steps[1].route.destination, "the lake");

  const signal = routeTyped("open Morse and send SOS");
  assert.match(signal.detail.text, /Nothing was called or sent/);
  assert.match(signal.detail.text, new RegExp(toMorse("SOS").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(signal.detail.steps[0].kind, "open");
  assert.equal(signal.detail.steps[1].go.sos, true);
});

test("a book comparison still goes to reasoning, and a plain conversion stays on the calculator", () => {
  const compare = routeTyped("compare the tao te ching and proverbs on storms");
  assert.match(compare.handler, /book-route:/);
  assert.equal(routeTyped("convert 5 miles to km").handler, "assistant:calculate");
  assert.equal(routeTyped("12 * 7").handler, "notes:calculator");
  assert.equal(routeTyped("what's the weather tomorrow").handler, "weather");
});
