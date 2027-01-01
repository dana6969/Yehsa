// Field > Library: one Library for everything readable on this phone. The 9 built-in books, the 2
// Army manuals, books you imported, and documents you downloaded, in one list. Read (with your place
// kept), find in titles or inside every book, download a document (through Ask, as before), import,
// rename, delete, and re-index, right here. The word index and the meaning index show separately.
// Built-in books and manuals can't be renamed or deleted. Nothing here touches the network; a
// document download goes through Ask's existing search-and-approve flow.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Platform, Pressable, SectionList, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import VoiceSearchButton from "./VoiceSearchButton.js";
import { Action, Quiet, ScreenHeader, colors, tokens, useDisplay, themedStyles } from "./ui.js";
import { libraryEntries, libraryEntriesNow, loadBook, forgetBook } from "./library_source.js";
import { openReader, useReaderState } from "./reader_store.js";
import { documents, useDocuments } from "./documents.js";
import * as importedBooks from "./imported_books.js";
import { removeOneBook } from "./downloaded_books.js";
import { currentImported, currentImportIndex, onImportedChange } from "../../symbolic/imported_registry.js";
import { renameBook } from "../../symbolic/library/library_edit.js";
import { findPages, loadReaderPrefs, saveReaderPrefs } from "../../symbolic/library/reader_prefs.js";
import { migrateStoredReaderPrefs } from "../../symbolic/library/reader_migrate.js";
import { libraryCapabilities, libraryIndexStatus } from "../../symbolic/library/index_status.js";
import { formatIndexGate } from "../../symbolic/docs/index_gate.js";
import { setIndexPaused, setIndexPolicy, useIndexGate } from "./index_gate.js";
import { LIBRARY_VIEW_KEY, SHOW_CHOICES, SORT_CHOICES, librarySections, readLibraryView } from "../../symbolic/library/library_board.js";

const INDEX_POLICY_CHOICES = [
  { id: "idle", label: "Whenever idle", hint: "Meaning indexes build whenever you're not using the phone, paced. (Default)" },
  { id: "charging", label: "While charging", hint: "Meaning indexes build on the charger, or for a book you open, add, or tap Build on." },
  { id: "manual", label: "Only when I ask", hint: "A meaning index builds only for a book you open, add, or tap Build on." }
];

const webPointer = Platform.OS === "web" ? { cursor: "pointer" } : null;

function confirm(title, message, yes, onYes) {
  if (Platform.OS === "web") {
    // eslint-disable-next-line no-alert
    if (typeof window !== "undefined" && window.confirm?.(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: yes, style: "destructive", onPress: onYes }
  ], { cancelable: true });
}

function useImportedIndex() {
  const [progress, setProgress] = useState({ done: 0, total: 0, running: false });
  const [, setTick] = useState(0);
  useEffect(() => {
    const off = importedBooks.onIndexProgress(setProgress);
    const offStore = onImportedChange(() => setTick((n) => n + 1));
    return () => { off(); offStore(); };
  }, []);
  return { progress, ready: progress.running ? false : currentImportIndex() != null || progress.total === 0 };
}

/**
 * Index status context for libraryIndexStatus: the indexing service's own status APIs
 * (documents.indexStatus(id), importedIndexStatus()), word and meaning reported separately.
 * The catalog/progress fallback in libraryIndexStatus only applies if a status call throws.
 */
export function indexContext(docs, imported) {
  let importedStatus = null;
  try { importedStatus = importedBooks.importedIndexStatus(); } catch { importedStatus = null; }
  return {
    docs,
    imported: { ...imported, ...(currentImported() || {}) },
    docStatus: (id) => { try { return documents.indexStatus(id); } catch { return null; } },
    importedStatus
  };
}

async function renameImported(bookId, title) {
  await importedBooks.bootImportedBooks();
  const r = renameBook(currentImported(), bookId, title);
  if (r.ok && r.store !== currentImported()) await importedBooks.saveEditedImported(r.store);
  return { ok: r.ok, reason: r.reason };
}

async function reindexImported(entry) {
  await importedBooks.bootImportedBooks();
  const store = currentImported();
  await importedBooks.saveEditedImported(store);
  const bookId = String(entry?.id || "").startsWith("imported:") ? entry.id.slice("imported:".length) : null;
  const passages = bookId
    ? (store?.notes || []).filter((note) => note.bookId === bookId).length
    : (store?.notes?.length || 0);
  return { ok: true, passages };
}

export default function LibraryScreen({ onBack, backLabel = "Field", onOpenScreen, onAsk }) {
  const display = useDisplay();
  const docs = useDocuments();
  const imported = useImportedIndex();
  const gate = useIndexGate();
  const reader = useReaderState();
  const [entries, setEntries] = useState(() => {
    try { return libraryEntriesNow(); } catch { return []; }
  });
  const [prefs, setPrefs] = useState({ places: {} });
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null); // { query, running, done, total, hits: [{ entry, pages }] }
  const [want, setWant] = useState("");
  const [renaming, setRenaming] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const searchRun = useRef(0);

  const docKey = (docs.catalog?.docs || []).map((d) => `${d.id}:${d.title}`).join("|");
  const refresh = useCallback(() => {
    libraryEntries().then(setEntries).catch(() => setEntries([]));
  }, []);
  useEffect(() => { refresh(); }, [refresh, docKey]);
  useEffect(() => onImportedChange(refresh), [refresh]);
  // Reading positions: read again whenever the reader closes, so "Continue at page" is current.
  useEffect(() => {
    if (reader) return undefined;
    let live = true;
    loadReaderPrefs(AsyncStorage).then(async (p) => {
      const loaded = p || { places: {} };
      const next = await migrateStoredReaderPrefs(loaded, loadBook);
      if (next !== loaded) await saveReaderPrefs(AsyncStorage, next);
      if (live) setPrefs(next);
    }).catch(() => {});
    return () => { live = false; };
  }, [reader]);

  const ctx = indexContext(docs, imported);
  const docList = docs.catalog?.docs || [];
  const docMeta = (entry) => (entry.kind === "document" ? docList.find((d) => d.id === entry.docId) || null : null);
  const words = query.trim().toLowerCase();
  // R16.1 Library layout: sections with counts that fold, compact rows, sort and filter.
  const [sortBy, setSortBy] = useState("recent");
  const [show, setShow] = useState("all");
  const [folded, setFolded] = useState({});
  const [viewReady, setViewReady] = useState(false);
  const [openRow, setOpenRow] = useState(null);
  const [showIndexOptions, setShowIndexOptions] = useState(false);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(LIBRARY_VIEW_KEY).then((raw) => {
      if (!live) return;
      const saved = readLibraryView(raw);
      setShow(saved.show);
      setSortBy(saved.sortBy);
      setFolded(saved.folded);
      setViewReady(true);
    }).catch(() => { if (live) setViewReady(true); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!viewReady) return;
    AsyncStorage.setItem(LIBRARY_VIEW_KEY, JSON.stringify({ show, sortBy, folded })).catch(() => {});
  }, [show, sortBy, folded, viewReady]);
  const sections = useMemo(() => {
    const byId = new Map(docList.map((d) => [d.id, d]));
    const places = {};
    const sizes = {};
    for (const entry of entries || []) {
      places[entry.id] = { at: prefs.places?.[entry.id]?.at || 0 };
      const meta = entry.kind === "document" ? byId.get(entry.docId) : null;
      const importedBook = entry.kind === "imported" ? (currentImported()?.books || []).find((book) => `imported:${book.id}` === entry.id) : null;
      sizes[entry.id] = {
        bytes: meta?.bytes || importedBook?.bytes || entry.bytes || entry.chars || ((entry.pageCount || 0) * 2000) || 0,
        recent: meta?.fetchedAt ? Date.parse(meta.fetchedAt) || 0 : 0
      };
    }
    return librarySections(entries, { show, sortBy, folded }, { words, places, sizes });
  }, [entries, sortBy, show, folded, prefs, docList, words]);
  const last = useMemo(() => {
    const ids = Object.keys(prefs.places || {}).filter((id) => (entries || []).some((e) => e.id === id));
    ids.sort((a, b) => (prefs.places[b].at || 0) - (prefs.places[a].at || 0));
    const id = ids[0];
    return id ? { entry: entries.find((e) => e.id === id), page: prefs.places[id].page } : null;
  }, [prefs, entries]);

  async function findInside() {
    const q = query.trim();
    if (q.length < 2 || !entries) return;
    const run = ++searchRun.current;
    const hits = [];
    setFound({ query: q, running: true, done: 0, total: entries.length, hits });
    for (let i = 0; i < entries.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const book = await loadBook(entries[i].id).catch(() => null);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 0)); // one book per turn, so typing stays live
      if (run !== searchRun.current) return;
      const pages = book ? findPages(book.pages, q, 1).sort((a, b) => a - b) : [];
      if (pages.length) hits.push({ entry: entries[i], pages });
      setFound({ query: q, running: i + 1 < entries.length, done: i + 1, total: entries.length, hits: [...hits] });
    }
  }

  async function saveName(entry) {
    setBusy(entry.id);
    const r = entry.kind === "document"
      ? await documents.rename(entry.docId, draft).catch(() => ({ ok: false, reason: "It could not be renamed." }))
      : await renameImported(entry.id.slice("imported:".length), draft).catch(() => ({ ok: false, reason: "It could not be renamed." }));
    forgetBook(entry.id);
    setMsg(r.ok ? (r.reason || "Renamed.") : r.reason);
    setRenaming(null);
    setBusy(null);
    refresh();
  }

  async function reindex(entry) {
    setBusy(entry.id);
    const r = entry.kind === "document"
      ? await documents.reindex(entry.docId).catch(() => ({ ok: false, reason: "Re-indexing failed. The document is unchanged." }))
      : await reindexImported(entry).catch(() => ({ ok: false, reason: "Re-indexing failed. Your books are unchanged." }));
    setMsg(r.ok
      ? (entry.kind === "document" ? `Word index rebuilt: ${r.sections} sections. The meaning index follows in the background.` : `Word index rebuilt for ${entry.title} (${r.passages} passages).`)
      : r.reason);
    setBusy(null);
  }

  function buildMeaning(entry) {
    const r = entry.kind === "document"
      ? documents.buildMeaning(entry.docId)
      : importedBooks.buildImportedMeaningNow();
    setMsg(r?.ok !== false
      ? "Building the meaning index in the background, paced so the phone stays quick. It steps aside while you use the phone; answers use words meanwhile."
      : "That meaning index can't be built on this phone right now. Answers use words.");
  }

  function remove(entry) {
    confirm(
      `Delete ${entry.title}?`,
      "This deletes it from this phone and from Ask's search. You can download or import it again later.",
      "Delete",
      async () => {
        setBusy(entry.id);
        const got = await removeOneBook(entry.id).catch(() => ({ ok: false }));
        setMsg(got.ok ? `${entry.title} was deleted from this phone.` : (got.reason || `${entry.title} could not be deleted.`));
        setBusy(null);
        refresh();
      }
    );
  }

  function askToDownload() {
    const text = want.trim();
    if (!text || !onAsk) return;
    setWant("");
    onAsk(/^(find|download|get)\b/i.test(text) ? text : `find ${text}`);
  }

  const header = (
    <View style={styles.headerWrap}>
      <ScreenHeader title="Library" lead="Every book, manual, and document on this phone. Opens offline, with your place kept." onBack={onBack} backLabel={backLabel} />
      {/* One indexing bar for the whole Library: what it's doing, Pause, and when it may run. */}
      <View style={[styles.indexBar, { borderColor: display.line }]}>
        <View style={styles.indexBarTop}>
          <Ionicons name={gate.paused ? "pause-circle-outline" : gate.running && !gate.reason ? "sync-outline" : "time-outline"} size={18} color={colors.brassText} />
          <Text style={[styles.statusText, styles.flex]} accessibilityLiveRegion="polite">{formatIndexGate(gate)}</Text>
        </View>
        <View style={styles.row}>
          <Action
            label={gate.paused ? "Resume indexing" : "Pause indexing"}
            tone="quiet"
            onPress={() => setIndexPaused(!gate.paused)}
            accessibilityHint={gate.paused ? "Lets meaning indexes build again, paced." : "Stops meaning indexing until you resume. Word search keeps working."}
          />
          <Action label={showIndexOptions ? "Hide options" : "When to index"} tone="quiet" onPress={() => setShowIndexOptions((v) => !v)} />
        </View>
        {showIndexOptions ? (
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="When meaning indexes build">
            {INDEX_POLICY_CHOICES.map((choice) => (
              <Action
                key={choice.id}
                label={gate.policy === choice.id ? `✓ ${choice.label}` : choice.label}
                tone={gate.policy === choice.id ? "brass" : "quiet"}
                onPress={() => setIndexPolicy(choice.id)}
                accessibilityHint={choice.hint}
              />
            ))}
          </View>
        ) : null}
      </View>

      {last?.entry ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Continue ${last.entry.title} at page ${last.page}`} onPress={() => openReader(last.entry.id)} style={({ pressed }) => [styles.continue, webPointer, pressed && styles.pressed]}>
          <Ionicons name="bookmark-outline" size={22} color={colors.brassInk} />
          <View style={styles.flex}>
            <Text style={styles.continueKicker}>CONTINUE READING</Text>
            <Text style={styles.continueTitle}>{last.entry.title}</Text>
            <Text style={styles.continueMeta}>{`Page ${last.page}`}</Text>
          </View>
        </Pressable>
      ) : null}

      <View style={[styles.search, { borderColor: display.line }]}>
        <Ionicons name="search" size={18} color={display.muted} />
        <TextInput
          accessibilityLabel="Find in the Library"
          value={query}
          onChangeText={(t) => { setQuery(t); setFound(null); searchRun.current += 1; }}
          onSubmitEditing={findInside}
          autoCorrect={false} placeholder="Search books"
          placeholderTextColor={display.muted}
          returnKeyType="search"
          style={[styles.searchInput, { fontSize: display.size(16) }]}
        />
        <VoiceSearchButton label="Find in the Library by voice" onText={(t) => { setQuery(t); setFound(null); }} onDone={(t) => { setQuery(t); setFound(null); }} />
      </View>
      <View style={styles.row}>
        <Action label="Find inside books" tone="quiet" disabled={query.trim().length < 2 || !entries || found?.running} onPress={findInside} accessibilityHint="Searches the text of every book on this phone and lists the pages." />
        {query ? <Action label="Clear" tone="quiet" onPress={() => { setQuery(""); setFound(null); searchRun.current += 1; }} /> : null}
      </View>
      {found ? (
        <View style={styles.card}>
          <Text style={styles.sub}>{found.running ? `Searching ${found.done} of ${found.total}…` : `"${found.query}" is in ${found.hits.length} ${found.hits.length === 1 ? "book" : "books"}`}</Text>
          {found.hits.map(({ entry, pages }) => (
            <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={`Open ${entry.title} at the first match, page ${pages[0]}`} onPress={() => openReader(entry.id, pages[0], found.query)} style={({ pressed }) => [styles.hit, webPointer, pressed && styles.pressed]}>
              <Text style={styles.title}>{entry.title}</Text>
              <Text style={styles.meta}>{`${pages.length} ${pages.length === 1 ? "page" : "pages"} · first on page ${pages[0]}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {msg ? <Quiet live>{msg}</Quiet> : null}
      {docs.foreign ? (
        <View style={styles.card}>
          <Text style={styles.title}>Documents from another phone</Text>
          <Quiet>These documents were sealed on another phone and can't be opened here.</Quiet>
          <Action label="Start fresh" tone="clay" onPress={() => confirm("Start fresh?", "This clears the documents sealed on the other phone. Your books and notes stay.", "Start fresh", () => documents.clearForeign())} />
        </View>
      ) : null}

      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Show">
        {SHOW_CHOICES.map((c) => <Chip key={c.id} label={c.label} on={show === c.id} onPress={() => setShow(c.id)} />)}
      </View>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Sort by">
        <Text style={styles.chipLead}>Sort</Text>
        {SORT_CHOICES.map((c) => <Chip key={c.id} label={c.label} on={sortBy === c.id} onPress={() => setSortBy(c.id)} />)}
      </View>
      {entries == null ? <Quiet>Opening the library…</Quiet> : null}
    </View>
  );

  const footer = (
    <View style={styles.footerWrap}>
      <Text accessibilityRole="header" style={styles.groupLabel}>ADD TO THE LIBRARY</Text>
      <View style={styles.card}>
        <Text style={styles.title}>Download a document</Text>
        <Quiet>Type a title or subject. Ask searches, shows what it found, and downloads only the one you approve.</Quiet>
        <TextInput accessibilityLabel="Document to find and download" value={want} onChangeText={setWant} onSubmitEditing={askToDownload} autoCorrect={false} placeholder="Book or document title" placeholderTextColor={display.muted} returnKeyType="search" style={styles.input} />
        <Action label="Find it in Ask" disabled={!want.trim() || !onAsk} onPress={askToDownload} />
      </View>
      <View style={styles.row}>
        <Action label="Import a book or ZIM" tone="quiet" onPress={() => onOpenScreen?.("imports")} accessibilityHint="EPUB, TXT, or a Kiwix ZIM file from this phone." />
        <Action label="Sizes and remove all" tone="quiet" onPress={() => onOpenScreen?.("downloads")} accessibilityHint="Each downloaded book's size on this phone, and Remove all." />
      </View>
      <Quiet>Spiritual texts answer in Ask only when you ask a spiritual question. Imported books rank below Yehsa's checked notes.</Quiet>
    </View>
  );

  const renderItem = ({ item: entry }) => {
    const can = libraryCapabilities(entry);
    const status = libraryIndexStatus(entry, ctx);
    const place = prefs.places?.[entry.id];
    const working = busy === entry.id;
    const open = openRow === entry.id || renaming === entry.id;
    const chip = statusChip(status);
    return (
      <View style={[styles.book, { borderColor: open ? colors.brass : display.line }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${entry.title}. ${chip.label}.${place ? ` Continue at page ${place.page}.` : ""}`}
          accessibilityHint={open ? "Hides the actions." : "Show reading and file options for this book."}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpenRow(open ? null : entry.id)}
          style={({ pressed }) => [styles.bookRow, webPointer, pressed && styles.pressed]}
        >
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: "100%" }}>
            {renaming === entry.id ? null : <Text style={[styles.title, { fontSize: display.size(16) }]}>{entry.title}</Text>}
            <Text style={styles.meta}>{entryMeta(entry, docMeta(entry), place, can)}</Text>
          </View>
          <View style={[styles.chip, { borderColor: chip.tint }]}>
            <Ionicons name={chip.icon} size={12} color={chip.tint} />
            <Text style={[styles.chipText, { color: chip.tint }]}>{chip.short}</Text>
          </View>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={display.muted} />
        </Pressable>
        {open ? (
          <View style={styles.details}>
            {renaming === entry.id ? (
              <TextInput accessibilityLabel={`New name for ${entry.title}`} value={draft} onChangeText={setDraft} style={styles.input} autoFocus onSubmitEditing={() => saveName(entry)} />
            ) : null}
            <View style={styles.status} accessibilityLabel={`${status.word.label}. ${status.meaning.label}.`}>
              <StatusLine state={status.word.state} label={status.word.label} />
              <StatusLine state={status.meaning.state} label={status.meaning.label} />
            </View>
            {renaming === entry.id ? (
              <View style={styles.row}>
                <Action label="Save name" disabled={working || !draft.trim()} onPress={() => saveName(entry)} />
                <Action label="Cancel" tone="quiet" onPress={() => setRenaming(null)} />
              </View>
            ) : (
              <View style={styles.row}>
                <Action label={place ? "Continue" : "Read"} onPress={() => openReader(entry.id)} accessibilityHint={`Opens ${entry.title}${place ? ` at page ${place.page}` : ""}. Contents and Find are inside.`} />
                {can.rename ? <Action label="Rename" tone="quiet" disabled={working} onPress={() => { setRenaming(entry.id); setDraft(entry.title); }} /> : null}
                {can.reindex ? <Action label="Re-index" tone="quiet" disabled={working || status.word.state === "building" || status.meaning.state === "building"} onPress={() => reindex(entry)} /> : null}
                {(entry.kind === "document" || entry.kind === "imported") && status.meaning.state === "waiting" ? <Action label="Build meaning index" tone="quiet" disabled={working} onPress={() => buildMeaning(entry)} accessibilityHint="Builds this meaning index now, in the background, paced so the phone stays quick." /> : null}
                {can.remove ? <Action label="Delete" tone="clay" disabled={working} onPress={() => remove(entry)} accessibilityHint="Asks first." /> : null}
                {docMeta(entry)?.url ? <Action label="Source" tone="quiet" onPress={() => Linking.openURL(docMeta(entry).url).catch(() => {})} accessibilityHint="Opens where it was downloaded from, in your browser." /> : null}
              </View>
            )}
          </View>
        ) : null}
      </View>
    );
  };

  const renderSectionHeader = ({ section }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${section.title}, ${section.count}`}
      accessibilityHint={folded[section.key] ? "Shows this section." : "Folds this section away."}
      accessibilityState={{ expanded: !folded[section.key] }}
      onPress={() => setFolded((f) => ({ ...f, [section.key]: !f[section.key] }))}
      style={({ pressed }) => [styles.sectionHead, webPointer, pressed && styles.pressed]}
    >
      <Text accessibilityRole="header" style={[styles.groupLabel, styles.flex]}>{`${(SECTION_LABEL[section.title] || section.title).toUpperCase()} (${section.count})`}</Text>
      <Ionicons name={folded[section.key] ? "chevron-forward" : "chevron-down"} size={18} color={display.muted} />
    </Pressable>
  );

  const renderSectionFooter = ({ section }) => {
    if (folded[section.key] || section.count) return null;
    if (section.title === "Downloaded documents") return <Quiet>None yet. Find one below, or in Ask: "find the USDA canning guide".</Quiet>;
    if (section.title === "Books you imported") return <Quiet>None yet. Import an EPUB or TXT below.</Quiet>;
    return null;
  };

  return (
    <SectionList
      sections={entries ? sections : []}
      keyExtractor={(entry) => entry.id}
      renderItem={renderItem}
      renderSectionHeader={renderSectionHeader}
      renderSectionFooter={renderSectionFooter}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      extraData={[openRow, renaming, draft, busy, ctx, prefs]}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={7}
      removeClippedSubviews={Platform.OS === "android"}
      contentContainerStyle={styles.scroll}
    />
  );
}

// Section names on screen (the entry groups themselves are unchanged).
const SECTION_LABEL = {
  "Books in the app": "Built-in books",
  "Army manuals": "Army manuals",
  "Downloaded documents": "Downloads",
  "Books you imported": "Imports"
};

function Chip({ label, on, onPress }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on, checked: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.filterChip, on && styles.filterChipOn, webPointer, pressed && styles.pressed]}
    >
      <Text style={[styles.filterChipText, on && styles.filterChipTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** One compact status chip per row (word and meaning together); the two full lines are in the row's details. */
export function statusChip(status) {
  const w = status?.word?.state;
  const m = status?.meaning?.state;
  const label = `${status?.word?.label || ""}. ${status?.meaning?.label || ""}`;
  const counts = /(\d+) of (\d+)/.exec(status?.meaning?.label || "");
  if (w === "building") return { short: "Indexing words", icon: "sync-outline", tint: colors.brassText, label };
  if (m === "building") return { short: counts ? `Meaning ${counts[1]}/${counts[2]}` : "Indexing", icon: "sync-outline", tint: colors.brassText, label };
  if ((w === "ready" || w === "built-in") && (m === "ready" || m === "built-in")) return { short: "Ready", icon: "checkmark-circle-outline", tint: colors.moss, label };
  if (m === "waiting") return { short: counts ? `Paused ${counts[1]}/${counts[2]}` : "Words ready", icon: "pause-circle-outline", tint: colors.muted, label };
  if (w === "ready" || w === "built-in") return { short: "Words", icon: "text-outline", tint: colors.muted, label };
  return { short: "Not indexed", icon: "ellipse-outline", tint: colors.muted, label };
}


function entryMeta(entry, meta, place, can) {
  const format = meta ? (meta.format === "pdf" ? "PDF" : meta.format === "epub" ? "EPUB" : meta.format === "html" ? "Web page" : "Text") : null;
  return [
    entry.author,
    format,
    meta?.site,
    entry.pageCount ? `${entry.pageCount} pages` : null,
    meta?.fetchedAt ? `downloaded ${new Date(meta.fetchedAt).toLocaleDateString()}` : null,
    place ? `Continue at page ${place.page}` : null,
    can.remove ? null : "Built-in"
  ].filter(Boolean).join(" · ") || " ";
}

function StatusLine({ state, label }) {
  const icon = state === "ready" || state === "built-in" ? "checkmark-circle-outline" : state === "building" || state === "waiting" ? "sync-outline" : state === "on-demand" ? "flash-outline" : "ellipse-outline";
  const tint = state === "ready" || state === "built-in" ? colors.moss : state === "building" ? colors.brassText : colors.muted;
  return (
    <View style={styles.statusLine}>
      <Ionicons name={icon} size={14} color={tint} />
      <Text style={styles.statusText}>{label}</Text>
    </View>
  );
}

const styles = themedStyles((c) => ({
  scroll: { paddingTop: 22, paddingHorizontal: tokens.space.xl, paddingBottom: 120 },
  headerWrap: { gap: 10, marginBottom: 4 },
  footerWrap: { gap: 10, marginTop: 8 },
  indexBar: { borderWidth: 1, borderRadius: tokens.radius.lg, backgroundColor: c.surface, padding: 12, gap: 8 },
  indexBarTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  chipLead: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginRight: 2 },
  filterChip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: c.lineStrong, justifyContent: "center" },
  filterChipOn: { backgroundColor: c.brass, borderColor: c.brass },
  filterChipText: { flexShrink: 1, color: c.ink, fontSize: 14 },
  filterChipTextOn: { color: c.brassInk, fontWeight: "700" },
  sectionHead: { flexDirection: "row", alignItems: "center", minHeight: 44, marginTop: 6 },
  bookRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", paddingVertical: 8, gap: 8, minHeight: 48 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, maxWidth: "83%" },
  chipText: { flexShrink: 1, fontSize: 12, fontWeight: "600" },
  details: { gap: 8, marginTop: 8 },
  flex: { flex: 1 },
  continue: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.brass, borderRadius: tokens.radius.lg, padding: 14, minHeight: 64 },
  continueKicker: { color: c.brassInk, fontSize: 11, fontWeight: "700", letterSpacing: 1.2 },
  continueTitle: { color: c.brassInk, fontSize: 16, fontWeight: "700" },
  continueMeta: { color: c.brassInk, fontSize: 13 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: tokens.radius.lg, backgroundColor: c.surface, paddingLeft: 12, minHeight: 48 },
  searchInput: { flex: 1, color: c.ink, minHeight: 48 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  card: { backgroundColor: c.surface, borderRadius: tokens.radius.lg, borderWidth: 1, borderColor: c.lineStrong, padding: 14, gap: 8 },
  hit: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line, minHeight: 48 },
  group: { gap: 8 },
  groupLabel: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginTop: 10 },
  book: { backgroundColor: c.surface, borderRadius: tokens.radius.lg, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  title: { color: c.ink, fontSize: 16, fontWeight: "600" },
  meta: { color: c.muted, fontSize: 13, lineHeight: 18 },
  sub: { color: c.ink, fontSize: 14, fontWeight: "700" },
  status: { gap: 2 },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusText: { color: c.muted, fontSize: 12, lineHeight: 17, flexShrink: 1 },
  input: { minHeight: 48, color: c.ink, backgroundColor: c.surface, borderRadius: 12, borderWidth: 1, borderColor: c.lineStrong, paddingHorizontal: 12 },
  pressed: { opacity: 0.82 }
}));
