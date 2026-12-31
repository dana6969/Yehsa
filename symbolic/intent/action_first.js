// R17 action-first pre-router (Dana, Dec 1: "Parse the requested action before interpreting the
// subject. Preserve the entire document query and prevent unrelated engines from overriding
// explicit commands."). One pure function runs before every subject engine in Ask (map query,
// social turn, directions, book/section/compare/reasoning routes, weather, field notes, great-circle
// navigation, calculator, scripture). It reads, in this order:
//   1. an imperative command verb at the start ("download", "fetch", "find", "open", "navigate to"...)
//   2. its argument span, kept verbatim (only a trailing "please"/"for me" is trimmed)
//   3. what kind of object that argument is (a document, a map, the weather, a waypoint/note, a
//      place), from structure: document nouns, format words, identifiers, quotes, "map(s)".
// The verb plus the object type picks one family. A bound family's handler runs and the others
// are skipped, so a place name, a number, a unit or a weather word inside a title cannot pull the
// command into another engine. Questions ("how far is Mexico City") are never bound here.
// No network, no per-title lists, never on getMappedAction.
import { identifierSpans } from "../docs/doc_ids.js";
import { hasFilingIdentifier } from "../docs/filing_query.js";
import { routeIntent } from "../routing/route_intent.js";

const LEAD = /^(?:(?:hey|hi|ok(?:ay)?|yehsa|so|now|and|then)[,!]?\s+)*(?:please\s+)?(?:(?:can|could|would|will) you(?: please)?\s+|i(?:'d| would) like (?:you )?to\s+|go ahead and\s+|try to\s+|help me\s+)?(?:please\s+)?/i;

// [class, verb regex]. Longest phrases first. Every verb is matched only at the start of the request.
const VERBS = [
  ["fetch", /^(?:re-?download|download|fetch|retrieve|obtain|pull down|save (?:a|me a) copy of|get (?:me )?(?:a |the )?(?:copy|pdf|file|scan) of|grab (?:me )?(?:a )?copy of|i (?:need|want|would like|'d like) to (?:download|fetch|save)|let me download)\b/i],
  ["route", /^(?:navigate|navigation|nav|route(?: me)?|give me directions|get directions|directions|take me|drive me|walk me|guide me|lead me|get me|bring me(?: back)?)(?=\s+(?:back\s+)?(?:to|over to|towards?)\b)/i],
  ["route", /^(?:give me |get me |show me |i need |i want )?(?:the\s+)?(?:(?:driving|walking|hiking)\s+)?(?:directions|a route|the route|turn[- ]by[- ]turn)(?=\s+(?:from here\s+)?to\b)/i],
  ["calc", /^(?:calculate|compute|convert|solve|work out|figure out|add up|multiply|divide|subtract)\b/i],
  ["speak", /^(?:speak|read (?:it|that|this|the (?:last )?answer)(?: (?:out )?aloud)?|read aloud|say (?:it|that) (?:again|aloud))\b/i],
  ["translate", /^translate\b/i],
  ["import", /^import\b/i],
  ["open", /^(?:open(?: up)?|read(?: me)?|show me|display|view|summari[sz]e|sum up)\b/i],
  ["find", /^(?:find(?: me)?|search(?: the (?:web|internet))?(?: for)?|look up|look for|locate|track down|hunt down|i(?:'m| am) looking for)\b/i],
  ["get", /^(?:pull up|get(?: me)?|grab(?: me)?|bring me|send me|give me|i (?:need|want|would like|'d like)(?: to (?:get|read|find|see))?)\b/i],
  ["save", /^(?:save|keep|store|log|mark|drop|set|put|pin|record)\b/i]
];

const QUESTION = /^(?:how|what|what's|whats|why|when|where|who|whom|whose|which|is|are|was|were|do|does|did|should|could|would|can|will|am|has|have|had|may|might)\b/i;

// Nouns and words that say the object is a document. A title can contain any other word
// (station, bearing, weather, chapter, Genesis, 5 miles) without changing what is asked for.
const DOC_NOUN = "pdfs?|epubs?|e-?books?|txt|documents?|docs?|files?|records?|reports?|manuals?|field manuals?|handbooks?|guides?|guidebooks?|books?|booklets?|pamphlets?|brochures?|papers?|memos?|memorand(?:um|a)|cables?|transcripts?|dossiers?|archives?|minutes|briefs?|affidavits?|testimony|depositions?|indictments?|filings?|directives?|regulations?|regs|statutes?|ordinances?|treat(?:y|ies)|charters?|publications?|bulletins?|circulars?|almanacs?|textbooks?|digests?|journals?|diar(?:y|ies)|letters?|correspondence|declassified|foia|reading room|scans?|copy";
const DOC_WORD_RE = new RegExp(`\\b(?:${DOC_NOUN})\\b`, "i");
const FORMAT_RE = /\b(?:pdf|epub|e-?book|txt|plain text)\b/i;
const QUOTED = /^["“'‘].+["”'’]$|["“].{3,}["”]/;

const MAP_OBJECT = /^(?:the\s+|a\s+|an\s+|some\s+)?(?:offline\s+|topo(?:graphic)?\s+|street\s+|city\s+|road\s+|trail\s+|terrain\s+|hunting\s+|satellite\s+|elevation\s+)*(?:maps?|map packs?|tiles|topo|offline area|area|region)(?:\s+(?:of|for|around|near|covering|in)\s+.+)?$|^.+\s(?:maps?|map packs?|tiles|topo maps?)$/i;
const WEATHER_OBJECT = /^(?:the\s+)?(?:latest\s+|current\s+|local\s+|today'?s\s+|tonight'?s\s+|tomorrow'?s\s+|weekly\s+|hourly\s+)?(?:weather(?:\s+(?:forecast|report|update|alerts?|warnings?))?|forecasts?|radar|barometer(?: reading)?)(?:\s+(?:for|in|at|near|around)\s+.+|\s+(?:today|tonight|tomorrow|now|here|this week|this weekend))?$/i;
const APP_OBJECT = /^(?:a\s+|the\s+|this\s+|my\s+)?(?:waypoint|pin|point|mark|note|log|position|location|place|spot)\b/i;
const PART_REF = /^(?:the\s+)?(?:(?:first|last|next|previous|\d{1,4}(?:st|nd|rd|th)?)\s+)?(?:chapter|page|section|verse|article|part|paragraph|appendix|amendment)\b/i;

function trimArg(text) {
  return String(text || "")
    .replace(/[?!.]+$/, "")
    .replace(/\s+(?:for me|please|right now|now|thanks|thank you|to (?:my|the|this) phone|onto (?:my|the|this) phone|so (?:i|you) can .*)$/i, "")
    .replace(/[?!]+$/, "")
    .replace(/\.$/, "")
    .trim();
}

/** What the argument names: "document" | "map" | "weather" | "app" | "part" | "thing". */
export function objectType(arg) {
  const a = String(arg || "").trim();
  if (!a) return "none";
  const docWord = DOC_WORD_RE.test(a);
  const ids = identifierSpans(a).length > 0 || hasFilingIdentifier(a);
  if (/^(?:the )?(?:library of congress|europe pmc|pubmed|biomedical research)\s*[:–-]?\s+\S/i.test(a)) return "document";
  if (FORMAT_RE.test(a) || ids || QUOTED.test(a)) return "document";
  if (PART_REF.test(a)) return "part";
  if (!docWord && WEATHER_OBJECT.test(a)) return "weather";
  if (!docWord && MAP_OBJECT.test(a)) return "map";
  if (!docWord && APP_OBJECT.test(a)) return "app";
  if (docWord) return "document";
  return "thing";
}

/**
 * The command at the start of a request, or null for a question or plain talk.
 * { verb, verbClass, arg, object, lead } — arg is the request's own words after the verb.
 */
export function parseAction(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (raw.length < 4 || raw.length > 300) return null;
  const body = raw.replace(LEAD, "");
  if (QUESTION.test(body)) return null;
  for (const [verbClass, re] of VERBS) {
    const m = re.exec(body);
    if (!m) continue;
    let rest = body.slice(m[0].length).trim();
    if (verbClass === "route") rest = rest.replace(/^(?:from here\s+)?(?:back\s+)?(?:to|over to|towards?)\s+/i, "");
    else if (verbClass !== "fetch") rest = rest.replace(/^(?:me\s+)?(?:a copy of\s+)?/i, "");
    else rest = rest.replace(/^(?:a copy of\s+)/i, "");
    const arg = trimArg(rest);
    const bare = arg.replace(/^(?:the|a|an|that|this|some|my)\s+/i, "");
    return { verb: m[0].trim().toLowerCase(), verbClass, arg, bare, object: objectType(bare), lead: raw.slice(0, raw.length - body.length) };
  }
  return null;
}

/**
 * The family an explicit command binds to, or null (the ordinary Ask order runs unchanged).
 * { family, action, arg, object, skip } — skip lists the subject engines that must not run.
 *   document  search for the document named by arg (consent card before any download)
 *   library   open/read something by name: the book/document routes only
 *   route     directions to a place (the Map)
 *   weather   "download/get the forecast": the one weather service
 *   calc      the calculator
 *   assistant waypoint / note / speak (readAssistant, approve card)
 *   cannot    a command Yehsa has no engine for (translate): say so, send nothing
 *   import    importing a file: say where the Import button is
 */
export function preRoute(text) {
  const act = parseAction(text);
  if (!act) return null;
  const { verbClass, object, arg, bare } = act;
  const SUBJECT = ["map-query", "social", "route", "book-routes", "doc", "assistant", "weather", "notes"];
  const bind = (family, keep = []) => ({ family, action: verbClass, verb: act.verb, arg, bare, object, skip: SUBJECT.filter((s) => !keep.includes(s)) });
  if (!bare) return null;
  switch (verbClass) {
    case "fetch":
      // An explicit download is for a document unless the object is plainly a map area or the weather.
      // "download the forecast": the weather service (same location consent as any weather question).
      if (object === "weather") return bind("weather", ["weather", "notes"]);
      if (object === "map") return null;
      if (object === "app" && /^(?:waypoints?|pins?|points?|marks?|notes?|logs?|position|location|place|spot)$/i.test(bare)) return null;
      return bind("document");
    case "get":
    case "find":
      if (object === "document") return bind("document");
      if (verbClass === "get" && object === "weather") return bind("weather", ["weather", "notes"]);
      return null;
    case "open":
      if (object === "document" || object === "part") return bind("library", ["book-routes"]);
      return null;
    case "route":
      // "navigate to the Mexico City Station file", "go to chapter 3": the object is a document or a
      // part of one, so it opens in the reader; it is not a place to drive to.
      if (object === "document" || object === "part") return bind("library", ["book-routes"]);
      {
        // The place has to pass the Map's own check ("directions to purify water" is a how-to).
        const r = routeIntent(String(text || "").replace(LEAD, ""));
        return r ? { ...bind("route", ["route"]), route: r } : null;
      }
    case "calc":
      return bind("calc", ["assistant", "notes"]);
    case "speak":
      return bind("assistant", ["assistant"]);
    case "save":
      if (object === "document" && /^(?:save|keep|store)$/i.test(act.verb)) return bind("document");
      if (object === "app") return bind("assistant", ["assistant"]);
      return null;
    case "translate":
      return bind("cannot");
    case "import":
      return bind("import");
    default:
      return null;
  }
}

export function preRouteSkips(bound, engine) {
  return Boolean(bound?.skip?.includes(engine));
}
