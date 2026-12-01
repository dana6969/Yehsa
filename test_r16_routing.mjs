// R16 integration: core routing bugs the integrated-answer bench found (PR #53), fixed on the
// integrated branch. A topic in a plain bundled book is answered from that book, never from scripture.
import assert from "node:assert/strict";
import test from "node:test";
import { ask } from "./symbolic/ask.js";
import { routeAsk } from "./symbolic/reasoning/ask_route.js";
import { libraryList } from "./symbolic/library/library.js";
import { planBookRequest } from "./symbolic/library/book_request.js";
import { plainBookRoute } from "./symbolic/library/plain_book.js";
import { textHasToken } from "./symbolic/book_search.js";

const CASES = [
  { q: "what does the story of the great war say about submarines", book: "book:great-war-5", want: /submarine/i },
  { q: "what happened at verdun in the great war", book: "book:great-war-5", want: /Verdun/ },
  { q: "what powers does congress have in the constitution", book: "book:us-constitution", want: /Congress/ },
  { q: "what does the constitution say about the president", book: "book:us-constitution", want: /President/ }
];

test("a topic in the Great War book or the Constitution is answered from that book, with its title, not scripture", () => {
  for (const c of CASES) {
    const got = ask(c.q, { agents: false });
    assert.equal(got.answered, true, c.q);
    assert.notEqual(got.kind, "spiritual", c.q);
    assert.equal(got.symbol, `library:${c.book}`, c.q);
    assert.match(got.text, c.want, c.q);
    assert.doesNotMatch(got.text, /Jeremiah|Samuel|Hermes|Bible \(KJV\)/, c.q);
  }
});

test("phone Ask routes the same questions to the book path (routeAsk -> book entry)", () => {
  const entries = libraryList();
  for (const c of CASES) {
    const route = routeAsk(c.q, { entries, docs: [] });
    assert.equal(route?.kind, "book", c.q);
    assert.equal(route.book.entry.id, c.book, c.q);
    assert.equal(route.book.req.kind, "about", c.q);
  }
});

test("scripture and manual 'about' questions still go to the scripture/manual quoting path", () => {
  const entries = libraryList();
  for (const q of ["what does the tao say about water", "what does the dhammapada say about anger", "what does the bible say about love", "what does the survival manual say about water"]) {
    assert.equal(planBookRequest(q, { entries }), null, q);
    assert.equal(plainBookRoute(q), null, q);
  }
  assert.equal(ask("what does the tao say about water", { agents: false }).kind, "spiritual");
});

test("'in the <book>' only fires for a full plain-book title match", () => {
  const entries = libraryList();
  for (const q of ["how do I find water in the desert", "how do I purify water in the great outdoors", "what is love in the bible", "how to start a fire in the rain"]) {
    assert.equal(planBookRequest(q, { entries }), null, q);
  }
});

test("filing tokens still match whole case numbers after the per-token cache", () => {
  assert.equal(textHasToken("Smith v. Jones, No. 2:23-cv-01234, ECF No. 45", "2:23-cv-01234"), true);
  assert.equal(textHasToken("Smith v. Jones, No. 2:23-cv-01235", "2:23-cv-01234"), false);
  assert.equal(textHasToken("water and fire", "water"), true);
});
