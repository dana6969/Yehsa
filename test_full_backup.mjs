// Full-phone backup, chat-key import, and learned-note merge. Render checks use react-test-renderer.
import "./test_render_setup.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import { generateIdentity } from "./symbolic/peer_chat.js";
import { createPeerVault, memoryAdapter } from "./symbolic/peer_vault.js";
import { emptyLearned, exportLearned, importLearned, openLearned } from "./symbolic/learned_notes.js";
import { emptyConverseState } from "./symbolic/converse/turn.js";
import { learnCycle as learn } from "./symbolic/converse/learn.js";
import {
  FAST_SCRYPT,
  OTHER_PHONE_NOTE,
  SAME_PHONE_NOTE,
  collectPayload,
  createMemoryPhone,
  decodeB64,
  detectBackupOrigin,
  encodeB64,
  exportPhoneBackup,
  openFullBackup,
  previewPhoneBackup,
  restorePhoneBackup,
  sealFullBackup
} from "./symbolic/full_backup.js";
import { sealAtRest } from "./symbolic/peer_chat.js";
import { findByLabel, flush, textOf } from "./test_render_setup.mjs";
import { resetPeerIdentity, loadOrCreateIdentity, exportPeerBackup } from "./src/phone/mesh_keys.js";

async function populatedPhone({ installId, identity, note, huntSighting }) {
  const phone = createMemoryPhone({ installId, identity });
  const learned = emptyLearned(installId);
  learned.notes = [{ id: note.id, title: note.title, text: note.text, source: "your correction", date: note.date || "2026-01-01T00:00:00.000Z", tags: [], confidence: "confirmed", question: note.title, helpful: 1, hidden: false }];
  await phone.setItem("yehsa.learned.v1", exportLearned(learned));
  const converse = emptyConverseState();
  learn(converse, { text: `memory ${note.title}`, category: "user", provenance: { source: "user", locator: "test" } });
  await phone.setItem("yehsa.converse.v1", JSON.stringify(converse));
  phone.profile = { name: "Cedar", user: "Dana", learning: true, style: "listen", history: {} };
  await phone.setItem("yehsa.display.v1", JSON.stringify({ mode: "night", night: "amber" }));
  await phone.setItem("yehsa.actions.gate.v1", JSON.stringify({ speak: false, calculate: true }));
  await phone.setItem("yehsa.map.radius.v1", "25");
  await phone.setItem("yehsa.map.style.v1", "topo");
  await phone.setItem("yehsa.reader.v1", JSON.stringify({ size: 21, places: { "book:tao": { page: 4, at: 9, migrated: "r14", backup: { page: 2, at: 1 } } } }));
  await phone.setItem("yehsa.library.view.v1", JSON.stringify({ show: "imports", sortBy: "size", folded: {} }));
  await phone.setItem("yehsa.contacts.v1", JSON.stringify([{ id: "c1", name: "Sam", phone: "555" }]));
  await phone.setItem("yehsa.tripplan.v1", JSON.stringify({ title: "Ridge loop" }));
  await phone.setItem("yehsa.beforeyougo.ticks.v1", JSON.stringify({ water: true }));
  await phone.setItem("yehsa.hunt.sightings", JSON.stringify(sealAtRest({ items: [{ id: "s1", note: huntSighting }] }, phone.huntKey)));
  await phone.setItem("yehsa.hunt.kit", JSON.stringify({ lists: [{ id: "k1", name: "Day" }] }));
  const history = { messages: [{ text: `chat ${note.title}` }], peers: {} };
  await phone.setItem("yehsa.peer.data.history", JSON.stringify(sealAtRest(history, phone.historyKey)));
  phone.online = { contacts: [{ id: "p1", name: "Sam" }], sessions: {}, held: [] };
  await phone.setItem("online-state", JSON.stringify(sealAtRest(phone.online, phone.onlineKey)));
  return phone;
}

test("base64 works without Node Buffer", () => {
  const saved = globalThis.Buffer;
  // The Hermes path uses btoa/atob.
  globalThis.Buffer = undefined;
  try {
    const bytes = new Uint8Array([1, 2, 250, 255]);
    const encoded = encodeB64(bytes);
    assert.deepEqual([...decodeB64(encoded)], [1, 2, 250, 255]);
  } finally {
    globalThis.Buffer = saved;
  }
});

test("full backup round trip, wrong passphrase, merge, and identity rules", async () => {
  const sourceId = generateIdentity();
  const source = await populatedPhone({ installId: "phone-old", identity: sourceId, note: { id: "a", title: "Note A", text: "cache at the north boulder" }, huntSighting: "ridge" });
  const packed = await exportPhoneBackup(source, "correct horse", { includeIdentity: true, params: FAST_SCRYPT });
  assert.equal(packed.ok, true);
  assert.equal(packed.file.schema, "yehsa.full-backup.v1");
  assert.equal(JSON.stringify(packed.file).includes(sourceId.boxSecret), false);

  const targetId = generateIdentity();
  const target = await populatedPhone({ installId: "phone-new", identity: targetId, note: { id: "b", title: "Note B", text: "already on the new phone" }, huntSighting: "new-phone" });
  const before = target.snapshot();
  const denied = await restorePhoneBackup(target, packed.file, "wrong horse!!", { params: FAST_SCRYPT, replaceIdentity: true });
  assert.equal(denied.ok, false);
  assert.deepEqual(target.snapshot().data, before.data);
  assert.equal(target.identity.boxPublic, targetId.boxPublic);

  const preview = await previewPhoneBackup(target, packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(preview.ok, true);
  assert.equal(preview.origin.samePhone, false);
  assert.equal(preview.origin.message, OTHER_PHONE_NOTE);
  assert.ok(preview.preview.notes >= 1);
  assert.equal(preview.preview.includeIdentity, true);

  const held = await restorePhoneBackup(target, packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(held.needsConfirmation, true);
  assert.equal(target.identity.boxPublic, targetId.boxPublic);

  const restored = await restorePhoneBackup(target, packed.file, "correct horse", { params: FAST_SCRYPT, replaceIdentity: true });
  assert.equal(restored.ok, true);
  const learned = openLearned(JSON.parse(await target.getItem("yehsa.learned.v1")), "phone-new");
  const titles = learned.notes.map((note) => note.title).sort();
  assert.deepEqual(titles, ["Note A", "Note B"]);
  const converse = JSON.parse(await target.getItem("yehsa.converse.v1"));
  assert.equal(converse.memory.records.some((item) => /memory Note A/.test(item.text)), true);
  assert.equal(target.profile.name, "Cedar");
  assert.equal(await target.getItem("yehsa.map.radius.v1"), "25");
  assert.equal(await target.getItem("yehsa.map.style.v1"), "topo");
  const reader = JSON.parse(await target.getItem("yehsa.reader.v1"));
  assert.equal(reader.places["book:tao"].migrated, "r14");
  assert.equal(reader.places["book:tao"].backup.page, 2);
  assert.equal(JSON.parse(await target.getItem("yehsa.contacts.v1"))[0].name, "Sam");
  assert.equal(JSON.parse(await target.getItem("yehsa.tripplan.v1")).title, "Ridge loop");
  assert.equal(target.identity.boxPublic, sourceId.boxPublic);
  const history = JSON.parse(await target.getItem("yehsa.peer.data.history"));
  const openedHistory = (await import("./symbolic/peer_chat.js")).openAtRest(history, target.historyKey);
  assert.equal(openedHistory.messages[0].text, "chat Note A");
  const hunt = JSON.parse(await target.getItem("yehsa.hunt.sightings"));
  const openedHunt = (await import("./symbolic/peer_chat.js")).openAtRest(hunt, target.huntKey);
  assert.equal(openedHunt.items[0].note, "ridge");

  const again = createMemoryPhone({ installId: target.installId, identity: target.identity, huntKey: target.huntKey, historyKey: target.historyKey, onlineKey: target.onlineKey, profile: target.profile });
  for (const [key, value] of Object.entries(target.snapshot().data)) await again.setItem(key, value);
  const reloaded = openLearned(JSON.parse(await again.getItem("yehsa.learned.v1")), "phone-new");
  assert.equal(reloaded.notes.some((note) => note.title === "Note A"), true);
  assert.equal(reloaded.notes.some((note) => note.title === "Note B"), true);
});

test("same-phone backup keeps identity and history; another phone is labeled", async () => {
  const identity = generateIdentity();
  const phone = await populatedPhone({ installId: "same-phone", identity, note: { id: "a", title: "Note A", text: "from this phone" }, huntSighting: "home" });
  const packed = await exportPhoneBackup(phone, "correct horse", { includeIdentity: true, params: FAST_SCRYPT });
  const preview = await previewPhoneBackup(phone, packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(preview.origin.samePhone, true);
  assert.equal(preview.origin.message, SAME_PHONE_NOTE);
  const restored = await restorePhoneBackup(phone, packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(restored.ok, true);
  assert.equal(phone.identity.boxPublic, identity.boxPublic);
  const historyAfter = JSON.parse(await phone.getItem("yehsa.peer.data.history"));
  const openedHistory = (await import("./symbolic/peer_chat.js")).openAtRest(historyAfter, phone.historyKey);
  assert.equal(openedHistory.messages[0].text, "chat Note A");
  assert.equal(phone.online.contacts[0].name, "Sam");

  const other = createMemoryPhone({ installId: "other-phone", identity: generateIdentity() });
  const otherPreview = await previewPhoneBackup(other, packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(otherPreview.origin.samePhone, false);
  assert.equal(otherPreview.origin.message, OTHER_PHONE_NOTE);

  const byInstall = detectBackupOrigin({ backupInstallId: "same-phone", currentInstallId: "same-phone", backupIdentity: generateIdentity(), currentIdentity: generateIdentity() });
  assert.equal(byInstall.samePhone, true);
  const byIdentity = detectBackupOrigin({ backupInstallId: "a", currentInstallId: "b", backupIdentity: identity, currentIdentity: identity });
  assert.equal(byIdentity.samePhone, true);
});

test("export defaults to including identity and restore without identity leaves the target identity", async () => {
  const source = await populatedPhone({ installId: "src", identity: generateIdentity(), note: { id: "a", title: "Note A", text: "alpha" }, huntSighting: "a" });
  const payload = await collectPayload(source, { includeIdentity: true });
  assert.equal(payload.includeIdentity, true);
  assert.ok(payload.identity?.boxSecret);
  const packed = sealFullBackup(payload, "correct horse", FAST_SCRYPT);
  const targetId = generateIdentity();
  const target = await populatedPhone({ installId: "dst", identity: targetId, note: { id: "b", title: "Note B", text: "beta" }, huntSighting: "b" });
  const noIdPayload = await collectPayload(source, { includeIdentity: false });
  const noId = sealFullBackup(noIdPayload, "correct horse", FAST_SCRYPT);
  const restored = await restorePhoneBackup(target, noId.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(restored.ok, true);
  assert.equal(target.identity.boxPublic, targetId.boxPublic);
  void packed;
});

test("unreadable keystore can be replaced only after confirmation", async () => {
  const disk = new Map();
  const original = createPeerVault(memoryAdapter(disk, "phone-a"));
  const created = await original.loadOrCreate();
  await original.saveHistory({ messages: [{ text: "keep" }], peers: {} });
  const foreign = createPeerVault(memoryAdapter(disk, "phone-b"));
  const incoming = generateIdentity();
  await assert.rejects(() => foreign.loadIdentity());
  const held = await foreign.adoptImported(incoming, { replace: false });
  assert.equal(held.needsConfirmation, true);
  const replaced = await foreign.adoptImported(incoming, { replace: true });
  assert.equal(replaced.ok, true);
  assert.equal((await foreign.loadIdentity()).boxPublic, incoming.boxPublic);
  assert.notEqual(incoming.boxPublic, created.identity.boxPublic);
});

test("learned notes merge keeps A and B after reload", () => {
  const oldPhone = emptyLearned("old");
  oldPhone.notes = [{ id: "a", title: "Note A", text: "from old", source: "your correction", date: "2026-01-01T00:00:00.000Z", tags: [], confidence: "confirmed", question: "", helpful: 0, hidden: false }];
  const file = JSON.parse(exportLearned(oldPhone));
  const newPhone = emptyLearned("new");
  newPhone.notes = [{ id: "b", title: "Note B", text: "from new", source: "your correction", date: "2026-02-01T00:00:00.000Z", tags: [], confidence: "confirmed", question: "", helpful: 0, hidden: false }];
  const merged = importLearned(file, "new", newPhone);
  assert.equal(merged.notes.some((note) => note.title === "Note A"), true);
  assert.equal(merged.notes.some((note) => note.title === "Note B"), true);
  const reloaded = openLearned(JSON.parse(exportLearned(merged)), "new");
  assert.equal(reloaded.notes.length, 2);
});

test("PeerSecurity export shares a file and a different identity needs a second tap", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await resetPeerIdentity({ approved: true });
  const first = await loadOrCreateIdentity();
  const exported = await exportPeerBackup("correct horse");
  assert.equal(exported.ok, true);
  await resetPeerIdentity({ approved: true });
  await loadOrCreateIdentity();
  const { default: PeerSecurity } = await import("./src/phone/PeerSecurity.js");
  let tree;
  await act(async () => { tree = create(React.createElement(PeerSecurity)); });
  await flush();
  const press = async (label) => {
    const node = findByLabel(tree.root, label).find((item) => item.props.onPress);
    assert.ok(node, label);
    await act(async () => { await node.props.onPress(); });
    await flush();
  };
  await press("Export backup");
  const pass = findByLabel(tree.root, "Backup passphrase")[0];
  await act(async () => { pass.props.onChangeText("correct horse"); });
  globalThis.__yehsaShareFile = null;
  await press("Approve export");
  assert.ok(globalThis.__yehsaShareFile?.uri, "export writes a file for the share sheet");
  assert.match(String(globalThis.__yehsaShareFile.body || ""), /scrypt/);

  await press("Import backup");
  globalThis.__yehsaPick = { canceled: false, assets: [{ uri: "file:///tmp/yehsa/peer.json", name: "peer.json" }] };
  globalThis.__yehsaFs.set("file:///tmp/yehsa/peer.json", JSON.stringify(exported.file));
  await press("Pick backup file");
  const importPass = findByLabel(tree.root, "Import passphrase")[0];
  await act(async () => { importPass.props.onChangeText("correct horse"); });
  await press("Check backup");
  const shown = textOf(tree.toJSON());
  assert.match(shown, /different chat identity/);
  assert.match(shown, /Tap again to replace/);
  await press("Replace identity and delete local peer chats");
  const after = await loadOrCreateIdentity();
  assert.equal(after.identity.boxPublic, first.identity.boxPublic);
  await act(async () => tree.unmount());
});

test("LearnedPane export file imports and merges with a note already on the phone", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { default: LearnedPane } = await import("./src/phone/LearnedPane.js");
  let store = emptyLearned("phone");
  store.notes = [{ id: "a", title: "Note A", text: "old phone note", source: "your correction", date: "2026-01-01T00:00:00.000Z", tags: [], confidence: "confirmed", question: "", helpful: 0, hidden: false }];
  let tree;
  const render = async () => {
    const el = React.createElement(LearnedPane, {
      store,
      deviceId: "phone",
      onChange: (next) => { store = next; },
      onShare: () => {},
      onBack: () => {},
      backLabel: "Settings"
    });
    await act(async () => {
      if (tree) tree.update(el);
      else tree = create(el);
    });
    await flush();
  };
  await render();
  const save = findByLabel(tree.root, "Save to a file").find((item) => item.props.onPress);
  globalThis.__yehsaShareFile = null;
  await act(async () => { await save.props.onPress(); });
  await flush();
  assert.ok(globalThis.__yehsaShareFile?.body);
  const exported = globalThis.__yehsaShareFile.body;
  store = emptyLearned("phone");
  store.notes = [{ id: "b", title: "Note B", text: "new phone note", source: "your correction", date: "2026-02-01T00:00:00.000Z", tags: [], confidence: "confirmed", question: "", helpful: 0, hidden: false }];
  await render();
  globalThis.__yehsaPick = { canceled: false, assets: [{ uri: "file:///tmp/yehsa/notes.json", name: "notes.json" }] };
  globalThis.__yehsaFs.set("file:///tmp/yehsa/notes.json", exported);
  const add = findByLabel(tree.root, "Add from a file").find((item) => item.props.onPress);
  await act(async () => { await add.props.onPress(); });
  await flush();
  await render();
  assert.equal(store.notes.some((note) => note.title === "Note A"), true);
  assert.equal(store.notes.some((note) => note.title === "Note B"), true);
  await act(async () => tree.unmount());
});

test("live restore keeps online state, same-phone history, and rolls back a failed write", async () => {
  const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
  const { getOrCreateIdentity, replaceIdentity } = await import("./src/phone/identity.js");
  const { savePeerHistory, loadPeerHistory } = await import("./src/phone/mesh_keys.js");
  const { onlineVault } = await import("./src/phone/sealed_stores.js");
  const { exportLiveBackup, restoreLiveBackup } = await import("./src/phone/backup_phone.js");
  const { stopOnline } = await import("./src/phone/online_link.js");
  await AsyncStorage.clear();
  const first = await loadOrCreateIdentity();
  const history = { messages: [{ id: "m1", text: "kept chat", at: 1 }], contacts: [] };
  await savePeerHistory(history);
  const online = { contacts: [{ id: "c1", name: "Sam" }], sessions: { c1: { n: 1 } }, held: [{ id: "h1", text: "held" }] };
  await onlineVault.save(online);
  await AsyncStorage.setItem("yehsa.map.style.v1", "night");
  await AsyncStorage.setItem("yehsa.hunt.saved", JSON.stringify([{ id: "s1", name: "ridge" }]));
  const packed = await exportLiveBackup("correct horse", { includeIdentity: true, params: FAST_SCRYPT });

  const same = await restoreLiveBackup(packed.file, "correct horse", { params: FAST_SCRYPT });
  assert.equal(same.ok, true);
  assert.equal(same.origin.samePhone, true);
  assert.equal((await loadPeerHistory()).messages[0].text, "kept chat");
  assert.equal((await onlineVault.open()).value.contacts[0].name, "Sam");

  await replaceIdentity({ approved: true });
  await onlineVault.clear();
  await savePeerHistory({ messages: [], contacts: [] });
  const moved = await restoreLiveBackup(packed.file, "correct horse", { params: FAST_SCRYPT, replaceIdentity: true });
  assert.equal(moved.ok, true);
  assert.equal(moved.replacedIdentity, true);
  const reopened = await onlineVault.open();
  assert.equal(reopened.status, "ok");
  assert.equal(reopened.value.contacts[0].name, "Sam");
  assert.equal(reopened.value.sessions.c1.n, 1);
  assert.equal(reopened.value.held[0].text, "held");
  assert.equal((await loadPeerHistory()).messages[0].text, "kept chat");
  assert.equal((await getOrCreateIdentity()).identity.boxPublic, first.identity.boxPublic);

  await AsyncStorage.setItem("yehsa.map.style.v1", "day");
  await AsyncStorage.setItem("yehsa.hunt.saved", JSON.stringify([{ id: "keep" }]));
  await AsyncStorage.setItem("yehsa.learned.v1", JSON.stringify({ notes: [{ id: "local" }] }));
  const failed = await restoreLiveBackup(packed.file, "correct horse", { params: FAST_SCRYPT, replaceIdentity: true, failAfterWrite: true });
  assert.equal(failed.ok, false);
  assert.equal(await AsyncStorage.getItem("yehsa.map.style.v1"), "day");
  assert.equal(await AsyncStorage.getItem("yehsa.hunt.saved"), JSON.stringify([{ id: "keep" }]));
  assert.equal(JSON.parse(await AsyncStorage.getItem("yehsa.learned.v1")).notes[0].id, "local");
  stopOnline();
});

void openFullBackup;
