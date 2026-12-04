// R17: the phone's Ask order (src/phone/YehsaApp.js runAsk) as one pure function, so routing is
// tested deterministically offline. Each step is the same module the phone calls, gated by the
// same preRoute binding. No network: nothing here searches or downloads.
//   routeTyped(text, ctx) -> { handler, detail }
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { preRoute, preRouteSkips } from "../../symbolic/intent/action_first.js";
import { socialTurn, newThread } from "../../symbolic/yehsa_voice.js";
import { routeIntent } from "../../symbolic/routing/route_intent.js";
import { routeAsk } from "../../symbolic/reasoning/ask_route.js";
import { reasoningAcrossBooksOn } from "../../src/phone/reasoning_setting.js";
import { documentIntent, documentQuery } from "../../symbolic/docs/doc_find.js";
import { readAssistant } from "../../symbolic/assistant_intent.js";
import { weatherIntent } from "../../symbolic/weather_service.js";
import { askField } from "../../symbolic/phone_field.js";
import { libraryList } from "../../symbolic/library/library.js";
import { runAskChain } from "../../symbolic/ask_tools.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let passages = null;
function notes() {
  if (!passages) {
    const books = JSON.parse(fs.readFileSync(path.join(ROOT, "symbolic_memory/books_index.json"), "utf8"));
    passages = books.passages || books;
  }
  return passages;
}

export function routeTyped(typed, { entries = libraryList(), docs = [], thread = newThread(), onRoute = true, runNotes = true, reasoning = reasoningAcrossBooksOn() } = {}) {
  const bound = preRoute(typed);
  if (bound?.family === "cannot" || bound?.family === "import") return { handler: bound.family, bound };
  if (!preRouteSkips(bound, "map-query") && (/\b(nearest water|show water|where is water)\b/i.test(typed) || /\belevation here\b/i.test(typed))) return { handler: "map-query", bound };
  const social = preRouteSkips(bound, "social") ? null : socialTurn(typed, thread);
  if (social && social.kind !== "ask") return { handler: "social", bound };
  const effective = social?.kind === "ask" ? social.ask : typed;
  const wantsRoute = onRoute && !preRouteSkips(bound, "route") && !/\b(?:last|that|my) (?:point|waypoint|mark)\b/i.test(effective) ? (bound?.route || routeIntent(effective)) : null;
  if (wantsRoute) return { handler: "route", detail: wantsRoute, bound };
  const routeText = bound?.family === "library" && bound.action === "route" ? `open ${bound.bare}` : effective;
  const route = preRouteSkips(bound, "book-routes") ? null : routeAsk(routeText, { entries, recentFound: null, docs, reasoning });
  if (route) return { handler: `book-route:${route.kind}`, detail: route, bound };
  if (bound?.family === "library") return { handler: "library-miss", bound };
  const wantsDoc = documentIntent(effective);
  if (bound?.family === "document" && !wantsDoc) return { handler: "doc-clarify", bound };
  if (wantsDoc) return { handler: "doc-find", detail: { ...wantsDoc, sent: documentQuery(wantsDoc) }, bound };
  const chain = runAskChain(effective, {});
  if (chain) return { handler: chain.handler, detail: chain, bound };
  const intent = preRouteSkips(bound, "assistant") ? { kind: "talk" } : readAssistant(effective, { here: null, hereLabel: "", held: null, waypoints: [] });
  if (intent.kind !== "talk" && intent.type !== "ask-model") return { handler: `assistant:${intent.type || intent.kind}`, bound };
  if (bound?.family === "weather" || (!preRouteSkips(bound, "weather") && weatherIntent(effective))) return { handler: "weather", bound };
  if (!runNotes) return { handler: "notes", bound };
  const field = askField(effective, notes(), { session: { consent: false }, learned: null });
  return { handler: `notes:${field.kind || (field.answered ? "answer" : "miss")}`, detail: { symbol: field.symbol || null, answered: field.answered }, bound };
}
