// Phone storage adapter for the full backup. Reads and writes the same keys the app uses.
// Hunt and peer/online secrets are opened with this phone's keys, packed into the passphrase
// envelope, then re-sealed with the target phone's keys. Install IDs stay on the target phone.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { collectPayload, restorePhoneBackup, previewPhoneBackup, sealFullBackup } from "../../symbolic/full_backup.js";
import { keyFromText, keyToText } from "../../symbolic/hunt/secure_box.js";
import { KEY_NAME } from "../../symbolic/hunt/hunt_key.js";
import { profileOf } from "../../symbolic/converse/profile.js";
import { createAdapter } from "./secure_adapter";
import { peerVault, loadPeerHistory, savePeerHistory } from "./mesh_keys.js";
import { onlineVault } from "./sealed_stores.js";
import { restartOnlineAfterIdentityChange } from "./online_link.js";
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

export async function restoreLiveBackup(file, passphrase, options = {}) {
  const phone = await livePhone();
  const snapKeys = [];
  const before = {};
  const keys = [
    "yehsa.learned.v1", "yehsa.converse.v1", "yehsa.reader.v1", "yehsa.library.view.v1",
    "yehsa.contacts.v1", "yehsa.tripplan.v1", "yehsa.beforeyougo.ticks.v1", "yehsa.beforeyougo.packlist.v1"
  ];
  for (const key of keys) before[key] = await AsyncStorage.getItem(key);
  const identityBefore = phone.identity;
  const historyBefore = phone.history;
  const onlineBefore = phone.online;
  const profileBefore = phone.profile;
  const result = await restorePhoneBackup(phone, file, passphrase, options);
  if (!result.ok) return result;
  try {
    if (phone.profile && phone.installId) {
      await companion.setSecret(`profile.v1.${phone.installId}`, JSON.stringify(phone.profile));
    }
    if (result.replacedIdentity && phone.identity) {
      const vault = peerVault();
      const adopted = await vault.adoptImported(phone.identity, { replace: true });
      if (!adopted.ok) throw new Error(adopted.reason || "identity");
      if (phone.history) await savePeerHistory(phone.history);
      if (phone.online) await onlineVault.save(phone.online);
      await restartOnlineAfterIdentityChange();
    }
    return result;
  } catch (err) {
    for (const key of keys) {
      if (before[key] == null) await AsyncStorage.removeItem(key);
      else await AsyncStorage.setItem(key, before[key]);
    }
    if (identityBefore) {
      try { await peerVault().adoptImported(identityBefore, { replace: true }); } catch { /* keep going */ }
    }
    if (historyBefore) await savePeerHistory(historyBefore).catch(() => {});
    if (onlineBefore) await onlineVault.save(onlineBefore).catch(() => {});
    if (profileBefore && phone.installId) {
      await companion.setSecret(`profile.v1.${phone.installId}`, JSON.stringify(profileBefore)).catch(() => {});
    }
    return { ok: false, reason: "Restore failed. Nothing on this phone was changed." };
  }
}
