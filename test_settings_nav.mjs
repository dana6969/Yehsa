// Settings + Library reorganisation (Dana's seven categories; Library moved into Field).
// Structural: every Settings row and every Library control reaches a real screen or handler,
// nothing from the old More list was lost, search covers every category and setting, and the
// privacy defaults (location, radio, models off) are unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as nav from "./src/phone/nav_model.js";
import { MEANING_BUILT_IN, indexSummary, libraryCapabilities, libraryIndexStatus } from "./symbolic/library/index_status.js";
import { BUNDLED_BOOKS, libraryList } from "./symbolic/library/library.js";
import { addBook, emptyImported, parseTxt } from "./symbolic/book_import.js";
import { renameBook } from "./symbolic/library/library_edit.js";
import { buildInfoLines, storageRows } from "./symbolic/settings_info.js";
import { initialPosition } from "./symbolic/phone_position.js";
import { emptyModelSettings } from "./symbolic/model_link.js";
import { initialMeshSession } from "./symbolic/phone_mesh.js";

const src = (f) => fs.readFileSync(f, "utf8");
const app = src("src/phone/YehsaApp.js");
const field = src("src/phone/FieldPane.js");
const library = src("src/phone/LibraryScreen.js");

test("seven expandable categories, in Dana's order", () => {
  assert.deepEqual(nav.SETTINGS_CATEGORIES.map((c) => c.label), [
    "Appearance",
    "Privacy & Security",
    "Intelligence & Learning",
    "Connectivity & Communication",
    "Emergency & Safety",
    "Storage & Data",
    "About & Transparency"
  ]);
  for (const cat of nav.SETTINGS_CATEGORIES) {
    assert.ok(cat.icon && cat.hint && cat.items.length, cat.id);
  }
  const ids = nav.SETTINGS_ITEMS.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length, "no setting is listed twice");
  const pane = src("src/phone/MorePane.js");
  assert.match(pane, /accessibilityState=\{\{ expanded \}\}/);
  assert.match(pane, /searchSettings\(query, categories\)/);
});

test("every Settings row navigates to a real screen or handler (no dead rows)", () => {
  for (const item of nav.SETTINGS_ITEMS) {
    const go = item.go;
    assert.ok(go && ["screen", "tab", "sos"].includes(go.kind), `${item.id} has a target`);
    let state = nav.navReduce(nav.navReduce(nav.initialNav(), { type: "push", screen: "more" }), { type: "noop" });
    for (const action of nav.settingsActions(item)) state = nav.navReduce(state, action);
    if (go.kind === "screen") {
      assert.ok(nav.STACK_SCREENS.includes(go.screen), `${item.id}: ${go.screen} is a stack screen`);
      assert.equal(nav.topScreen(state), go.screen, `${item.id} opens ${go.screen}`);
      assert.ok(nav.SCREEN_TITLES[go.screen], `${go.screen} has a title`);
      const rendered = app.includes(`stackOpen("${go.screen}")`) || app.includes(`pane("${go.screen}")`);
      assert.ok(rendered, `${go.screen} is rendered by YehsaApp`);
    } else if (go.kind === "tab") {
      assert.ok(nav.TAB_IDS.includes(go.target), `${item.id}: ${go.target} is a tab`);
      assert.equal(state.tab, go.target);
      assert.deepEqual(state.stack, []);
      if (go.tile) assert.ok(field.includes(`open === "${go.tile}"`), `${item.id}: Field handles ${go.tile}`);
      if (go.request) assert.ok(app.includes(`target.request === "${go.request}"`), `${item.id}: the shell handles ${go.request}`);
    } else {
      assert.equal(state.sos, true);
    }
  }
  assert.match(app, /<MorePane onOpen=\{openSettingsItem\}/);
  assert.match(app, /if \(target\.tile\) setFieldRequest/);
  // every stack screen is reachable and rendered
  for (const screen of nav.STACK_SCREENS) {
    if (screen === "more") continue;
    assert.ok(app.includes(`stackOpen("${screen}")`) || app.includes(`pane("${screen}")`), `${screen} rendered`);
  }
});

test("nothing from the old More list was removed: each old item has a new home", () => {
  const where = {
    display: "appearance", privacy: "privacy-security", actions: "privacy-security", location: "privacy-security",
    keys: "privacy-security", trust: "privacy-security", helpers: "intelligence", models: "intelligence",
    learned: "intelligence", hotspot: "connectivity", family: "emergency", satsos: "emergency",
    downloads: "storage", did: "about", about: "about"
  };
  for (const [id, cat] of Object.entries(where)) {
    const item = nav.SETTINGS_ITEMS.find((i) => i.id === id);
    assert.ok(item, `${id} is still in Settings`);
    assert.equal(item.category, cat, `${id} is under ${cat}`);
  }
  // The old More > Library is now Field > Library, and Settings still finds it.
  assert.ok(!nav.STACK_SCREENS.includes("library"), "no second Library screen");
  assert.match(field, /open === "library"/);
  assert.equal(nav.searchSettings("library")[0].items[0].go.tile, "library");
  assert.equal(nav.filterDestinations("library")[0].tile, "library", "Ask or go reaches Field > Library");
});

test("search works across all categories and individual settings", () => {
  const first = (q) => nav.searchSettings(q).flatMap((c) => c.items).map((i) => i.id);
  assert.deepEqual(first("night"), ["display"]);
  assert.deepEqual(first("amber"), ["display"]);
  assert.ok(first("medicines").includes("family"));
  assert.ok(first("qr").includes("trusted"));
  assert.ok(first("bluetooth").includes("radio"));
  assert.ok(first("version").includes("build"));
  assert.ok(first("backup").includes("backup"));
  assert.ok(first("undownload").includes("downloads"));
  assert.deepEqual(first("connectivity"), ["hotspot", "radio", "trusted", "messages", "disappearing"], "a category name lists its settings");
  // R16 integration: Settings reach Online/Nearby, Disappearing, the library-passages switch and the AI speed test.
  assert.ok(first("nearby").includes("messages"));
  assert.ok(first("disappearing").includes("disappearing"));
  assert.ok(first("chat keys").includes("keys"));
  assert.ok(first("also in your library").includes("passages"));
  assert.ok(first("speed test").includes("bench"));
  assert.equal(first("privacy & security").length, 5);
  assert.deepEqual(first("zzzz"), []);
  assert.equal(nav.searchSettings("").length, 7);
  for (const item of nav.SETTINGS_ITEMS) assert.ok(first(item.label).includes(item.id), `"${item.label}" finds itself`);
});

test("Library is in Field with read, find, download, rename, delete, re-index", () => {
  assert.match(field, /import LibraryScreen from "\.\/LibraryScreen\.js"/);
  for (const handler of ["openReader(entry.id)", "openReader(last.entry.id)", "openReader(entry.id, pages[0], found.query)", "findInside", "saveName(entry)", "reindex(entry)", "remove(entry)", "askToDownload", 'onOpenScreen?.("imports")', 'onOpenScreen?.("downloads")']) {
    assert.ok(library.includes(handler), handler);
  }
  for (const fn of ["async function findInside", "async function saveName", "async function reindex", "function remove", "function askToDownload"]) assert.ok(library.includes(fn), fn);
  for (const screen of ["imports", "downloads"]) assert.ok(nav.STACK_SCREENS.includes(screen));
  assert.match(library, /documents\.rename\(entry\.docId, draft\)/);
  assert.match(library, /renameImported\(entry\.id\.slice/);
  assert.match(library, /saveEditedImported\(/);
  assert.match(library, /documents\.indexStatus\(id\)/, "uses the indexing workstream's document status when present");
  assert.match(library, /importedBooks\.importedIndexStatus\(\)/, "and its imported-books status");
  assert.match(library, /documents\.reindex\(entry\.docId\)/);
  assert.match(library, /reindexImported\(entry\)/);
  assert.match(library, /removeOneBook\(entry\.id\)/);
  assert.match(library, /documents\.clearForeign\(\)/, "documents sealed on another phone can still be cleared");
  assert.match(library, /<StatusLine state=\{status\.word\.state\}/);
  assert.match(library, /<StatusLine state=\{status\.meaning\.state\}/);
  assert.match(library, /Continue at page/);
  // the reader keeps chapters, find, and place; its "Library" goes to Field > Library
  const reader = src("src/phone/ReaderScreen.js");
  assert.doesNotMatch(reader, /function LibraryList/, "one Library list, not two");
  for (const s of ["Contents", "Find", "Go to page", "saveReaderPrefs", "startFind"]) assert.ok(reader.includes(s), s);
  assert.doesNotMatch(src("src/phone/LearnedPane.js"), /<DocumentsSection/, "documents are managed in the Library only");
  // the Library itself never fetches; a document download goes through Ask's approve flow
  assert.doesNotMatch(library, /\bfetch\(|XMLHttpRequest|WebSocket/);
});

test("every Field tile opens a working tool or screen", () => {
  const block = field.slice(field.indexOf("export const FIELD_GROUPS"), field.indexOf("const SCREEN_TILES"));
  const tiles = [...block.matchAll(/\{ id: "([a-z-]+)", label: "[^"]+", sub:[^}]*?(screen: "([a-z]+)")?\s*\}/g)].map((m) => ({ id: m[1], screen: m[3] }));
  assert.ok(tiles.length >= 18, `found ${tiles.length} tiles`);
  for (const t of tiles) {
    if (t.screen) { assert.ok(nav.STACK_SCREENS.includes(t.screen), t.id); continue; }
    const handled = field.includes(`open === "${t.id}"`) || (t.id === "wind" && field.includes('id === "wind"')) || (t.id === "sos" && field.includes('id === "sos"'));
    assert.ok(handled, `Field tile ${t.id} has a handler`);
  }
  assert.ok(tiles.some((t) => t.id === "family" && t.screen === "family"));
  assert.ok(tiles.some((t) => t.id === "satsos" && t.screen === "satsos"));
  const ids = tiles.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "each tool is in one category");
  assert.equal(ids.includes("flashlight") || ids.includes("torch"), false);
  for (const id of ["compass", "map", "sun", "weather", "elevation", "declination", "huntmap", "wind", "marks", "sightings", "ballistics", "legal", "deer", "blood", "dressing", "first-aid", "identify", "pictures", "sos", "satsos", "connect", "morse", "radio", "scan", "hotspot", "calculator", "timers", "learned", "before", "kit", "family", "packs", "downloads"]) {
    assert.ok(ids.includes(id), id);
  }
});

test("emergency tools are reachable without Settings: SOS, Field, Kit", () => {
  const sos = src("src/phone/EmergencyScreen.js");
  assert.match(sos, /label="Family card"/);
  assert.match(sos, /Satellite SOS guide/);
  assert.match(sos, /onSatSos/);
  assert.match(app, /onFamily=\{\(\) => \{ go\(\{ type: "closeSos" \}\); openScreen\("family"\); \}\}/);
  assert.match(src("src/phone/KitScreen.js"), /label="Family card"/);
  assert.match(src("src/phone/PeerChat.js") + app, /Scan and radio/, "pairing and scanning stay in People");
});

test("word and meaning index status, separately, per Library entry", () => {
  const docs = { catalog: { docs: [{ id: "d1", sections: 12, indexedModel: "bge" }, { id: "d2", sections: 4, indexedModel: null }] }, indexing: { d2: { phase: "meaning", done: 16, total: 40 } } };
  const list = libraryList({ docs: docs.catalog.docs.map((d) => ({ ...d, title: d.id })), imported: { books: [{ id: "b1", title: "Mine" }] } });
  const by = (id) => list.find((e) => e.id === id);
  const ctx = { docs, imported: { progress: { done: 3, total: 10, running: true }, ready: false } };
  assert.equal(libraryIndexStatus(by("doc:d1"), ctx).word.state, "ready");
  assert.equal(libraryIndexStatus(by("doc:d1"), ctx).meaning.state, "ready");
  assert.equal(libraryIndexStatus(by("doc:d2"), ctx).meaning.label, "Meaning index: building 16 of 40");
  assert.equal(libraryIndexStatus(by("imported:b1"), ctx).word.label, "Word index: building 3 of 10 passages");
  assert.equal(libraryIndexStatus(by("book:gita"), ctx).meaning.state, "built-in");
  assert.equal(libraryIndexStatus(by("book:us-constitution"), ctx).meaning.state, "none");
  assert.equal(libraryIndexStatus(by("atp:atp-3-50.21"), ctx).word.state, "built-in");
  // with the indexing workstream's status objects, those win
  const api = {
    ...ctx,
    docStatus: (id) => (id === "d1" ? { word: { state: "ready", done: 12, total: 12 }, meaning: { state: "pending", done: 5, total: 12 } } : null),
    importedStatus: { word: { state: "unreadable" }, meaning: { state: "unavailable", reason: "Imported books use the word index only." } }
  };
  assert.equal(libraryIndexStatus(by("doc:d1"), api).meaning.label, "Meaning index: paused at 5 of 12; it resumes");
  assert.equal(libraryIndexStatus(by("doc:d1"), api).word.label, "Word index: ready (12 sections)");
  assert.equal(libraryIndexStatus(by("doc:d2"), api).meaning.label, "Meaning index: building 16 of 40", "falls back when the API has no entry");
  assert.match(libraryIndexStatus(by("imported:b1"), api).word.label, /could not be read/);
  assert.equal(libraryIndexStatus(by("imported:b1"), api).meaning.state, "none");
  const sum = indexSummary(list, ctx);
  assert.equal(sum.total, list.length);
  assert.equal(sum.meaningBuilding, 1);
  // built-ins are never renamed or deleted
  for (const e of list) {
    const can = libraryCapabilities(e);
    const own = e.kind === "document" || e.kind === "imported";
    assert.equal(can.remove, own, e.id);
    assert.equal(can.rename, own, e.id);
  }
  // the shipped meaning index covers exactly these built-in books
  const sources = JSON.parse(src("symbolic_memory/spiritual_index.json")).sources.map((x) => x.title);
  const key = (t) => String(t).toLowerCase().replace(/^the /, "").split(/[^a-z]+/)[0];
  const shipped = new Set(sources.map(key));
  for (const book of BUNDLED_BOOKS) {
    assert.equal(MEANING_BUILT_IN.has(book.id), shipped.has(key(book.title)), `${book.id} meaning index matches the shipped index`);
  }
  assert.equal(MEANING_BUILT_IN.size, sources.length);
});

test("renaming an imported book renames its passages' citation, nothing else", () => {
  const parsed = parseTxt("field.txt", new TextEncoder().encode("# Water\n\n" + "Boil water for one minute before drinking it in the field. ".repeat(4)));
  const { store } = addBook(emptyImported(), parsed);
  const id = store.books[0].id;
  const r = renameBook(store, id, "  My water book ");
  assert.equal(r.ok, true);
  assert.equal(r.store.books[0].title, "My water book");
  assert.ok(r.store.notes.every((n) => n.source === "Imported book: My water book"));
  assert.ok(r.store.notes.every((n) => n.title.startsWith("My water book")));
  assert.deepEqual(r.store.notes.map((n) => n.context), store.notes.map((n) => n.context), "text unchanged");
  assert.equal(renameBook(store, id, "   ").ok, false);
  assert.equal(renameBook(store, "nope", "x").ok, false);
});

test("Storage use and Version and build read real values", () => {
  const rows = storageRows({
    downloaded: { downloaded: [{ kind: "document", bytes: 1000 }, { kind: "document", bytes: 500 }, { kind: "imported", bytes: 200 }, { kind: "zim", bytes: 7 }] },
    mapPacks: { usedBytes: 4096, packs: [{}, {}] },
    areas: [{ receivedBytes: 10 }, { receivedBytes: 5 }],
    learnedBytes: 33
  });
  const get = (id) => rows.find((r) => r.id === id);
  assert.equal(get("documents").bytes, 1500);
  assert.equal(get("imported").bytes, 200);
  assert.equal(get("zim").bytes, 7);
  assert.equal(get("packs").bytes, 4096);
  assert.equal(get("areas").bytes, 15);
  assert.equal(get("learned").bytes, 33);
  for (const r of rows) assert.ok(r.open === "mappacks" || nav.STACK_SCREENS.includes(r.open), `${r.id} has a Manage target`);
  const lines = buildInfoLines({ config: JSON.parse(src("app.json")), app: { nativeApplicationVersion: "1.0.0", nativeBuildVersion: "7" }, platform: { OS: "android", Version: 35 }, hermes: true });
  assert.equal(lines.find((l) => l.label === "Build number").value, "7");
  assert.equal(lines.find((l) => l.label === "Runtime").value, "android 35 · Hermes");
  assert.equal(lines.find((l) => l.label === "Package").value, "com.dana6969.axi0net");
});

test("location, radio, and models stay off by default; consent switches stay", () => {
  assert.equal(initialPosition().consent, false);
  assert.equal(emptyModelSettings().selectedId, null);
  assert.equal(initialMeshSession().scanned, false);
  assert.match(app, /stackOpen\("actions"\)[\s\S]{0,900}<Switch/, "What I may do keeps one switch per action");
  assert.match(app, /function HelpersPane/);
});

test("Android safe areas: status bar and navigation bar never overlap the app", () => {
  assert.match(JSON.parse(src("package.json")).dependencies["react-native-safe-area-context"], /\d/);
  for (const f of ["App.js", "App.tsx"]) assert.match(src(f), /<SafeAreaProvider>\s*<YehsaApp \/>\s*<\/SafeAreaProvider>/, f);
  assert.match(app, /const insets = useSafeAreaInsets\(\);/);
  assert.match(app, /const bottomInset = useBottomInset\(insets\.bottom\)/);
  assert.match(app, /useBottomInset\(insets\.bottom\)/);
  assert.match(app, /paddingTop: insets\.top, paddingBottom: bottomInset/);
  assert.match(src("src/phone/ReaderScreen.js"), /paddingTop: 8 \}/, "reader overlay no longer pads for the status bar twice");
});
