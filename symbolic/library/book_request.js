// R7: what to do with a question about a whole book or document (see docs/doc_intents.js).
// Pure, so the Ask flow and the tests share it:
//   { req, entry }          the book is on this phone: answer from it
//   { req, offer: found }   it was just listed by "download X": offer those Downloads again,
//                           then answer once one is saved
//   { req, search: intent } not on the phone and clearly a document: search for it (nothing
//                           downloads until a tap), then answer once one is saved
//   null                    not a book question: the ordinary Ask path
import { docRequest } from "../docs/doc_intents.js";
import { matchTitle, sameNameDocs } from "./library.js";

// Bundled books whose passages are in the scripture index: "what does the Dhammapada say about X"
// is answered by the scripture quoting path (exact refs, meaning), not the whole-book path.
export const SCRIPTURE_BOOK_IDS = new Set(["book:tao", "book:kybalion", "book:gita", "book:dhammapada", "book:kjv", "book:hermetica", "book:barddas"]);

/** A bundled book that is not scripture (The Story of the Great War, the Constitution). */
export function isPlainBook(entry) {
  return entry?.kind === "book" && !SCRIPTURE_BOOK_IDS.has(entry.id);
}

const QUESTION_LEAD = /^(?:please\s+)?(?:(?:what|who|which|when|where|why|how)(?:'s| is| are| was| were| did| does| do| happened| happens)?|tell me(?: about)?|explain|describe|list)\b\s*/i;
const TOPIC_STOP = new Set(["the", "a", "an", "of", "to", "at", "on", "does", "do", "did", "have", "has", "had", "is", "are", "was", "were", "it", "say", "says", "about", "there", "that", "this", "they", "them", "what", "happened", "happen"]);

/**
 * R16: "what happened at Verdun in the Great War", "what powers does Congress have in the
 * Constitution": a question about a topic inside one named plain book (not scripture, not a manual),
 * answered from that book. The book name has to match a title or alias fully.
 */
export function inBookRequest(text, entries = []) {
  const raw = String(text || "").replace(/[?!.]+$/, "").trim();
  const m = /^(.+?)\s+(?:in|from|according to)\s+(?:the\s+)?(.+)$/i.exec(raw);
  if (!m) return null;
  const hit = matchTitle(entries, m[2]);
  if (!hit || hit.score < 1 || !isPlainBook(hit.entry)) return null;
  const topic = m[1].replace(QUESTION_LEAD, "").split(/\s+/).filter((w) => w && !TOPIC_STOP.has(w.toLowerCase())).join(" ");
  if (topic.replace(/[^a-z0-9]/gi, "").length < 3) return null;
  const req = { kind: "about", target: m[2].trim(), topic, needsMatch: true };
  return hit.entry.kind === "document" ? oneDoc(entries, req, hit.entry, text) : { req, entry: hit.entry };
}

// v5: a name two saved documents share ("my Wells book"): the asked subject picks the one whose title
// names it; otherwise the person is asked which, rather than one being picked by score.
function oneDoc(entries, req, entry, text) {
  const same = sameNameDocs(entries, req.target, entry);
  if (same.length < 2) return { req, entry };
  const subject = String(req.topic || String(text || "").replace(req.target, " ")).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
  const named = same.filter((e) => subject.some((w) => String(e.title).toLowerCase().split(/[^a-z]+/).some((t) => t.length >= 4 && (t.startsWith(w) || w.startsWith(t)))));
  if (named.length === 1) return { req, entry: named[0] };
  return { req, ambiguous: same };
}

export function planBookRequest(text, { entries = [], recentFound = null } = {}) {
  const req = docRequest(text);
  if (!req) return inBookRequest(text, entries);
  const hit = matchTitle(entries, req.target);
  // "What does the Dhammapada say about hatred?" stays with the scripture and manual quoting that
  // already answers it. R16: a plain bundled book ("what does the Story of the Great War say about
  // submarines", "... the Constitution say about the president") is answered from that book; it was
  // falling through to scripture by meaning (a Jeremiah verse, a Hermes passage).
  if (hit && req.kind === "about" && (hit.entry.kind === "manual" || (hit.entry.kind === "book" && !isPlainBook(hit.entry)))) return null;
  if (hit && hit.entry.kind === "document") return oneDoc(entries, req, hit.entry, text);
  if (hit) return { req, entry: hit.entry };
  if (recentFound?.candidates?.length) {
    const names = [{ id: "query", title: recentFound.query || "" }, ...recentFound.candidates.map((c) => ({ id: c.id, title: c.title }))];
    if (matchTitle(names, req.target)) return { req, offer: recentFound };
  }
  if (req.needsMatch || req.kind === "open") return null;
  return { req, search: { query: req.target, format: "any", book: true } };
}

/** Can any listed copy actually be downloaded (a real file, under the size cap)? */
export function hasDownloadable(found) {
  return Boolean(found?.candidates?.some((c) => c.downloadable !== false && !c.tooBig));
}

export function pendingLine(req, title, found = null) {
  if (found && !hasDownloadable(found)) {
    const why = found.candidates?.some((c) => c.tooBig) ? "the copies I found are over the 50 MB download limit or are library web pages" : "the copies I found are library web pages, not files I can save";
    return `"${title}" isn't on this phone yet, and ${why}. You can open them in the browser below.${req.kind === "page" ? ` I can't read you page ${req.n} until a copy is saved on this phone.` : ""}`;
  }
  if (req.kind === "page") {
    return `"${title}" isn't on this phone yet, so I can't read you page ${req.n}. Here are copies I can download. Tap Download on one, and I'll show page ${req.n} from its own text as soon as it's saved.`;
  }
  const what = req.kind === "chapters" ? "its chapters" : req.kind === "chapter" ? `chapter ${req.n === -1 ? "the last one" : req.n}` : req.kind === "summary" ? "a summary" : req.kind === "about" ? `what it says about ${req.topic}` : "it";
  return `"${title}" isn't on this phone yet. Tap Download on the one you want, and I'll give you ${what} from its own text as soon as it's saved.`;
}
