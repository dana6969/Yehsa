// Ask can run the phone's other functions, and chain them in one request.
// Each step calls the real engine (weather, calculator, ballistics, scent cone, Morse, ...).
// A step that lacks an input says so. SOS, sends, and deletes are not performed from here.
// Nothing in this file is imported by getMappedAction.

import { calculate } from "./calculator.js";
import { weatherIntent, answerWeather, weatherRecord } from "./weather_service.js";
import { routeIntent, routeIntentReply } from "./routing/route_intent.js";
import { PRESETS, presetById, solve, PRESET_LABEL, FOOTER } from "./hunt/ballistics.js";
import { scentCone, pointToDegrees, DEER_TEXT, NO_SENSOR } from "./hunt/scent.js";
import { compassToDegrees } from "./hunt/nws.js";
import { compassLabel } from "./landscape_math.js";
import { courseText, sunText, formatPair } from "./phone_land.js";
import { toMorse } from "./morse_signal.js";
import { moonTimes, moonLines } from "./hunt/moon_times.js";
import { legalLight, STATES } from "./hunt/legal_light.js";
import { estimateDeer, DISCLAIMER } from "./hunt/deer_estimate.js";
import { nearestWeatherRadio, formatMhz, receptionNote } from "../src/phone/radio_data.js";

const OPEN = /^(?:please\s+)?(?:open|show|go to|take me to|launch)\s+(?:the\s+|my\s+)?(.+?)\s*$/i;

function today(now) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A date written in the question, otherwise the device's calendar day. */
function dateIn(text, now) {
  const iso = String(text || "").match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return iso ? iso[1] : today(now);
}

function offsetMinutes(now) {
  return -new Date(now).getTimezoneOffset();
}

function num(text, re) {
  const m = String(text || "").match(re);
  return m ? Number(m[1]) : null;
}

function presetFrom(text) {
  const t = String(text || "").toLowerCase();
  const rules = [
    [/6\.5\s*creedmoor|\bcreedmoor\b/, "65cm"],
    [/\.243\b|\b243\b/, "243"],
    [/\.270\b|\b270 win/, "270"],
    [/7\s*mm-?08|7mm-08/, "7mm08"],
    [/\.308\b|\b308\b/, "308"],
    [/30-06|30\.06/, "3006"],
    [/7\s*mm rem|\b7mm rem mag/, "7rm"],
    [/300\s*win\s*mag|\.300\s*wm/, "300wm"],
    [/350\s*legend/, "350l"],
    [/450\s*bushmaster/, "450b"],
    [/30-30|30\.30/, "3030"],
    [/12\s*ga|rifled slug/, "12ga"],
    [/\.50\s*cal|muzzleloader/, "50ml"]
  ];
  for (const [re, id] of rules) if (re.test(t)) return presetById(id);
  return null;
}

function routeOf(text) {
  const direct = routeIntent(text);
  if (direct) return direct;
  const m = String(text || "").match(/\b(?:plan|find|make|start|check)\s+(?:a\s+|the\s+)?(?:route|directions|way)\s+to\s+(.+)$/i)
    || String(text || "").match(/\b(?:route|directions)\s+to\s+(.+)$/i);
  if (!m) return null;
  return routeIntent(`directions to ${m[1]}`);
}

function stateFrom(text) {
  const raw = String(text || "");
  for (const state of STATES) {
    if (new RegExp(`\\b${state.name}\\b`, "i").test(raw) || new RegExp(`\\b${state.code}\\b`).test(raw)) return state.code;
  }
  return "";
}

function openGo(rest) {
  const name = String(rest || "").replace(/[?.!]+$/, "").trim().toLowerCase();
  const table = [
    [/^(library|books)$/, { tool: "library", go: { tab: "library" }, label: "Library" }],
    [/^(map|navigate|navigation)$/, { tool: "map", go: { tab: "map" }, label: "Navigate" }],
    [/^(compass)$/, { tool: "compass", go: { tab: "field", tile: "compass" }, label: "Compass" }],
    [/^(sun|sun times|sunrise)$/, { tool: "sun", go: { tab: "field", tile: "sun" }, label: "Sun times" }],
    [/^(weather|forecast)$/, { tool: "weather", go: { tab: "field", tile: "weather" }, label: "Weather" }],
    [/^(radio)$/, { tool: "radio", go: { tab: "field", tile: "radio" }, label: "Radio" }],
    [/^(morse)$/, { tool: "morse", go: { tab: "field", tile: "morse" }, label: "Morse" }],
    [/^(calculator|calc)$/, { tool: "calculator", go: { tab: "field", tile: "calculator" }, label: "Calculator" }],
    [/^(ballistics)$/, { tool: "ballistics", go: { tab: "field", tile: "ballistics" }, label: "Ballistics" }],
    [/^(timers?|countdown)$/, { tool: "timers", go: { tab: "field", tile: "timers" }, label: "Timers" }],
    [/^(pictures|picture guide)$/, { tool: "pictures", go: { tab: "field", tile: "pictures" }, label: "Pictures" }],
    [/^(first aid)$/, { tool: "first-aid", go: { tab: "field", tile: "first-aid" }, label: "First aid" }],
    [/^(kit|pack list)$/, { tool: "kit", go: { tab: "field", tile: "kit" }, label: "Kit" }],
    [/^(before you go)$/, { tool: "before", go: { tab: "field", tile: "before" }, label: "Before you go" }],
    [/^(sightings)$/, { tool: "sightings", go: { tab: "field", tile: "sightings" }, label: "Sightings" }],
    [/^(wind|scent cone)$/, { tool: "scent", go: { tab: "map", request: "hunt" }, label: "Wind and scent cone" }],
    [/^(identify|camera|camera id)$/, { tool: "camera", go: { tab: "field", tile: "identify" }, label: "Identify" }],
    [/^(connect|chats|people|messages)$/, { tool: "connect", go: { tab: "people", request: "messages" }, label: "Connect" }],
    [/^(contacts|pairing|pair)$/, { tool: "connect", go: { tab: "people", request: "pair" }, label: "Pairing" }],
    [/^(hunt party|party)$/, { tool: "party", go: { tab: "people", request: "party" }, label: "Hunt party" }],
    [/^(downloads|downloaded books)$/, { tool: "downloads", go: { screen: "downloads" }, label: "Downloads" }],
    [/^(imports|import)$/, { tool: "imports", go: { screen: "imports" }, label: "Import books" }],
    [/^(settings|display)$/, { tool: "settings", go: { screen: "more" }, label: "Settings" }],
    [/^(helpers|reasoning)$/, { tool: "reasoning", go: { screen: "helpers" }, label: "Helpers" }],
    [/^(family|family card)$/, { tool: "family", go: { screen: "family" }, label: "Family card" }],
    [/^(satellite sos|sat sos)$/, { tool: "satsos", go: { screen: "satsos" }, label: "Satellite SOS" }],
    [/^(sos|emergency)$/, { tool: "sos", go: { sos: true }, label: "SOS" }],
    [/^(layers|map layers)$/, { tool: "map", go: { tab: "map", request: "layers" }, label: "Map layers" }],
    [/^(hunt|hunt map|blood trail|public land|gmu)$/, { tool: "hunt", go: { tab: "map", request: "hunt" }, label: "Hunt map" }]
  ];
  for (const [re, item] of table) if (re.test(name)) return item;
  return null;
}

function weatherAnswer(text, ctx) {
  const record = weatherRecord(ctx.hunt || {}, { now: ctx.now, offline: true });
  const got = answerWeather(text, record, {
    now: ctx.now,
    fetched: false,
    fetchNote: record.saved ? "" : "I have no saved forecast on this phone yet."
  });
  const carry = {};
  if (record.wind?.ok) {
    carry.windMph = record.wind.mph;
    carry.windFromDeg = record.wind.fromDeg;
    carry.windPoint = record.wind.point;
    carry.windSource = record.wind.source;
  }
  return { tool: "weather", kind: "answer", text: got.text, source: got.source || "Weather record on this phone", carry, ask: text };
}

function ballisticsAnswer(text, ctx) {
  const preset = presetFrom(text);
  const yards = num(text, /(\d{2,4})\s*(?:yards|yds|yd)\b/i) || (Number.isFinite(ctx.yards) ? ctx.yards : null);
  const bc = num(text, /\b(?:bc|ballistic coefficient)\s*(?:of|is|=)?\s*(\d+(?:\.\d+)?)/i);
  const fps = num(text, /(\d{3,4})\s*fps\b/i);
  const grains = num(text, /(\d{2,4})\s*(?:grains|gr)\b/i);
  const missing = [];
  if (!preset && !Number.isFinite(bc)) missing.push("the G1 ballistic coefficient");
  if (!preset && !Number.isFinite(grains)) missing.push("bullet weight in grains");
  if (!preset && !Number.isFinite(fps)) missing.push("muzzle velocity in fps");
  if (missing.length) {
    const have = Number.isFinite(yards) ? ` Range ${yards} yards is already here.` : "";
    return {
      tool: "ballistics",
      kind: "need",
      text: `I can work the drop on this phone, but I still need ${missing.join(", ")}.${have} Name a cartridge such as .308, or give those numbers. Nothing was guessed.`,
      source: "Ballistics solver on this phone",
      go: { tab: "field", tile: "ballistics" }
    };
  }
  const raw = {
    bc: Number.isFinite(bc) ? bc : preset.bc,
    grains: Number.isFinite(grains) ? grains : preset.grains,
    fps: Number.isFinite(fps) ? fps : preset.fps,
    windMph: Number.isFinite(ctx.windMph) ? ctx.windMph : 0,
    windClock: 3
  };
  const solved = solve(raw);
  if (!solved.ok) {
    return { tool: "ballistics", kind: "need", text: solved.problems.join(" "), source: "Ballistics solver on this phone" };
  }
  const want = Number.isFinite(yards) ? [yards] : [100, 300];
  const lines = want.map((yd) => {
    const row = solved.rows.find((item) => item.yd === yd);
    return row ? `${row.yd} yd: ${row.dropIn} in of drop (${row.dropMoa} MOA), ${row.fps} fps` : null;
  }).filter(Boolean);
  const load = preset ? `${preset.name}, ${preset.bullet}. ${PRESET_LABEL}.` : "From the numbers in your question.";
  const wind = Number.isFinite(ctx.windMph) && ctx.windMph > 0 ? ` Wind ${ctx.windMph} mph was carried from the previous step; the clock angle was not, so drift is not claimed.` : "";
  return {
    tool: "ballistics",
    kind: "answer",
    text: `${load} ${lines.join(". ")}. ${solved.note} ${FOOTER}${wind}`,
    source: preset ? `${preset.source.maker} box data, solved on this phone` : "Ballistics solver on this phone"
  };
}

function scentAnswer(ctx) {
  const fromDeg = Number.isFinite(ctx.windFromDeg) ? ctx.windFromDeg : pointToDegrees(ctx.windPoint);
  const mph = ctx.windMph;
  if (!Number.isFinite(fromDeg) || !Number.isFinite(mph)) {
    return {
      tool: "scent",
      kind: "plain",
      ran: false,
      text: `This step did not run: there is no wind direction on the weather record. ${NO_SENSOR} Open Wind and enter it, or save a forecast first.`,
      source: "Scent cone",
      go: { tab: "map", request: "hunt" }
    };
  }
  const cone = scentCone({ fromDeg, mph, source: ctx.windSource || "saved forecast" });
  return {
    tool: "scent",
    kind: "answer",
    text: `Wind from ${ctx.windPoint || `${Math.round(fromDeg)}°`} at ${Math.round(mph)} mph (${ctx.windSource || "saved forecast"}). The cone points downwind at ${Math.round(cone.downwindDeg)}°, ${cone.widthDeg}° wide, illustrative length ${cone.lengthM} m. ${DEER_TEXT} ${cone.notes.join(" ")}`,
    source: ctx.windSource === "manual" ? "Wind you entered" : "Saved forecast wind, scent cone on this phone",
    go: { tab: "map", request: "hunt" }
  };
}

function radioAnswer(ctx) {
  const fix = ctx.fix;
  if (!fix || !Number.isFinite(fix.latitude)) {
    return {
      tool: "radio",
      kind: "need",
      text: "I need a location you turned on to name the nearest NOAA weather-radio transmitter. I will not invent a station. A normal AM/FM radio does not receive weather radio. Open Radio, or turn location on in Navigate.",
      source: "NOAA weather-radio list on this phone",
      go: { tab: "field", tile: "radio" }
    };
  }
  const list = nearestWeatherRadio(fix.latitude, fix.longitude, { limit: 3 });
  if (!list.length) {
    return { tool: "radio", kind: "plain", text: "The weather-radio list on this phone has no transmitter for that point.", source: "NOAA weather-radio list on this phone" };
  }
  const lines = list.map((s) => `${s.call || "Station"} ${formatMhz(s.mhz)}, ${s.km.toFixed(0)} km. ${receptionNote(s.km)}`);
  return {
    tool: "radio",
    kind: "answer",
    text: `Nearest weather-radio transmitters: ${lines.join(" ")} A normal AM/FM radio does not receive these.`,
    source: "NOAA weather-radio list on this phone",
    go: { tab: "field", tile: "radio" }
  };
}

function morseAnswer(text) {
  const quoted = (String(text).match(/["“]([^"”]+)["”]/) || [])[1];
  const words = quoted || (/\bsos\b/i.test(text) ? "SOS" : "");
  const code = words ? toMorse(words) : "";
  const body = code
    ? `${words} in Morse: ${code}. Short is one unit, long is three. One unit between marks, three between letters, seven between words.`
    : "Morse on this phone turns words into dots and dashes. Say the words, for example Morse for HELP. Short is one unit, long is three.";
  return {
    tool: "morse",
    kind: "answer",
    text: `${body} Opening Morse plays it as a tone. It is not a radio call and it does not reach emergency services.`,
    source: "Morse on this phone",
    go: /\bopen\b/i.test(text) ? { tab: "field", tile: "morse" } : { tab: "field", tile: "morse" }
  };
}

function sosAnswer() {
  return {
    tool: "sos",
    kind: "confirm",
    text: "Nothing was called or sent. SOS opens the emergency screen, and a call or a mesh SOS still needs the hold there. Morse for SOS is " + toMorse("SOS") + ".",
    source: "Emergency screen",
    go: { sos: true }
  };
}

function compassAnswer(ctx) {
  if (!Number.isFinite(ctx.heading)) {
    return {
      tool: "compass",
      kind: "need",
      text: "I don't have a live compass heading with this question. Open Compass and hold the phone flat. I will not invent a direction.",
      source: "Compass",
      go: { tab: "field", tile: "compass" }
    };
  }
  const rose = compassLabel(ctx.heading);
  return {
    tool: "compass",
    kind: "answer",
    text: `Heading ${rose.degrees.toFixed(0)}° (${rose.label}). This is the phone compass, not a surveyed bearing.`,
    source: "Compass heading passed in with this question"
  };
}

function sunAnswer(text, ctx) {
  const pair = (text.match(/(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/) || [])[0];
  const where = pair || (ctx.fix ? formatPair(ctx.fix) : "");
  if (!where) {
    return { tool: "sun", kind: "need", text: "I need latitude and longitude, or location turned on, for sunrise and sunset. I will not guess a town.", source: "Sun times on this phone", go: { tab: "field", tile: "sun" } };
  }
  const got = sunText(where, dateIn(text, ctx.now));
  return { tool: "sun", kind: got.ok ? "answer" : "need", text: got.text, source: "Sun times on this phone" };
}

function moonAnswer(ctx) {
  if (!ctx.fix) {
    return { tool: "moon", kind: "need", text: "I need a location you turned on for moonrise and moonset. I will not guess a town.", source: "Moon times on this phone", go: { tab: "field", tile: "sun" } };
  }
  const times = moonTimes({ date: today(ctx.now), lat: ctx.fix.latitude, lon: ctx.fix.longitude, offsetMinutes: offsetMinutes(ctx.now) });
  const lines = moonLines(times);
  return { tool: "moon", kind: times.ok ? "answer" : "plain", text: lines.join(". ") || "Moonrise and moonset could not be worked out for that place.", source: "Moon times on this phone" };
}

function legalAnswer(text, ctx) {
  const state = stateFrom(text);
  const place = ctx.fix ? { lat: ctx.fix.latitude, lon: ctx.fix.longitude } : null;
  if (!state && !place) {
    return { tool: "legal-light", kind: "need", text: "I need a state or a location you turned on to work out legal light. I will not guess the rule.", source: "Legal light on this phone" };
  }
  const now = new Date(ctx.now);
  const got = legalLight({
    place,
    state,
    date: today(ctx.now),
    offsetMinutes: offsetMinutes(ctx.now),
    nowMinutes: now.getHours() * 60 + now.getMinutes()
  });
  if (!got.ok) return { tool: "legal-light", kind: "plain", text: got.text, source: "Legal light on this phone" };
  return {
    tool: "legal-light",
    kind: "answer",
    text: `${got.summary}. ${got.label} ${got.basis} ${got.warning || ""}`.trim(),
    source: got.source?.title || got.label
  };
}

function deerAnswer(text, ctx) {
  const state = stateFrom(text);
  const got = estimateDeer({
    date: today(ctx.now),
    lat: ctx.fix?.latitude,
    lon: ctx.fix?.longitude,
    offsetMinutes: offsetMinutes(ctx.now),
    nowMinutes: new Date(ctx.now).getHours() * 60 + new Date(ctx.now).getMinutes(),
    temp: Number.isFinite(ctx.tempF) ? { f: ctx.tempF, source: "saved forecast" } : undefined,
    wind: Number.isFinite(ctx.windMph) ? { mph: ctx.windMph, source: ctx.windSource || "saved forecast" } : undefined,
    state
  });
  return { tool: "deer", kind: "answer", text: `${got.text} ${DISCLAIMER}`, source: "Deer movement estimate on this phone" };
}

function bearingAnswer(text) {
  const pairs = [...String(text).matchAll(/(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/g)].map((m) => `${m[1]}, ${m[2]}`);
  if (pairs.length < 2) {
    return { tool: "bearing", kind: "need", text: "I need two points as latitude, longitude to work a bearing. For example 45.1, -69.2 to 45.2, -69.1.", source: "Bearing on this phone", go: { tab: "field", tile: "compass" } };
  }
  const got = courseText(pairs[0], pairs[1]);
  return { tool: "bearing", kind: got.ok ? "answer" : "need", text: got.text, source: "Bearing on this phone" };
}

/**
 * One step. `inChain` lets a bare unit conversion run the calculator; alone, that stays on the
 * existing assistant path so "convert 5 miles to km" is unchanged.
 */
export function decideTool(text, ctx = {}) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const now = ctx.now || Date.now();
  const local = { ...ctx, now };
  const opened = OPEN.exec(raw.replace(/[?.!]+$/, ""));
  if (opened) {
    const item = openGo(opened[1]);
    if (item) {
      if (item.tool === "sos") return sosAnswer();
      if (item.tool === "morse") return { ...morseAnswer(raw), kind: "open", go: item.go };
      if (item.tool === "weather") return weatherAnswer(raw, local);
      const extra = item.tool === "camera" ? " The camera gives hints, never a verdict. Nothing is uploaded." : "";
      const party = item.tool === "party" ? " Updates go out sealed, once a minute, only while Yehsa is open, and only to people you verified. This question sent nothing." : "";
      return { tool: item.tool, kind: "open", text: `Opening ${item.label}.${extra}${party}`, source: item.label, go: item.go };
    }
  }
  if (/\b(send|text)\b/i.test(raw) && /\b(sos|emergency)\b/i.test(raw)) return sosAnswer();
  if (/\b(delete|erase|remove)\b/i.test(raw) && /\b(chat|contact|conversation|message)\b/i.test(raw)) {
    return { tool: "connect", kind: "confirm", text: "Nothing was deleted. Removing a contact or a chat needs the confirmation in Connect.", source: "Connect", go: { tab: "people", request: "messages" } };
  }
  if (/\b(send|text)\b/i.test(raw) && /\b(message|text|chat)\b/i.test(raw) && !/\bsos\b/i.test(raw)) {
    return { tool: "connect", kind: "confirm", text: "Nothing was sent. Open Connect, pick the person, and send it there.", source: "Connect", go: { tab: "people", request: "messages" } };
  }
  if (/\bballistics?\b|\bbullet drop\b|\bmuzzle velocity\b|\bballistic coefficient\b/i.test(raw) || (presetFrom(raw) && /\b(drop|trajectory|zero|grain|fps)\b/i.test(raw))) {
    return ballisticsAnswer(raw, local);
  }
  if (/\bmorse\b/i.test(raw)) return morseAnswer(raw);
  if (/\b(scent cone|scent)\b/i.test(raw) || /\bwind\b/i.test(raw) && /\bcone\b/i.test(raw)) return scentAnswer(local);
  if (/\b(weather radio|noaa|scan for radio|radio station|emergency radio)\b/i.test(raw) || /^scan\b/i.test(raw) && /\bradio\b/i.test(raw)) return radioAnswer(local);
  if (/\b(compass heading|my heading|direction am i facing|what direction am i)\b/i.test(raw)) return compassAnswer(local);
  if (/\b(bearing|course)\b/i.test(raw) && /\b(between|from|to|points)\b/i.test(raw) && !/\bdistance and bearing\b/i.test(raw)) return bearingAnswer(raw);
  if (/\b(sunrise|sunset|sun times|solar noon)\b/i.test(raw)) return sunAnswer(raw, local);
  if (/\b(moonrise|moonset|moon times|moon phase)\b/i.test(raw)) return moonAnswer(local);
  if (/\b(legal light|shooting light|legal shooting)\b/i.test(raw)) return legalAnswer(raw, local);
  if (/\b(deer movement|will deer move|deer estimate)\b/i.test(raw)) return deerAnswer(raw, local);
  if (/\b(identify this|what plant is this|camera id|identify a plant)\b/i.test(raw)) {
    return { tool: "camera", kind: "open", text: "The camera gives hints, never a verdict. Nothing is uploaded. Opening Identify.", source: "Identify", go: { tab: "field", tile: "identify" } };
  }
  if (/\b(blood trail|public land|gmu|game management unit)\b/i.test(raw) && /^(?:please\s+)?(?:open|show|go to|turn on|switch on)\b/i.test(raw)) {
    return { tool: "hunt", kind: "open", text: "Those layers are on the Hunt map. Opening it. I won't draw a boundary that isn't in the pack.", source: "Hunt map", go: { tab: "map", request: "hunt" } };
  }
  if (/\b(hunt party|hunting party)\b/i.test(raw)) {
    return { tool: "party", kind: "open", text: "A hunt party sends sealed updates once a minute while Yehsa is open, only to people you verified. This question sent nothing. Opening Hunt party.", source: "Hunt party", go: { tab: "people", request: "party" } };
  }
  if (/\breason(?:ing)? across books\b/i.test(raw) && /\b(open|where|switch|turn)\b/i.test(raw)) {
    return { tool: "reasoning", kind: "open", text: "Reasoning across books is the switch in Helpers. Naming two books in a question still reads those books. Opening Helpers.", source: "Helpers", go: { screen: "helpers" } };
  }
  const route = routeOf(raw);
  if (route && (ctx.inChain || /^(?:plan|find|make|start)\b/i.test(raw))) {
    return { tool: "map", kind: "route", text: routeIntentReply(route), source: "Map route on this phone", route };
  }
  if (weatherIntent(raw) && (ctx.inChain || /\bwind speed\b/i.test(raw) || /\bwhich way\b/i.test(raw))) {
    return weatherAnswer(raw, local);
  }
  if (ctx.inChain) {
    const calc = calculate(raw);
    if (calc?.text) {
      const yards = num(raw, /(\d{2,4})\s*(?:yards|yds|yd)\b/i);
      const meters = num(calc.text, /is\s+(\d+(?:\.\d+)?)\s*meters/i);
      return { tool: "calculator", kind: "answer", text: calc.text, source: "Calculator on this phone", carry: { yards, meters } };
    }
  }
  return null;
}

function splitSteps(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const ctx = { inChain: true, now: Date.now() };
  // "How do I set it and then splint" is one medical question. Split only when every part is a tool.
  const then = raw.split(/\s*,?\s+then\s+|\s+and then\s+/i).map((part) => part.trim()).filter(Boolean);
  if (then.length > 1 && then.every((part) => decideTool(part, ctx))) return then;
  const and = raw.split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean);
  if (and.length === 2 && and.every((part) => decideTool(part, ctx))) return and;
  return [raw];
}

/**
 * One request. A single weather question returns null so the existing weather handler stays.
 * A chain, or any other function, returns { handler, steps, text }.
 */
export function runAskChain(text, ctx = {}) {
  const now = ctx.now || Date.now();
  const parts = splitSteps(text);
  const steps = [];
  let carried = { ...ctx, now, inChain: parts.length > 1 };
  for (const part of parts) {
    const step = decideTool(part, carried);
    if (!step) {
      if (parts.length === 1) return null;
      steps.push({ tool: "none", kind: "plain", ran: false, ask: part, text: `This step did not run: "${part}" is not one of the functions on this phone.`, source: "Ask" });
      continue;
    }
    steps.push({ ...step, ask: part, ran: step.ran !== false && step.kind !== "need" });
    if (step.carry) carried = { ...carried, ...step.carry, inChain: true };
  }
  if (steps.length === 1 && steps[0].tool === "weather" && !carried.forceWeather) return null;
  const textOut = steps.map((step, index) => {
    const ran = step.ran === false || step.kind === "need" || step.kind === "plain" && /did not run/.test(step.text) ? "did not finish" : "ran";
    return `${index + 1}. ${step.tool} (${ran}) — ${step.text}${step.source ? ` Source: ${step.source}.` : ""}`;
  }).join("\n\n");
  const handler = steps.length > 1 ? "chain" : `tool:${steps[0].tool}`;
  return { handler, steps, text: textOut };
}

export const ASK_FUNCTIONS = [
  { id: "weather", single: "what is the wind speed", singleHandler: "weather" },
  { id: "calculator", single: "12 * 7", singleHandler: "notes:calculator" },
  { id: "calculator-convert", single: "convert 5 miles to km", singleHandler: "assistant:calculate" },
  { id: "ballistics", single: "ballistics for .308", singleHandler: "tool:ballistics" },
  { id: "ballistics-need", single: "calculate bullet drop at 300 yards", singleHandler: "tool:ballistics" },
  { id: "compass", single: "what is my compass heading", singleHandler: "tool:compass" },
  { id: "bearing", single: "bearing from 45.1, -69.2 to 45.2, -69.1", singleHandler: "tool:bearing" },
  { id: "sun", single: "sunrise at 45.1, -69.2", singleHandler: "tool:sun" },
  { id: "moon", single: "moonrise tonight", singleHandler: "tool:moon" },
  { id: "legal-light", single: "legal light in Maine", singleHandler: "tool:legal-light" },
  { id: "deer", single: "deer movement estimate", singleHandler: "tool:deer" },
  { id: "scent", single: "scent cone", singleHandler: "tool:scent" },
  { id: "library", single: "open the library", singleHandler: "tool:library" },
  { id: "party", single: "open hunt party", singleHandler: "tool:party" },
  { id: "radio", single: "scan for radio", singleHandler: "tool:radio" },
  { id: "morse", single: "how do i signal with morse", singleHandler: "tool:morse" },
  { id: "sos", single: "send an sos", singleHandler: "tool:sos" },
  { id: "camera", single: "identify this plant", singleHandler: "tool:camera" },
  { id: "map", single: "open the map", singleHandler: "tool:map" },
  { id: "downloads", single: "open downloads", singleHandler: "tool:downloads" },
  { id: "reasoning", single: "open helpers", singleHandler: "tool:reasoning" },
  { id: "connect", single: "send a message to Sam", singleHandler: "tool:connect" },
  { id: "hunt", single: "show the blood trail", singleHandler: "tool:hunt" }
];

export { PRESETS };
