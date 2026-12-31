// R8: which path a typed question takes on the phone before the field notes are asked. One pure
// function, used by Ask (YehsaApp) and by the dev flows (eval/dev_r8_flows.mjs), so the order is
// tested, not just written down:
//   1. a whole-book request ("summary of kubark", "chapters of ATP 3-50.21", "open the Bible")
//   2. a comparison across two or more named sources ("compare the Tao Te Ching and the Gita on X")
//   3. a named saved document ("using The Encyclopedia of World History you just read: ...")
//   4. a broad many-part analysis question (synthesis across everything on the phone)
//   5. R9: a short two-sided history question ("Muslims and Romans"): how the two relate
//   nr2: the reasoning plan is read before every other route; section lookup only for a pure single
//   Constitution part. R17: a reasoning question (symbolic/reason/plan.js): two or more named sources with a
//   comparison, agreement or contradiction asked of a source, how two ideas relate, or several
//   questions in one about the library. Multi-source reasoning runs where "compare" did; the
//   single-source and whole-library kinds run after the R8/R9 routes so those keep their paths.
//   null: the ordinary path (field notes, then documents, learned notes, the web)
import { parseSectionRef } from "../docs/section_ref.js";
import { sectionLookup } from "../docs/section_answer.js";
import { planBookRequest } from "../library/book_request.js";
import { docReference } from "./doc_reference.js";
import { isSynthesisQuestion } from "./question_parts.js";
import { relationQuestion } from "./relation.js";
import { compareQuestion } from "./compare_sources.js";
import { planReasoning } from "../reason/plan.js";

/** Names a downloaded document can be asked by: its title, without a leading article, and a one-word
 *  name in brackets ("A Short History of the World (Wells)" -> "Wells"). */
export function docAliases(title) {
  const t = String(title || "").replace(/\s+/g, " ").trim();
  if (!t) return [];
  const out = new Set([t]);
  const bare = t.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (bare.length >= 6) out.add(bare);
  const noArticle = bare.replace(/^(?:a|an|the)\s+/i, "");
  if (noArticle.length >= 6) out.add(noArticle);
  const paren = /\(([A-Z][a-z]{3,})\)\s*$/.exec(t);
  if (paren) out.add(paren[1]);
  return [...out];
}

export function routeAsk(text, { entries = [], recentFound = null, docs = [], reasoning = true } = {}) {
  const isDoc = (e) => e?.kind === "document" || /^doc:/.test(String(e?.id || ""));
  const listed = entries.map((e) => (isDoc(e) ? { ...e, aliases: [...new Set([...(e.aliases || []), ...docAliases(e.title)])] } : e));
  const listedIds = new Set(listed.map((e) => e.id));
  const withDocs0 = [...listed, ...docs.map((d) => ({ id: d.docId ? `doc:${d.docId}` : `doc:${d.id}`, docId: d.docId || d.id, title: d.title, aliases: docAliases(d.title), kind: "document" })).filter((e) => !listedIds.has(e.id))];
  // v6: a short name two saved documents share ("Wells" for "A Short History of the World (Wells)" and
  // "Wells on the Rise of Islam") names neither: it is not kept as an alias of one of them.
  const docTitles = withDocs0.filter(isDoc).map((e) => ({ id: e.id, t: String(e.title || "").toLowerCase() }));
  const shared = (e, a) => a.split(/\s+/).length === 1 && docTitles.some((d) => d.id !== e.id && new RegExp(`\\b${a.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(d.t));
  const withDocs = withDocs0.map((e) => (isDoc(e) ? { ...e, aliases: (e.aliases || []).filter((a) => !shared(e, String(a))) } : e));
  // nr2: a reasoning question is recognised first: several named sources (or a book named by a quoted
  // line, or one the library does not hold), several parts, agree / contradict / compare / relate, one
  // part weighed against another. planReasoning returns null for a pure single lookup, so "what's my
  // second amendment", "Tao Te Ching chapter 8" and "summary of kubark" keep their own paths below.
  // Settings > "Reasoning across books (experimental)" off: no plan, so every question takes the routes
  // Ask had before reasoning (section, compare side by side, book, named doc, synthesis, relation, core).
  const plan = reasoning ? planReasoning(text, { entries: withDocs }) : null;
  // R10: "what's my second amendment", "article 1 section 8 of the constitution", "the preamble":
  // the exact part of the Constitution (a downloaded copy first, else the one bundled on the phone),
  // only when the question is that lookup and nothing more.
  const section = parseSectionRef(text);
  if (!plan && section?.constitution && sectionLookup(text, section)) return { kind: "section", section };
  // Two or more named sources ("compare the Tao Te Ching and the Gita on X") before a
  // single-book request, so "what do A and B say about X" is not treated as one title to download.
  const compare = compareQuestion(text, { entries: withDocs });
  // R17: a comparison keeps its route; the plan rides along so the app can reason over it and fall
  // back to the R8 side-by-side quotes when reasoning finds nothing.
  if (compare) return plan ? { kind: "compare", compare, plan } : { kind: "compare", compare };
  // Several questions about one saved document stay with that document's own path (named-doc, below).
  const oneSourceParts = plan && plan.why === "several questions in one" && plan.sources.length === 1 && /^doc:/.test(String(plan.sources[0].id)) && !plan.absent?.length;
  if (plan && !oneSourceParts && (plan.why !== "across the library" || plan.sources.length || plan.absent?.length)) return { kind: "reason", plan };
  const book = planBookRequest(text, { entries, recentFound });
  if (book) return { kind: "book", book };
  const named = docReference(text, docs);
  if (named) return { kind: "named-doc", named };
  if (isSynthesisQuestion(text)) return { kind: "synthesis" };
  const relation = relationQuestion(text);
  if (relation) return { kind: "relation", relation };
  if (plan) return { kind: "reason", plan };
  return null;
}
