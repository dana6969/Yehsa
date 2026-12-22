// Phone storage adapter for the full backup. Reads and writes the same keys the app uses.
// Hunt and peer/online secrets are opened with this phone's keys, packed into the passphrase
// envelope, then re-sealed with the target phone's keys. Install IDs stay on the target phone.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { collectPayload, restorePhoneBackup, previewPhoneBackup, sealFullBackup, PLAIN_KEYS, SETTING_KEYS, HUNT_PLAIN, HUNT_SEALED } from "../../symbolic/full_backup.js";
import { keyFromText, keyToText } from "../../symbolic/hunt/secure_box.js";
import { KEY_NAME } from "../../symbolic/hunt/hunt_key.js";
import { profileOf } from "../../symbolic/converse/profile.js";
import { createAdapter } from "./secure_adapter";
import { peerVault, loadPeerHistory, savePeerHistory } from "./mesh_keys.js";
import { onlineVault } from "./sealed_stores.js";
import { reloadOnlineFromVault, restartOnlineAfterIdentityChange } from "./online_link.js";
import { INSTALL_KEY } from "./install_owner.js";

const companion = createAdapter("yehsa.companion");

async function huntKeyBytes() {
  try {
    const raw = await SecureStore.getItemAsync(KEY_NAME, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    return raw ? keyFromText(raw) : null;
  } catch {
    return null;
  }
}

async function ensureHuntKey() {
  let key = await huntKeyBytes();
  if (key) return key;
  const created = keyToText((await import("../../symbolic/hunt/secure_box.js")).newKey());
  try {
    await SecureStore.setItemAsync(KEY_NAME, created, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  } catch {
    return keyFromText(created);
  }
  return keyFromText(created);
}

export async function livePhone() {
  const vault = peerVault();
  let identity = null;
  try { identity = await vault.loadIdentity(); } catch { identity = null; }
  const installId = await AsyncStorage.getItem(INSTALL_KEY);
  const profileSlot = installId ? `profile.v1.${installId}` : null;
  let profile = profileOf();
  if (profileSlot) {
    try {
      const raw = await companion.getSecret(profileSlot);
      const text = typeof raw === "string" ? raw : raw?.value;
      if (text) profile = profileOf(JSON.parse(text));
    } catch { /* keep defaults */ }
  }
  const huntKey = await ensureHuntKey();
  let history = null;
  try { history = await loadPeerHistory(); } catch { history = null; }
  const onlineOpened = await onlineVault.open().catch(() => ({ status: "empty", value: null }));
  const phone = {
    installId,
    identity,
    profile,
    huntKey,
    history,
    online: onlineOpened.status === "ok" ? onlineOpened.value : null,
    historyKey: null,
    onlineKey: null,
    async getItem(key) { return AsyncStorage.getItem(key); },
    async setItem(key, value) { await AsyncStorage.setItem(key, String(value)); },
    async removeItem(key) { await AsyncStorage.removeItem(key); },
    snapshot() { return null; },
    restore() {}
  };
  return phone;
}

export async function exportLiveBackup(passphrase, { includeIdentity = true, appVersion = "1.0.0", params } = {}) {
  const phone = await livePhone();
  // collectPayload reads hunt/history from phone.getItem; native history is in the vault.
  const payload = await collectPayload(phone, { includeIdentity, appVersion });
  if (includeIdentity) {
    payload.identity = phone.identity;
    payload.history = phone.history;
    payload.online = phone.online;
    payload.identityPublic = phone.identity ? { boxPublic: phone.identity.boxPublic, signPublic: phone.identity.signPublic } : null;
  }
  return sealFullBackup(payload, passphrase, params);
}

export async function previewLiveBackup(file, passphrase, params) {
  const phone = await livePhone();
  return previewPhoneBackup(phone, file, passphrase, { params });
}

export function restoreTouchKeys() {
  return [
    ...PLAIN_KEYS,
    ...SETTING_KEYS,
    "yehsa.library.view.v1",
    "yehsa.peer.data.history",
    ...HUNT_PLAIN.map((name) => `yehsa.hunt.${name}`),
    ...HUNT_SEALED.map((name) => `yehsa.hunt.${name}`)
  ];
}

async function snapshotLive(phone) {
  const data = {};
  for (const key of restoreTouchKeys()) data[key] = await AsyncStorage.getItem(key);
  return {
    data,
    identity: phone.identity,
    history: phone.history,
    online: phone.online,
    profile: phone.profile,
    installId: phone.installId
  };
}

async function rollbackLive(snap) {
  for (const [key, value] of Object.entries(snap.data || {})) {
    if (value == null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  }
  if (snap.identity) {
    try { await peerVault().adoptImported(snap.identity, { replace: true }); } catch { /* keep going */ }
  }
  if (snap.history) await savePeerHistory(snap.history).catch(() => {});
  if (snap.online) await onlineVault.save(snap.online).catch(() => {});
  else await onlineVault.clear().catch(() => {});
  if (snap.profile && snap.installId) {
    await companion.setSecret(`profile.v1.${snap.installId}`, JSON.stringify(snap.profile)).catch(() => {});
  }
  await reloadOnlineFromVault();
}

export async function restoreLiveBackup(file, passphrase, options = {}) {
  const phone = await livePhone();
  const snap = await snapshotLive(phone);
  const result = await restorePhoneBackup(phone, file, passphrase, options);
  if (!result.ok) return result;
  try {
    if (options.failAfterWrite) throw new Error("forced restore failure");
    if (phone.profile && phone.installId) {
      await companion.setSecret(`profile.v1.${phone.installId}`, JSON.stringify(phone.profile));
    }
    if (result.replacedIdentity && phone.identity) {
      const vault = peerVault();
      const adopted = await vault.adoptImported(phone.identity, { replace: true });
      if (!adopted.ok) throw new Error(adopted.reason || "identity");
    }
    if (phone.history) await savePeerHistory(phone.history);
    if (phone.online) {
      await onlineVault.save(phone.online);
      await reloadOnlineFromVault();
    } else if (result.replacedIdentity) {
      await restartOnlineAfterIdentityChange({ clear: true });
    }
    return result;
  } catch (err) {
    await rollbackLive(snap);
    return { ok: false, reason: "Restore failed. Nothing on this phone was changed." };
  }
}
