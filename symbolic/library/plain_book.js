// R16: a question about a topic in one plain bundled book (The Story of the Great War, the
// Constitution), answered from that book's own text with its pages: never from scripture by meaning.
// Pure (the caller loads the book), so node Ask, the phone speed test and tests share it. Phone Ask
// reaches the same answer through routeAsk -> planBookRequest -> libraryAnswer.
import { planBookRequest, isPlainBook } from "./book_request.js";
import { libraryList } from "./library.js";
import { aboutAnswer } from "./library_answer.js";

/** { req, entry } when the question asks about a topic in a plain bundled book, else null. */
export function plainBookRoute(text) {
  const plan = planBookRequest(text, { entries: libraryList() });
  if (!plan?.entry || !isPlainBook(plan.entry) || plan.req?.kind !== "about") return null;
  return plan;
}

/** The book's own answer for that route (quotes with pages, or a plain "didn't find it"). */
export function plainBookAnswer(route, book) {
  if (!route || !book) return null;
  const got = aboutAnswer(book, route.req.topic);
  if (!got?.text) return null;
  return { ...got, symbol: `library:${route.entry.id}`, title: book.title, hits: [] };
}
