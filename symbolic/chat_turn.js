import { ASK_FUNCTIONS } from "./ask_tools.js";
import { phoneLexical, phoneMedicalSize } from "./phone_corpus.js";
import { continueForSources } from "./reasoning/compare_sources.js";

// Session wording for the phone chat. This does not store a profile and does not claim new powers.

const CAPABILITY = /\b(what can you do|what are your capabilities|your capabilities|what do you do|who are you|what are you)\b/i;

export function isCapabilityQuestion(text) {
  return CAPABILITY.test(String(text || ""));
}

export function continueUtterance(text, prior, opts = {}) {
  const raw = String(text || "").trim();
  const base = String(prior?.utterance || "").replace(/[?!.]+$/g, "").trim();
  if (!raw || !base) return raw;
  const short = raw.replace(/[?!.]+$/g, "").trim();
  const follow = /^(and|also|what about|how about)\b/i.test(short)
    || /^(for|about)\s+\w+$/i.test(short);
  if (!follow) return raw;
  // A new book or subject in the new question wins; the previous question is not prepended
  // in a way that would keep the old book in the query. Short qualifiers ("and for kids?")
  // still attach to the prior question.
  return continueForSources(raw, prior, opts).text;
}

export function capabilitySummary(meta = {}) {
  const handlers = Array.isArray(meta.handlers) && meta.handlers.length ? meta.handlers : ASK_FUNCTIONS.map((item) => item.id);
  const headwords = Number.isFinite(meta.countedHeadwords) ? meta.countedHeadwords : phoneLexical().size;
  const medical = Number.isFinite(meta.countedMedical) ? meta.countedMedical : phoneMedicalSize();
  const names = new Set(handlers);
  const lines = ["I answer from what is installed on this phone."];
  if (names.has("library") || meta.fieldNotes) {
    lines.push("I can read the field notes in this install about field care, plants, water, shelter, and navigation, and I can quote the scripture index with the title and the passage.");
    lines.push("Those quotes are what the texts say, not a verdict from me.");
  }
  if (names.has("calculator") || names.has("calculator-convert")) {
    lines.push("I can do arithmetic and convert length, mass, volume, temperature, speed, and time.");
  }
  if (names.has("map")) {
    lines.push("I can show installed offline map packs, measure between two points, and keep waypoints and a track once you turn on location.");
    lines.push("Street and terrain coverage depends on installed packs; live routing is a separate setting. I have no live city traffic feed. I cannot open or control other apps.");
  }
  lines.push("If you ask me to save a waypoint, measure, hold or unlock a place, scan for peers, speak an answer, or save a note, I show an approval card. Nothing in that list runs until you tap Approve.");
  lines.push("Holding a place and sharing a place each need their own consent. Sharing still does not transmit from this screen.");
  lines.push(meta.lookUpEnabled === true
    ? "Look up live questions is on. A miss can go to a web search, and I quote what the pages say with links."
    : "I don't go online on my own. With Look up live questions turned on, a question my notes miss goes to a web search, and I quote what the pages say with links. If you connect an AI model, I ask you before I send it a question. What I learn from you stays on this phone.");
  lines.push(`A dictionary pack of ${headwords} headwords is on this phone.`);
  lines.push(`Medical names counted on this phone: ${medical}.`);
  if (Number.isInteger(meta.packCount)) lines.push(`Map packs installed: ${meta.packCount}.`);
  if (Number.isInteger(meta.bookCount)) lines.push(`Loaded book sources: ${meta.bookCount}.`);
  if (typeof meta.location === "boolean") lines.push(`Location consent: ${meta.location ? "on" : "off"}.`);
  if (meta.provider) lines.push(`Optional model provider: ${meta.provider}; sending requires approval.`);
  lines.push(`Ask handlers registered: ${handlers.join(", ")}.`);
  const granted = Object.entries(meta.permissions || {}).filter(([, on]) => on).map(([name]) => name);
  if (granted.length) lines.push(`Permissions granted: ${granted.join(", ")}.`);
  return lines.join(" ");
}

function readableSource(value) {
  const raw = String(value || "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!raw || /^(?:reference|field|note|symbol|kind|facts)$/i.test(raw)) return "";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function sourceChips(result) {
  if (Array.isArray(result?.chips) && result.chips.length) {
    return [...new Set(result.chips.map(readableSource).filter(Boolean))].slice(0, 4);
  }
  const chips = [];
  for (const hit of result?.hits || []) {
    const label = readableSource(hit?.title) || readableSource(hit?.source) || readableSource(hit?.symbol);
    if (label) chips.push(label);
  }
  const named = readableSource(typeof result?.source === "string" ? result.source : result?.source?.title);
  if (named) chips.push(named);
  if (!chips.length) {
    const kind = readableSource(result?.symbol) || readableSource(result?.kind);
    if (kind) chips.push(kind);
  }
  return [...new Set(chips)].slice(0, 4);
}

// Only a real answer to the user's own question gets "Was this useful? Yes / Not quite".
// Misses, status lines, approval cards, errors, thank-yous, and capability blurbs never do.
export function isFeedbackEligible(result) {
  if (!result || result.answered !== true || !result.text) return false;
  if (result.kind === "about" || result.kind === "calculator" || result.kind === "weather") return false;
  return true;
}
