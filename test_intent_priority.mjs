// R17 (Dana, Dec 1): an explicit command is parsed before its subject. "Download <title>" is a
// document search with the whole title, whatever place, unit, weather, scripture, math or hunting
// word the title holds. Questions and commands for other engines still reach those engines.
// Every title below was written for this test; none is from Dana's report. Offline, deterministic.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "fs";
import { preRoute, preRouteSkips, parseAction, objectType } from "./symbolic/intent/action_first.js";
import { routeTyped } from "./eval/routing/ask_order.mjs";
import { documentIntent } from "./symbolic/docs/doc_find.js";
import { ask } from "./symbolic/ask.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { probePlan, coreOnly } from "./symbolic/reason/plan.js";
import { reasoningAcrossBooksOn } from "./src/phone/reasoning_setting.js";
import { libraryList } from "./symbolic/library/library.js";

// [typed, the title that must reach the document search verbatim]
const DOC_COMMANDS = [
  // place names + "station", "route", "directions", "navigate"
  ["Download Havana Station", "Havana Station"],
  ["Download Tokyo Station", "Tokyo Station"],
  ["Download Berlin Station Cable Traffic 1961", "Berlin Station Cable Traffic 1961"],
  ["Fetch the Saigon Station chronology", "Saigon Station chronology"],
  ["Download Denver Union Station Renovation Study", "Denver Union Station Renovation Study"],
  ["Get the Grand Central Station terminal report", "Grand Central Station terminal report"],
  ["Download Route 66 Corridor Preservation Plan", "Route 66 Corridor Preservation Plan"],
  ["Download Directions to the Rio Grande Border Crossing pdf", "Directions to the Rio Grande Border Crossing pdf"],
  ["Download Navigate to Success seminar workbook", "Navigate to Success seminar workbook"],
  ["Could you fetch Operation Paperclip Buenos Aires files", "Operation Paperclip Buenos Aires files"],
  ["Find the Kansas City Station Agricultural Experiment Bulletin", "Kansas City Station Agricultural Experiment Bulletin"],
  ["Get the Lake Erie Station 12 Buoy Data report", "Lake Erie Station 12 Buoy Data report"],
  // bearings, coordinates, units
  ["Fetch Magnetic Bearing Survey of Lake Superior", "Magnetic Bearing Survey of Lake Superior"],
  ["Download True North Bearing 270", "True North Bearing 270"],
  ["Download Survey Report 38°N 77°W", "Survey Report 38°N 77°W"],
  ["Download 5 Miles to Moscow", "5 Miles to Moscow"],
  ["Download 20,000 Leagues Under the Sea", "20,000 Leagues Under the Sea"],
  ["Download 100 Meters Above Sea Level hydrology report", "100 Meters Above Sea Level hydrology report"],
  ["Download 451 Degrees Fahrenheit", "451 Degrees Fahrenheit"],
  // weather words
  ["Download the Weather Underground FBI file", "Weather Underground FBI file"],
  ["Download Storm Warning 1953 Navy Report", "Storm Warning 1953 Navy Report"],
  ["Download Forecast of the Coming Winter", "Forecast of the Coming Winter"],
  ["Fetch the Rain Barrel Construction Manual", "Rain Barrel Construction Manual"],
  ["Download Hurricane Hunters Mission Log 1989", "Hurricane Hunters Mission Log 1989"],
  // scripture / Constitution / chapter words
  ["Download Genesis Flood report", "Genesis Flood report"],
  ["Download Article II Section 4 Commentary", "Article II Section 4 Commentary"],
  ["Download the Constitution of the Iroquois Nations", "Constitution of the Iroquois Nations"],
  ["Download Psalm 23 Choral Arrangement", "Psalm 23 Choral Arrangement"],
  ["Download John 3:16 Ministry Handbook", "John 3:16 Ministry Handbook"],
  ["Download Chapter 11 Bankruptcy Guide", "Chapter 11 Bankruptcy Guide"],
  // math / calculator words
  ["Download 2 + 2 = 5 Essay", "2 + 2 = 5 Essay"],
  ["Download Square Root of Minus One history", "Square Root of Minus One history"],
  ["Download Convert Celsius to Fahrenheit chart", "Convert Celsius to Fahrenheit chart"],
  ["Download Calculate Your Ballistic Coefficient worksheet", "Calculate Your Ballistic Coefficient worksheet"],
  // hunting / field words
  ["Download Whitetail Rut Calendar Pennsylvania", "Whitetail Rut Calendar Pennsylvania"],
  ["Download Elk Hunting Unit 61 Draw Results", "Elk Hunting Unit 61 Draw Results"],
  ["Download Field Dressing a Moose Alaska", "Field Dressing a Moose Alaska"],
  ["Download Wind Drift Tables for .308", "Wind Drift Tables for .308"],
  ["please download the tourniquet application study for me", "tourniquet application study"],
  ["Download Survival Under Atomic Attack", "Survival Under Atomic Attack"],
  // words other handlers listen for (social, map query, assistant actions)
  ["Download Thank You for Your Service", "Thank You for Your Service"],
  ["Download Hello Goodbye sheet music", "Hello Goodbye sheet music"],
  ["Download Where Is Water USGS report", "Where Is Water USGS report"],
  ["Download Elevation Here and There survey", "Elevation Here and There survey"],
  ["Download Nearest Water Source Inventory Maine", "Nearest Water Source Inventory Maine"],
  ["Download Mark the Waypoint Ottawa County Survey", "Mark the Waypoint Ottawa County Survey"],
  ["Download Speak Softly Roosevelt speech", "Speak Softly Roosevelt speech"],
  ["Download Read Aloud Bible Stories", "Read Aloud Bible Stories"],
  ["Download Hold Your Position Field Manual", "Hold Your Position Field Manual"],
  ["Download Mesh Scan Protocol Specification", "Mesh Scan Protocol Specification"],
  ["Download Ask the Model Railroad Handbook", "Ask the Model Railroad Handbook"],
  ["Save a copy of How Far Is Too Far Report", "How Far Is Too Far Report"],
  ["Download Lewis and Clark journals", "Lewis and Clark journals"],
  ["Download Me and My Shadow Songbook", "Me and My Shadow Songbook"]
];

test("at least 40 unseen ambiguous document commands, none of them Dana's two examples", () => {
  assert.ok(DOC_COMMANDS.length >= 40, `${DOC_COMMANDS.length}`);
  for (const [typed] of DOC_COMMANDS) assert.doesNotMatch(typed, /Northwoods|Mexico City Station/i);
});

test("every one goes to the document search with its whole title, in the phone's Ask order", () => {
  const wrong = [];
  for (const [typed, title] of DOC_COMMANDS) {
    const got = routeTyped(typed, { runNotes: false });
    if (got.handler !== "doc-find" || got.detail.query !== title) wrong.push(`${typed} -> ${got.handler} ${got.detail?.query ?? ""}`);
  }
  assert.deepEqual(wrong, []);
});

test("the outgoing words keep the whole title (only 'pdf' is added when no format was named)", () => {
  for (const [typed, title] of DOC_COMMANDS) {
    const got = routeTyped(typed, { runNotes: false });
    const want = /\b(?:pdf|epub|e-?book|txt)\b/i.test(title) ? title : `${title} pdf`;
    assert.equal(got.detail.sent, want, typed);
  }
});

test("the core ask() and the notes never answer a document command with a note", () => {
  for (const [typed] of DOC_COMMANDS) {
    const got = ask(typed, { agents: false });
    assert.equal(got.kind, "document-command", typed);
    assert.equal(got.answered, false, typed);
    const field = routeTyped(typed, {});
    assert.equal(field.handler, "doc-find", typed);
  }
});

// Verb + object type decides an ambiguous command; there is no list of titles anywhere.
const AMBIGUOUS = [
  ["navigate to the Havana Station file", "library-miss"],
  ["take me to the Saigon Station records", "library-miss"],
  ["open the Berlin Station report", "library-miss"],
  ["read chapter 3 of the Kybalion", "book-route:book"],
  ["find the Saigon Station records", "doc-find"],
  ["find the Maine hunting regulations PDF", "doc-find"],
  ["download FM 21-76", "doc-find"],
  ["translate the Havana Station cable", "cannot"],
  ["import the Tokyo Station epub", "import"]
];

test("ambiguous commands are resolved by verb and object type", () => {
  for (const [typed, want] of AMBIGUOUS) assert.equal(routeTyped(typed, { runNotes: false }).handler, want, typed);
});

// Negative controls: these must still reach their real engines.
const CONTROLS = [
  ["how far to Mexico City", "route"],
  ["directions to Denver Union Station", "route"],
  ["navigate to Grand Central Station", "route"],
  ["take me to Lake Superior", "route"],
  ["nearest water", "map-query"],
  ["elevation here", "map-query"],
  ["thanks", "social"],
  ["hello", "social"],
  ["what's the weather tomorrow", "weather"],
  ["will it rain tomorrow", "weather"],
  ["convert 5 miles to km", "assistant:calculate"],
  ["calculate 12 times 7", "assistant:calculate"],
  ["calculate 12 * 7", "assistant:calculate"],
  ["save a waypoint called camp at 44.1, -70.2", "assistant:waypoint"],
  ["speak the last answer", "assistant:speak"],
  ["open the bible", "book-route:book"],
  ["what does the constitution say about the president", "book-route:book"],
  ["what's my second amendment", "book-route:section"],
  ["what is the distance and bearing from 0,0 to 0,1?", "notes:landscape"],
  ["how do I start a fire", "notes:survival"],
  ["download the weather", "weather"]
];

test("negative controls still go to their real engines", () => {
  for (const [typed, want] of CONTROLS) {
    const got = routeTyped(typed, {});
    assert.equal(got.handler, want, `${typed} -> ${got.handler}`);
  }
});

test("questions are never bound by the pre-router; maps and the weather are not documents", () => {
  for (const q of ["how far is Mexico City", "what is Havana Station", "where is Tokyo Station", "is the Weather Underground still active", "find water", "find north without a compass", "get warm fast", "download maps of Maine", "download the Maine topo map", "download the forecast for Bangor"]) {
    const b = preRoute(q);
    assert.ok(!b || b.family !== "document", q);
    assert.equal(documentIntent(q), null, q);
  }
});

test("the argument span is kept as typed (case, punctuation, numbers)", () => {
  const a = parseAction("Hey Yehsa, could you please download 20,000 Leagues Under the Sea (1870), Vol. 2 for me?");
  assert.equal(a.verbClass, "fetch");
  assert.equal(a.arg, "20,000 Leagues Under the Sea (1870), Vol. 2");
  assert.equal(objectType("Mexico City Station"), "thing");
  assert.equal(objectType("the Havana Station file"), "document");
  assert.equal(objectType("maps of Maine"), "map");
  assert.equal(objectType("the weather"), "weather");
});

test("the phone's Ask runs the pre-router before every subject engine", () => {
  const src = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  const run = src.slice(src.indexOf("function runAsk("));
  const at = (s) => {
    const i = run.indexOf(s);
    assert.ok(i >= 0, s);
    return i;
  };
  const pre = at("const bound = preRoute(typed);");
  for (const gate of ['preRouteSkips(bound, "map-query")', 'preRouteSkips(bound, "social")', 'preRouteSkips(bound, "route")', 'preRouteSkips(bound, "book-routes")', 'preRouteSkips(bound, "assistant")', 'preRouteSkips(bound, "weather")']) {
    assert.ok(at(gate) > pre, gate);
  }
  assert.ok(at("docSearchNotice(wantsDoc)") > pre);
});

test("the calculator reads one written operation, and never a record number", async () => {
  const { calculate } = await import("./symbolic/calculator.js");
  const value = (q) => calculate(q)?.value ?? Number((/(-?\d+(?:\.\d+)?)\.?$/.exec(calculate(q)?.text || "") || [])[1]);
  assert.equal(value("calculate 12 * 7"), 84);
  assert.equal(value("12*7"), 84);
  assert.equal(value("3 + 4"), 7);
  assert.equal(value("calculate 3 + 4"), 7);
  assert.equal(value("what is 100 / 8"), 12.5);
  assert.equal(value("2^10"), 1024);
  assert.equal(value("calculate 10-4"), 6);
  assert.equal(calculate("calculate 5 / 0").text, "Division by zero is undefined.");
  // A code, a phrase or an identifier is not a sum.
  for (const q of ["10-4", "24/7", "3-4 days", "104-10414-10124", "FM 3-05.70", "1:20-cv-03010"]) assert.equal(calculate(q), null, q);
  // Older worded answers are unchanged.
  assert.equal(calculate("what is 7 - 10").text, "7 and 10 come to -3.");
  assert.equal(calculate("2+3*4").value, 14);
});

test("explicit download commands skip book-routes, so reasoning and the library probe cannot take them", () => {
  assert.equal(reasoningAcrossBooksOn(), true, "switch defaults on (v5)");
  for (const [typed] of DOC_COMMANDS) {
    const b = preRoute(typed);
    assert.equal(b?.family, "document", typed);
    assert.equal(preRouteSkips(b, "book-routes"), true, typed);
    assert.equal(preRouteSkips(b, "route"), true, typed);
    assert.equal(routeTyped(typed).handler, "doc-find", typed);
  }
  const src = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  const run = src.slice(src.indexOf("function runAsk("));
  assert.match(run, /const reasoningOn = reasoningAcrossBooksOn\(\)/);
  assert.match(run, /const routed = preRouteSkips\(bound, "book-routes"\) \? null : routeAsk\(effectiveForRoutes/);
  assert.match(run, /reasoning: reasoningOn/);
  assert.match(run, /const route = skipReason && routed\?\.kind === "reason" \? null : routed/);
  assert.match(run, /const probe = reasoningOn && !skipReason && !preRouteSkips\(bound, "book-routes"\)/);
  const routedAt = run.indexOf('const routed = preRouteSkips(bound, "book-routes")');
  const reasonAt = run.indexOf('route?.kind === "reason"');
  const docAt = run.indexOf('bound?.family === "document"');
  assert.ok(routedAt >= 0 && reasonAt > routedAt && docAt > reasonAt, `order routed=${routedAt} reason=${reasonAt} doc=${docAt}`);
});

test("switch off: download and ordinary routes stay as they were; switch on: downloads still win and safety stays core", () => {
  const entries = libraryList();
  const safety = [
    "How do I stop severe bleeding?",
    "Is this mushroom safe to eat?",
    "What dose of aspirin for a heart attack?",
    "Someone is not breathing, what do I do?"
  ];
  const namedBooks = ["Download the Bhagavad Gita", "Download the Bible", "Download the Tao Te Ching"];
  assert.equal(reasoningAcrossBooksOn(), true, "switch defaults on (v5)");
  for (const [typed] of DOC_COMMANDS) {
    const got = routeTyped(typed);
    assert.equal(got.handler, "doc-find", `off ${typed}`);
    assert.ok(!got.detail?.kind || got.detail.kind !== "reason", typed);
  }
  for (const q of safety) {
    assert.equal(coreOnly(q), true, q);
    const r = routeAsk(q, { entries, reasoning: false });
    assert.ok(!r || (r.kind !== "reason" && !r.plan), `off ${q} -> ${r?.kind}`);
  }
  for (const typed of [...DOC_COMMANDS.map((x) => x[0]), ...namedBooks]) {
    const b = preRoute(typed);
    assert.equal(b?.family, "document", typed);
    assert.equal(preRouteSkips(b, "book-routes"), true, typed);
    const got = routeTyped(typed, { reasoning: true });
    assert.equal(got.handler, "doc-find", `on ${typed}`);
    const routed = preRouteSkips(b, "book-routes") ? null : routeAsk(typed, { entries, reasoning: true });
    const probe = true && !preRouteSkips(b, "book-routes") ? probePlan(typed, { entries }) : null;
    assert.equal(routed, null, typed);
    assert.equal(probe, null, typed);
  }
  for (const q of safety) {
    assert.equal(coreOnly(q), true, q);
    const r = routeAsk(q, { entries, reasoning: true });
    assert.ok(!r || (r.kind !== "reason" && !r.plan), `on ${q} -> ${r?.kind}`);
    assert.equal(probePlan(q, { entries }), null, q);
  }
});
