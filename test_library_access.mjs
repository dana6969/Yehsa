// Library reachability, reader paging, and the filters on the Library screen.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { bookFromAtp, bookFromDoc, bookFromImported, bookFromText, BUNDLED_BOOKS, libraryList, MANUALS } from "./symbolic/library/library.js";
import { boardText, findNodes, libraryBoard, librarySections, readLibraryView } from "./symbolic/library/library_board.js";
import { findPages, pageFromPlace, readReaderPrefs, withPlace, emptyReaderPrefs } from "./symbolic/library/reader_prefs.js";
import { migratePlace } from "./symbolic/library/reader_migrate.js";
import { initialNav, navReduce, SETTINGS_CATEGORIES } from "./src/phone/nav_model.js";

function bundled(id) {
  const meta = BUNDLED_BOOKS.find((book) => book.id === id);
  const raw = fs.readFileSync(`assets/books/${meta.file}.ybk`, "utf8");
  return bookFromText({ id: meta.id, title: meta.title, author: meta.author, raw, headings: meta.headings, source: "Bundled public-domain text" });
}

test("the Library tab and the Field card both reach the book list", () => {
  const fromTab = navReduce(initialNav(), { type: "tab", tab: "library" });
  assert.equal(fromTab.tab, "library");
  assert.equal(fromTab.stack.length, 0);
  const indexing = SETTINGS_CATEGORIES.flatMap((group) => group.items).find((item) => item.id === "indexing");
  assert.equal(indexing.go.target, "library");
  const field = fs.readFileSync("src/phone/FieldPane.js", "utf8");
  assert.match(field, /<LibraryCard onPress=\{\(\) => setOpen\("library"\)\}/);
  assert.match(field, /open === "library"\) return <LibraryScreen/);
  const app = fs.readFileSync("src/phone/YehsaApp.js", "utf8");
  assert.match(app, /position: "absolute"/);
  assert.match(app, /horizontal/);
  assert.match(app, /setTab\("library"\)/);
  const screen = fs.readFileSync("src/phone/LibraryScreen.js", "utf8");
  assert.match(screen, /libraryEntriesNow\(\)/);
  assert.match(screen, /LIBRARY_VIEW_KEY/);
  assert.match(screen, /setIndexPaused/);
  assert.match(screen, /setIndexPolicy/);
});

test("filters, sort, and fold change the Library list and survive a fresh read", () => {
  const entries = libraryList();
  assert.ok(entries.some((entry) => entry.group === "Books in the app"));
  assert.ok(entries.some((entry) => entry.group === "Army manuals"));
  const manuals = librarySections(entries, readLibraryView({ show: "manuals", sortBy: "title", folded: {} }));
  assert.deepEqual(manuals.map((section) => section.title), ["Army manuals"]);
  assert.equal(manuals[0].data.length, MANUALS.length);
  const folded = librarySections(entries, { show: "manuals", sortBy: "title", folded: { "Army manuals": true } });
  assert.equal(folded[0].count, MANUALS.length);
  assert.equal(folded[0].data.length, 0);
  const titled = librarySections(entries, { show: "builtin", sortBy: "title", folded: {} });
  const names = titled[0].data.map((entry) => entry.title);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  const saved = JSON.stringify({ show: "builtin", sortBy: "title", folded: { "Books in the app": true } });
  const again = readLibraryView(saved);
  assert.equal(again.show, "builtin");
  assert.equal(librarySections(entries, again)[0].data.length, 0);
  const tree = libraryBoard({ entries, view: { show: "all", sortBy: "title", folded: {} }, query: "kybalion" });
  assert.match(boardText(tree), /Kybalion/);
  assert.equal(findNodes(tree, "book").some((node) => /Tao/.test(node.props.label)), false);
  const show = findNodes(tree, "toggle").find((node) => node.props.id === "show:manuals");
  assert.equal(show.props.pressed, false);
  const manualTree = libraryBoard({ entries, view: { show: "manuals", sortBy: "title", folded: {} }, query: "" });
  assert.equal(findNodes(manualTree, "toggle").find((node) => node.props.id === "show:manuals").props.pressed, true);
  assert.match(boardText(manualTree), /ATP 3-50.21/);
  assert.doesNotMatch(boardText(manualTree), /Kybalion/);
});

test("a book from each group opens, pages, searches, and keeps its place", () => {
  const tao = bundled("book:tao");
  const pack = JSON.parse(fs.readFileSync("assets/atp/atp_sections.json", "utf8"));
  const manual = bookFromAtp(pack, "atp-3-50.21");
  const imported = bookFromImported({
    books: [{ id: "notes", title: "Camp notes", author: "You" }],
    notes: [
      { bookId: "notes", title: "Water", context: "Boil cloudy water before drinking it on the trail." },
      { bookId: "notes", title: "Fire", context: "A spark on dry tinder starts the evening fire." }
    ]
  }, "notes");
  const doc = bookFromDoc(
    { id: "canning", title: "Canning guide", site: "USDA", url: "https://example.test/canning" },
    { pages: ["Cover.", "Hold a rolling boil for the jars.", "Store the jars cool."], sections: [] }
  );
  for (const book of [tao, manual, imported, doc]) {
    assert.ok(book.pages.length >= 1, book.id);
    assert.ok(book.chapters.length >= 1, book.id);
    assert.ok(String(book.pages[0]).length > 0, book.id);
    const mid = Math.min(book.pages.length, 2);
    let prefs = withPlace(emptyReaderPrefs(), book.id, mid, 40, book);
    const stored = readReaderPrefs(JSON.stringify(prefs));
    assert.equal(pageFromPlace(book, stored.places[book.id]), mid, book.id);
    assert.equal(Number.isInteger(stored.places[book.id].chapter), true, book.id);
    assert.equal(Number.isInteger(stored.places[book.id].offset), true, book.id);
    const next = Math.min(book.pages.length, mid + 1);
    prefs = withPlace(stored, book.id, next, 50, book);
    assert.equal(pageFromPlace(book, prefs.places[book.id]), next, book.id);
  }
  assert.ok(findPages(tao.pages, "Tao", 1).length >= 1);
  assert.deepEqual(findPages(doc.pages, "rolling boil", 1), [2]);
  assert.equal(findPages(imported.pages, "tinder", 1).length, 1);
  const unmoved = migratePlace("book:tao", { page: 8, at: 3 }, null);
  assert.equal(unmoved.page, 8);
  assert.equal(unmoved.migrated, undefined);
  const reader = fs.readFileSync("src/phone/ReaderScreen.js", "utf8");
  assert.match(reader, /onScrollToIndexFailed/);
  assert.match(reader, /did not open/);
  assert.match(reader, /findPages/);
  assert.match(reader, /saveReaderPrefs/);
});
