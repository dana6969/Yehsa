// Opens real books through the real Library and reader. A thrown render is a failure.
import "./test_render_setup.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setBookAssetReader } from "./src/phone/book_assets.js";
import { documents } from "./src/phone/documents.js";
import { BUNDLED_BOOKS, bookFromText } from "./symbolic/library/library.js";
import { findByLabel, flush, textOf } from "./test_render_setup.mjs";
import { migratePlace, READER_MIGRATION } from "./symbolic/library/reader_migrate.js";
import { emptyReaderPrefs, pageFromPlace, READER_KEY, readReaderPrefs, withPlace } from "./symbolic/library/reader_prefs.js";
import { closeReader } from "./src/phone/reader_store.js";
import { stopOnline } from "./src/phone/online_link.js";
import { LIBRARY_VIEW_KEY } from "./symbolic/library/library_board.js";

setBookAssetReader(async (file) => fs.readFileSync(`assets/books/${file}.ybk`, "utf8"));

const errors = [];
function trap(error) {
  errors.push(error);
}

async function renderApp() {
  errors.length = 0;
  const previous = process.on.bind(process);
  process.on("uncaughtException", trap);
  const { default: YehsaApp } = await import("./src/phone/YehsaApp.js");
  let tree;
  await act(async () => {
    tree = create(React.createElement(YehsaApp));
  });
  await flush();
  process.removeListener("uncaughtException", trap);
  void previous;
  return tree;
}

async function openLibrary(tree) {
  const tab = findByLabel(tree.root, "Library").find((node) => node.props.onPress);
  assert.ok(tab, "Library tab");
  await act(async () => { tab.props.onPress(); });
  await flush();
}

function pressable(root, label) {
  const nodes = root.findAll((node) => node.props?.accessibilityLabel === label && node.props.onPress);
  return nodes[nodes.length - 1] || null;
}

async function press(node) {
  assert.ok(node?.props?.onPress, "a control to press");
  await act(async () => { node.props.onPress(); });
  await flush();
}

async function untilText(tree, pattern, label) {
  for (let i = 0; i < 25; i += 1) {
    if (pattern.test(textOf(tree.toJSON()))) return;
    await flush();
  }
  assert.match(textOf(tree.toJSON()), pattern, label);
}

async function openBook(tree, titlePart) {
  await untilText(tree, new RegExp(titlePart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), titlePart);
  const row = tree.root.findAll((node) => typeof node.props?.accessibilityLabel === "string" && node.props.accessibilityLabel.includes(titlePart) && node.props.onPress);
  assert.ok(row.length, `row ${titlePart}`);
  await press(row[row.length - 1]);
  const read = tree.root.findAll((node) => (node.props?.accessibilityLabel === "Read" || node.props?.accessibilityLabel === "Continue") && node.props.onPress);
  assert.ok(read.length, `Read for ${titlePart}`);
  await press(read[read.length - 1]);
  await untilText(tree, /Previous/, titlePart);
  const thrown = errors.filter((error) => /not a function|TypeError/.test(String(error?.message || error)));
  assert.equal(thrown.length, 0, thrown.map((error) => error.stack || error.message).join("\n"));
  const body = textOf(tree.toJSON());
  assert.doesNotMatch(body, /did not open/, titlePart);
  return body;
}

async function pageAndFind(tree, title, word) {
  const before = tree.root.findAll((node) => typeof node.props?.accessibilityLabel === "string" && node.props.accessibilityLabel.startsWith("Page "));
  const pageLabel = before[before.length - 1]?.props?.accessibilityLabel || "";
  const next = pressable(tree.root, "Next");
  if (next && !next.props.disabled) {
    await press(next);
    const after = tree.root.findAll((node) => typeof node.props?.accessibilityLabel === "string" && node.props.accessibilityLabel.startsWith("Page "));
    const nextLabel = after[after.length - 1]?.props?.accessibilityLabel || "";
    assert.notEqual(nextLabel, pageLabel, `${title} turns a page`);
  }
  await press(pressable(tree.root, "Find"));
  const input = tree.root.findAll((node) => node.props?.accessibilityLabel === "Find in this book" && node.props.onChangeText);
  assert.ok(input.length, `${title} find field`);
  await act(async () => { input[input.length - 1].props.onChangeText(word); });
  await flush();
  const search = tree.root.findAll((node) => node.props?.accessibilityLabel === "Search" && node.props.onPress && !node.props.disabled);
  assert.ok(search.length, `${title} search`);
  await press(search[search.length - 1]);
  assert.match(textOf(tree.toJSON()), /Found on \d+ page/, title);
}

test("the app opens a book from each group without throwing", async () => {
  await AsyncStorage.setItem("yehsa.imported.books.v1", JSON.stringify({
    version: 1,
    books: [{ id: "camp-notes", title: "Camp notes", author: "You", format: "txt" }],
    notes: [
      { bookId: "camp-notes", title: "Water", context: "Boil cloudy water before drinking it on the trail." },
      { bookId: "camp-notes", title: "Fire", context: "A spark on dry tinder starts the evening fire." }
    ]
  }));
  await documents.installText({
    title: "Canning guide",
    pages: ["Cover page of the canning guide.", "Hold a rolling boil for the jars.", "Store the jars cool and dark."]
  });
  process.on("uncaughtException", trap);
  process.on("unhandledRejection", trap);
  let tree;
  try {
    tree = await renderApp();
    await openLibrary(tree);
    await untilText(tree, /Recent/, "sort");
    const screen = textOf(tree.toJSON());
    assert.match(screen, /Title/);
    assert.match(screen, /Size/);
    assert.match(screen, /BUILT-IN BOOKS/);
    assert.match(screen, /ARMY MANUALS/);
    await press(pressable(tree.root, "Manuals"));
    const manuals = textOf(tree.toJSON()).split("Find inside books").pop().split("ADD TO THE LIBRARY")[0];
    assert.match(manuals, /ATP 3-50\.21/, "manuals filter");
    assert.doesNotMatch(manuals, /Barddas/);
    await press(pressable(tree.root, "All"));
    await press(pressable(tree.root, "Size"));
    const size = pressable(tree.root, "Size");
    assert.equal(size.props.accessibilityState?.selected, true);
    const view = JSON.parse(await AsyncStorage.getItem(LIBRARY_VIEW_KEY) || "{}");
    assert.equal(view.sortBy, "size");
    await press(pressable(tree.root, "Recent"));
    const samples = [
      ["Tao", "trodden"],
      ["ATP 3-50.21", "isolated"],
      ["Constitution", "People"],
      ["Camp notes", "tinder"],
      ["Canning guide", "jars"]
    ];
    for (const [title, word] of samples) {
      await act(async () => { closeReader(); });
      await flush();
      await openLibrary(tree);
      await openBook(tree, title);
      await pageAndFind(tree, title, word);
    }
    let saved = null;
    for (let i = 0; i < 10 && !saved?.places?.["book:tao"]?.migrated; i += 1) {
      await flush();
      saved = readReaderPrefs(await AsyncStorage.getItem(READER_KEY));
    }
    const meta = BUNDLED_BOOKS.find((book) => book.id === "book:tao");
    const tao = bookFromText({ id: meta.id, title: meta.title, raw: fs.readFileSync(`assets/books/${meta.file}.ybk`, "utf8"), headings: meta.headings });
    let place = saved.places[tao.id];
    const kept = pageFromPlace(tao, place);
    for (let i = 0; i < 4; i += 1) {
      place = migratePlace(tao.id, place, tao);
      assert.equal(pageFromPlace(tao, place), kept, `reload ${i}`);
      assert.equal(place.migrated, READER_MIGRATION);
    }
    assert.equal(errors.length, 0, errors.map((error) => error.stack || error.message).join("\n"));
  } finally {
    process.removeListener("uncaughtException", trap);
    process.removeListener("unhandledRejection", trap);
    try { tree?.unmount(); } catch { /* the screen is already gone */ }
    stopOnline();
  }
});

test("a saved page does not drift across reloads", () => {
  const meta = BUNDLED_BOOKS.find((book) => book.id === "book:tao");
  const raw = fs.readFileSync(`assets/books/${meta.file}.ybk`, "utf8");
  const book = bookFromText({ id: meta.id, title: meta.title, raw, headings: meta.headings });
  let prefs = emptyReaderPrefs();
  prefs.places[book.id] = { page: 7, at: 10 };
  let place = migratePlace(book.id, prefs.places[book.id], book);
  assert.equal(place.migrated, READER_MIGRATION);
  const first = pageFromPlace(book, place);
  for (let i = 0; i < 4; i += 1) {
    prefs = withPlace({ ...prefs, places: { [book.id]: place } }, book.id, first, 20 + i, book);
    prefs = readReaderPrefs(JSON.stringify(prefs));
    place = migratePlace(book.id, prefs.places[book.id], book);
    assert.equal(pageFromPlace(book, place), first, `cycle ${i}`);
    assert.equal(place.migrated, READER_MIGRATION);
  }
});
