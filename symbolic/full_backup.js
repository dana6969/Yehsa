// Passphrase-encrypted full-phone backup. Offline only. No Node-only APIs: base64 uses
// btoa/atob when Buffer is absent. scrypt + NaCl secretbox match the peer key backup.

import nacl from "tweetnacl";
import { scrypt } from "@noble/hashes/scrypt";
import { openAtRest, sealAtRest } from "./peer_chat.js";
import { SCRYPT_PARAMS } from "./peer_vault.js";
import { importLearned, openLearned, emptyLearned } from "./learned_notes.js";
import { emptyConverseState, hydrateConverse, mergeConverseMemory, serializeConverse } from "./converse/turn.js";
import { profileOf } from "./converse/profile.js";
import { readReaderPrefs } from "./library/reader_prefs.js";
import { readLibraryView } from "./library/library_board.js";

export const FULL_BACKUP_SCHEMA = "yehsa.full-backup.v1";
export const SAME_PHONE_NOTE = "This backup is from this phone — your existing identity and chat history are preserved.";
export const OTHER_PHONE_NOTE = "This backup is from another phone. Restoring it will bring over your old chat identity, peer history, and contacts so existing contacts still recognize you (and replace this new phone's temporary identity).";
export const FAST_SCRYPT = { N: 1024, r: 8, p: 1, dkLen: 32 };

export const SETTING_KEYS = [
  "yehsa.display.v1",
  "yehsa.field.favorites.v1",
  "yehsa.field.collapsed.v1",
  "yehsa.activity.v1",
  "yehsa.radio.favorites.v1",
  "yehsa.route.prefs.v1",
  "yehsa.compass.cal.v1",
  "yehsa.compass.ref.v1",
  "yehsa.mapLayers.v1",
  "yehsa.huntLayers.v1",
  "yehsa.map.shading.v1",
  "yehsa.map.radius.v1",
  "yehsa.map.style.v1",
  "yehsa.index.policy.v1",
  "yehsa.index.paused.v1",
  "yehsa.model.public.v1",
  "yehsa.ask.library-passages.v1",
  "yehsa.ask.reasoning-across-books.v1",
  "yehsa.actions.gate.v1",
  "yehsa.developer.checks.v1",
  "yehsa.onboarded.v1",
  "yehsa.dev.keyboardDebug.v1",
  "yehsa.people.nearby.v1"
];

export const PLAIN_KEYS = [
  "yehsa.learned.v1",
  "yehsa.converse.v1",
  "yehsa.reader.v1",
  "yehsa.library.view.v1",
  "yehsa.contacts.v1",
  "yehsa.tripplan.v1",
  "yehsa.beforeyougo.ticks.v1",
  "yehsa.beforeyougo.packlist.v1",
  ...SETTING_KEYS
];

export const HUNT_PLAIN = ["baro", "baroOn", "saved", "wxNotes", "wind", "manual", "ballistics", "legal", "huntPressure", "rutPeak", "kit"];
export const HUNT_SEALED = ["sightings", "family", "roster", "spots", "trails"];

export function encodeB64(bytes) {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let raw = "";
  for (const value of bytes) raw += String.fromCharCode(value);
  return btoa(raw);
}

export function decodeB64(text) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(String(text || ""), "base64"));
  const raw = atob(String(text || ""));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function identitiesMatch(a, b) {
  if (!a || !b) return false;
  return ["boxPublic", "signPublic"].every((key) => a[key] && a[key] === b[key]);
}

export function detectBackupOrigin({ backupInstallId, backupIdentity, currentInstallId, currentIdentity } = {}) {
  const sameInstall = Boolean(backupInstallId && currentInstallId && backupInstallId === currentInstallId);
  const sameIdentity = identitiesMatch(backupIdentity, currentIdentity);
  const samePhone = sameInstall || sameIdentity;
  return {
    samePhone,
    sameInstall,
    sameIdentity,
    message: samePhone ? SAME_PHONE_NOTE : OTHER_PHONE_NOTE
  };
}

export function previewFromPayload(payload) {
  const learned = payload?.learned?.notes || [];
  const records = payload?.converse?.memory?.records || payload?.converse?.records || [];
  const contacts = payload?.contacts || [];
  const places = payload?.reader?.places || {};
  const hunt = payload?.hunt || {};
  const huntItems = HUNT_SEALED.reduce((sum, name) => {
    const value = hunt[name];
    if (Array.isArray(value)) return sum + value.length;
    if (value && typeof value === "object") return sum + Object.keys(value).length;
    return sum;
  }, 0);
  return {
    notes: learned.filter((note) => !note.hidden).length,
    memories: records.filter((item) => !item.deleted).length,
    contacts: Array.isArray(contacts) ? contacts.length : 0,
    readingPositions: Object.keys(places).length,
    huntItems,
    settings: Object.keys(payload?.settings || {}).length,
    includeIdentity: payload?.includeIdentity === true,
    omitted: payload?.omitted || { mapPacks: [], books: [], documents: [] }
  };
}

export function sealFullBackup(payload, passphrase, params = SCRYPT_PARAMS) {
  const phrase = String(passphrase || "");
  if (phrase.length < 8) return { ok: false, reason: "Use a passphrase of at least 8 characters. Nothing was exported." };
  const salt = nacl.randomBytes(16);
  const key = scrypt(phrase, salt, params);
  const sealed = sealAtRest(payload, key);
  const preview = previewFromPayload(payload);
  return {
    ok: true,
    file: {
      schema: FULL_BACKUP_SCHEMA,
      createdAt: payload.createdAt || new Date().toISOString(),
      appVersion: payload.appVersion || "1.0.0",
      kdf: "scrypt",
      N: params.N,
      r: params.r,
      p: params.p,
      salt: encodeB64(salt),
      nonce: sealed.nonce,
      box: sealed.box,
      sections: preview
    }
  };
}

export function openFullBackup(file, passphrase, params) {
  if (!file || file.schema !== FULL_BACKUP_SCHEMA || file.kdf !== "scrypt" || !file.salt || !file.box) {
    return { ok: false, reason: "That file is not a Yehsa full backup." };
  }
  const used = params || { N: file.N, r: file.r, p: file.p, dkLen: 32 };
  let key;
  try {
    key = scrypt(String(passphrase || ""), decodeB64(file.salt), used);
  } catch {
    return { ok: false, reason: "That passphrase did not open the backup." };
  }
  let payload;
  try {
    payload = openAtRest({ nonce: file.nonce, box: file.box }, key);
  } catch {
    payload = null;
  }
  if (!payload || payload.schema !== FULL_BACKUP_SCHEMA) {
    return { ok: false, reason: "That passphrase did not open the backup." };
  }
  return { ok: true, payload, preview: previewFromPayload(payload) };
}

function parseJson(raw, fallback) {
  if (raw == null || raw === "") return fallback;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

export function createMemoryPhone(seed = {}) {
  const data = new Map(Object.entries(seed.data || {}));
  const secrets = new Map(Object.entries(seed.secrets || {}));
  return {
    data,
    secrets,
    installId: seed.installId || "install-a",
    huntKey: seed.huntKey || nacl.randomBytes(32),
    historyKey: seed.historyKey || nacl.randomBytes(32),
    onlineKey: seed.onlineKey || nacl.randomBytes(32),
    identity: seed.identity || null,
    profile: seed.profile || profileOf(),
    async getItem(key) { return data.has(key) ? data.get(key) : null; },
    async setItem(key, value) { data.set(key, String(value)); },
    async removeItem(key) { data.delete(key); },
    snapshot() {
      return {
        data: Object.fromEntries(data),
        secrets: Object.fromEntries(secrets),
        identity: this.identity,
        profile: this.profile,
        huntKey: this.huntKey,
        historyKey: this.historyKey,
        onlineKey: this.onlineKey,
        installId: this.installId
      };
    },
    restore(snap) {
      data.clear();
      secrets.clear();
      for (const [key, value] of Object.entries(snap.data || {})) data.set(key, value);
      for (const [key, value] of Object.entries(snap.secrets || {})) secrets.set(key, value);
      this.identity = snap.identity;
      this.profile = snap.profile;
      this.huntKey = snap.huntKey;
      this.historyKey = snap.historyKey;
      this.onlineKey = snap.onlineKey;
      this.installId = snap.installId;
    }
  };
}

async function readHunt(phone) {
  const hunt = {};
  for (const name of HUNT_PLAIN) {
    const raw = await phone.getItem(`yehsa.hunt.${name}`);
    if (raw != null) hunt[name] = parseJson(raw, raw);
  }
  for (const name of HUNT_SEALED) {
    const raw = await phone.getItem(`yehsa.hunt.${name}`);
    if (raw == null) continue;
    const parsed = parseJson(raw, null);
    if (parsed?.box && parsed?.nonce) {
      const opened = openAtRest(parsed, phone.huntKey);
      if (opened != null) hunt[name] = opened;
    } else if (parsed != null) {
      hunt[name] = parsed;
    }
  }
  return hunt;
}

async function writeHunt(phone, hunt) {
  if (!hunt) return;
  for (const name of HUNT_PLAIN) {
    if (hunt[name] === undefined) continue;
    await phone.setItem(`yehsa.hunt.${name}`, JSON.stringify(hunt[name]));
  }
  for (const name of HUNT_SEALED) {
    if (hunt[name] === undefined) continue;
    await phone.setItem(`yehsa.hunt.${name}`, JSON.stringify(sealAtRest(hunt[name], phone.huntKey)));
  }
}

export async function collectPayload(phone, { includeIdentity = true, appVersion = "1.0.0" } = {}) {
  const settings = {};
  for (const key of SETTING_KEYS) {
    const raw = await phone.getItem(key);
    if (raw != null) settings[key] = raw;
  }
  const learnedRaw = await phone.getItem("yehsa.learned.v1");
  const converseRaw = await phone.getItem("yehsa.converse.v1");
  const historyRaw = await phone.getItem("yehsa.peer.data.history");
  let history = null;
  if (historyRaw) {
    const sealed = parseJson(historyRaw, null);
    history = sealed?.box ? openAtRest(sealed, phone.historyKey) : sealed;
  }
  const onlineRaw = await phone.getItem("yehsa.online.state.v1.data") || await phone.getItem("online-state");
  let online = phone.online || null;
  if (!online && onlineRaw) {
    const sealed = parseJson(onlineRaw, null);
    online = sealed?.box ? openAtRest(sealed, phone.onlineKey) : sealed;
  }
  const omitted = {
    mapPacks: parseJson(await phone.getItem("yehsa.mappacks.v2"), { packs: [] }).packs?.map((pack) => pack.name || pack.id).filter(Boolean) || [],
    books: parseJson(await phone.getItem("yehsa.imported.books.v1"), { books: [] }).books?.map((book) => book.title).filter(Boolean) || [],
    documents: parseJson(await phone.getItem("yehsa.docs.catalog.v1"), { docs: [] }).docs?.map((doc) => doc.title).filter(Boolean) || []
  };
  const payload = {
    schema: FULL_BACKUP_SCHEMA,
    createdAt: new Date().toISOString(),
    appVersion,
    sourceInstallId: phone.installId || null,
    includeIdentity: includeIdentity === true,
    identityPublic: phone.identity ? { boxPublic: phone.identity.boxPublic, signPublic: phone.identity.signPublic } : null,
    learned: parseJson(learnedRaw, emptyLearned(phone.installId)),
    converse: hydrateConverse(converseRaw),
    profile: profileOf(phone.profile),
    settings,
    reader: readReaderPrefs(await phone.getItem("yehsa.reader.v1")),
    libraryView: readLibraryView(await phone.getItem("yehsa.library.view.v1")),
    contacts: parseJson(await phone.getItem("yehsa.contacts.v1"), []),
    tripPlan: parseJson(await phone.getItem("yehsa.tripplan.v1"), null),
    beforeYouGo: {
      ticks: parseJson(await phone.getItem("yehsa.beforeyougo.ticks.v1"), {}),
      packlist: await phone.getItem("yehsa.beforeyougo.packlist.v1")
    },
    hunt: await readHunt(phone),
    omitted
  };
  if (includeIdentity === true) {
    payload.identity = phone.identity;
    payload.history = history;
    payload.online = online;
  }
  return payload;
}

export async function exportPhoneBackup(phone, passphrase, options = {}) {
  const payload = await collectPayload(phone, options);
  return sealFullBackup(payload, passphrase, options.params);
}

function mergeContacts(local, incoming, replace) {
  if (replace) return incoming || [];
  const out = [...(local || [])];
  for (const item of incoming || []) {
    const key = item?.id || item?.phone || item?.name;
    const index = out.findIndex((row) => (row?.id || row?.phone || row?.name) === key);
    if (index < 0) out.push(item);
    else out[index] = item;
  }
  return out;
}

export async function previewPhoneBackup(phone, file, passphrase, options = {}) {
  const opened = openFullBackup(file, passphrase, options.params);
  if (!opened.ok) return opened;
  const origin = detectBackupOrigin({
    backupInstallId: opened.payload.sourceInstallId,
    backupIdentity: opened.payload.identity || opened.payload.identityPublic,
    currentInstallId: phone.installId,
    currentIdentity: phone.identity
  });
  return { ok: true, preview: opened.preview, origin, payload: opened.payload };
}

export async function restorePhoneBackup(phone, file, passphrase, options = {}) {
  const opened = await previewPhoneBackup(phone, file, passphrase, options);
  if (!opened.ok) return opened;
  const payload = opened.payload;
  const origin = opened.origin;
  const includeIdentity = payload.includeIdentity === true && payload.identity;
  const needsIdentityConfirm = includeIdentity && !origin.samePhone && options.replaceIdentity !== true;
  if (needsIdentityConfirm) {
    return { ok: false, needsConfirmation: true, preview: opened.preview, origin, reason: origin.message };
  }
  const snap = phone.snapshot();
  try {
    const learnedCurrent = openLearned(parseJson(await phone.getItem("yehsa.learned.v1"), emptyLearned(phone.installId)), phone.installId);
    const learnedNext = importLearned(payload.learned, phone.installId, learnedCurrent, { replace: options.replaceLearned === true });
    await phone.setItem("yehsa.learned.v1", JSON.stringify(learnedNext));

    const converseCurrent = hydrateConverse(await phone.getItem("yehsa.converse.v1"));
    const converseNext = mergeConverseMemory(converseCurrent, payload.converse, { replace: options.replaceMemory === true });
    await phone.setItem("yehsa.converse.v1", serializeConverse(converseNext));

    if (payload.profile) phone.profile = profileOf(payload.profile);

    for (const [key, value] of Object.entries(payload.settings || {})) {
      if (SETTING_KEYS.includes(key) && value != null) await phone.setItem(key, String(value));
    }
    if (payload.reader) await phone.setItem("yehsa.reader.v1", JSON.stringify(payload.reader));
    if (payload.libraryView) await phone.setItem("yehsa.library.view.v1", JSON.stringify(payload.libraryView));

    const contacts = mergeContacts(parseJson(await phone.getItem("yehsa.contacts.v1"), []), payload.contacts, options.replaceContacts === true);
    await phone.setItem("yehsa.contacts.v1", JSON.stringify(contacts));
    if (payload.tripPlan != null) await phone.setItem("yehsa.tripplan.v1", JSON.stringify(payload.tripPlan));
    if (payload.beforeYouGo?.ticks) await phone.setItem("yehsa.beforeyougo.ticks.v1", JSON.stringify(payload.beforeYouGo.ticks));
    if (payload.beforeYouGo?.packlist) await phone.setItem("yehsa.beforeyougo.packlist.v1", String(payload.beforeYouGo.packlist));
    await writeHunt(phone, payload.hunt);

    if (includeIdentity) {
      if (!origin.samePhone) phone.identity = payload.identity;
      // History and online contacts travel with the backup on both same-phone and new-phone restores.
      if (payload.history) {
        phone.history = payload.history;
        if (phone.historyKey) {
          await phone.setItem("yehsa.peer.data.history", JSON.stringify(sealAtRest(payload.history, phone.historyKey)));
        }
      }
      if (payload.online) {
        phone.online = payload.online;
        if (phone.onlineKey) {
          await phone.setItem("online-state", JSON.stringify(sealAtRest(payload.online, phone.onlineKey)));
        }
      }
    }
    return { ok: true, preview: opened.preview, origin, replacedIdentity: includeIdentity && !origin.samePhone };
  } catch (err) {
    phone.restore(snap);
    return { ok: false, reason: "Restore failed. Nothing on this phone was changed.", error: String(err?.message || err) };
  }
}

export { emptyConverseState };
