// Deterministic property cases. These exercise real pure application modules with generated inputs;
// they do NOT measure general intelligence, actual phones, or external-service availability.
import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "./symbolic/calculator.js";
import { haversineKm, destinationPoint, EARTH_RADIUS_KM } from "./symbolic/landscape_math.js";
import { decideExpoReading, normalizeFix, pickAccurateSample } from "./symbolic/position_fix.js";
import { initialGpsMap, grantGpsConsent, applyGpsSample, startNavigation } from "./symbolic/gps_map.js";
import { threadScrollState } from "./symbolic/connect_view.js";
import { inferPremises } from "./symbolic/converse/premises.js";
import { sourcePlan, parseLoc, parseEuropePmc } from "./symbolic/docs/doc_sources.js";
import { documentIntent } from "./symbolic/docs/doc_find.js";
const extended = process.env.npm_lifecycle_event === "test:extended" || process.env.YEHSA_EXTENDED === "1";
const N = extended ? 70000 : 7000;
let completed = 0;
const families = [];
function family(name, fn) {
  families.push(name);
  test(`${name} — ${N} generated cases`, () => {
    for (let i = 0; i < N; i++) {
      try { fn(i); completed++; } catch (err) { throw new Error(`${name} case ${i}: ${err.message}`, { cause: err }); }
    }
  });
}
const now = 1_800_000_000_000;
const point = i => ({ latitude: -80 + (i % 16000) / 100, longitude: -175 + (i * 37 % 35000) / 100 });
const wrap = x => ((x + 180) % 360 + 360) % 360 - 180;
const approximate = (actual, expected, tolerance = 1e-7) =>
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `expected ${expected}, got ${actual}`);
family("arithmetic precedence", i => {
  const a = i + 1, b = i % 19 - 9, c = i % 11 + 1;
  const r = calculate(`calculate (${a} + ${b}) * ${c}`);
  assert.equal(r?.value, (a + b) * c);
});
family("offline units", i => {
  const value = i + 1;
  const result = calculate(`convert ${value} km to m`);
  assert.ok(result?.text);
  const numbers = result.text.match(/-?\d+(?:\.\d+)?/g).map(Number);
  assert.equal(numbers.at(-1), value * 1000);
});
family("great-circle meridian distances", i => {
  const lat = -80 + i * (extended ? 0.002 : 0.01);
  const step = (i % 79 + 1) * 0.1;
  const lon = i % 360 - 180;
  approximate(haversineKm({latitude:lat,longitude:lon},{latitude:lat+step,longitude:lon}), EARTH_RADIUS_KM * step * Math.PI / 180);
});
family("equator destination and date line", i => {
  const lon = -179.99 + i * (extended ? 0.005 : 0.05), delta = (i % 89 + 1) * 0.6;
  const east = i % 2 === 0, bearing = east ? 90 : 270;
  const got = destinationPoint({latitude:0,longitude:lon},bearing,EARTH_RADIUS_KM * delta * Math.PI / 180);
  approximate(got.latitude, 0);
  approximate(wrap(got.longitude), wrap(lon + (east ? delta : -delta)));
});
family("location consent and fresh readings", i => {
  const fix = {...point(i), accuracy:i % 100 + 1, timestamp:now - (i % 15000)};
  assert.ok(decideExpoReading(fix,now).fix);
  assert.equal(applyGpsSample(initialGpsMap(),fix,now).fix,null);
  assert.equal(applyGpsSample(grantGpsConsent(initialGpsMap()),fix,now).status,"locked");
});
family("reject false/stale location fixes", i => {
  const valid = {...point(i),accuracy:20,timestamp:now};
  const bad = [{latitude:null},{longitude:" "},{accuracy:null},{accuracy:-i-1},{timestamp:now-15000-i},{latitude:91+i},{longitude:-181-i}][i % 7];
  assert.equal(decideExpoReading({...valid,...bad},now).fix,null);
  assert.equal(pickAccurateSample([{...valid,...bad},valid],now).fix.accuracy,20);
});
family("waypoint validation", i => {
  const p = {...point(i),name:`Waypoint ${i}`};
  const initial = initialGpsMap();
  assert.deepEqual(startNavigation(initial,p).target,{name:p.name,latitude:p.latitude,longitude:p.longitude});
  assert.equal(startNavigation(initial,{...p,longitude:181+i}).target,null);
});
family("chat viewport follows only near bottom", i => {
  const viewport = 250 + i % 400, gap = i % 160, offset = i * 2;
  assert.deepEqual(threadScrollState({contentOffset:{y:offset},contentSize:{height:viewport+offset+gap},layoutMeasurement:{height:viewport}}),{y:offset,atEnd:gap <= 72});
});
function token(i) { let s=""; for (let j=0;j<4;j++){s=String.fromCharCode(97+i%26)+s;i=Math.floor(i/26)} return s; }
family("document requests retain source and subject", i => {
  const topic = `historic collection ${token(i)}`;
  const loc = i % 2 === 0, source = loc ? "Library of Congress" : "Europe PMC";
  const intent = documentIntent(`download ${source}: ${topic}`);
  assert.ok(intent);
  const plan = sourcePlan(intent);
  assert.equal(plan[0]?.id,loc?"loc":"europepmc");
  const url = new URL(plan[0].urls[0]);
  assert.equal(url.searchParams.get(loc?"q":"query"),topic);
  assert.equal(url.protocol,"https:");
});
family("catalog response validation", i => {
  const title = `Work ${i}`;
  const a = parseLoc({results:[{id:`https://www.loc.gov/item/collection-${i}/`,title},{id:"https://example.org/item/invalid",title}]});
  const b = parseEuropePmc({resultList:{result:[{source:"MED",id:String(100000+i),title},{source:"MED",id:"../escape",title}]}});
  assert.equal(a.length,1);assert.equal(b.length,1);
  assert.equal(a[0].title,title);assert.equal(b[0].title,title);
  assert.equal(a[0].downloadable,false);assert.equal(b[0].downloadable,false);
});
family("explicit premise reasoning", i => {
  const n = token(i), a = `node${n} is ready`, b = `gate${n} is open`, c = `lamp${n} is lit`, d = `signal${n} is active`;
  const result = inferPremises(`Suppose ${a}. ${b}. If ${a} and ${b}, then ${c}. If ${c}, then ${d}. What follows?`);
  assert.equal(result?.deductions.length,2);
  assert.ok(result.deductions.some(s=>s.includes(d)));
  assert.equal(result.possible.length,0);
});
family("missing premises and contradictory facts", i => {
  const n = token(i), a = `node${n} is ready`, no = `node${n} is not ready`, b = `gate${n} is open`;
  const result = inferPremises(i%2===0 ? `Suppose ${a}. ${no}. If ${a}, then ${b}. What follows?` : `Suppose status${n} is unknown. If ${a}, then ${b}. What follows?`);
  assert.equal(result?.deductions.length,0);
  assert.ok(result.possible.length || result.constraints.length);
});
test("all generated cases executed",()=>{
  assert.equal(families.length,12);
  assert.equal(completed, extended ? 840000 : 84000);
  console.log("Completed", completed, "generated cases");
});
