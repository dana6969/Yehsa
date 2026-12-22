// Private keys live in expo-secure-store. On Android that is an Android Keystore AES key.
// WHEN_UNLOCKED_THIS_DEVICE_ONLY is the iOS accessibility. The same options object is passed
// on Android. requireAuthentication maps to setUserAuthenticationRequired when the toggle is on.
// The chat history key is a separate SecureStore item. The ciphertext is not a secret slot.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { CLONE_MESSAGE, createPeerVault, secureStoreOptions } from "../../symbolic/peer_vault.js";
import { secureKeyFor } from "../../symbolic/peer_secret_names.js";

function nativeOptions(options) {
  return {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    requireAuthentication: options?.requireAuthentication === true,
    keychainService: options?.keychainService || "yehsa.peer",
    authenticationPrompt: options?.authenticationPrompt || "Unlock Yehsa chat"
  };
}

const adapter = {
  async getSecret(name) {
    const flag = name === "authFlag" ? false : (await SecureStore.getItemAsync(secureKeyFor("authFlag"), nativeOptions(secureStoreOptions(false)))) === "1";
    const options = nativeOptions(secureStoreOptions(name === "authFlag" ? false : flag));
    return SecureStore.getItemAsync(secureKeyFor(name), options);
  },
  async setSecret(name, value, options) {
    await SecureStore.setItemAsync(secureKeyFor(name), value, nativeOptions(options));
  },
  async deleteSecret(name) {
    const flag = (await SecureStore.getItemAsync(secureKeyFor("authFlag"), nativeOptions(secureStoreOptions(false)))) === "1";
    await SecureStore.deleteItemAsync(secureKeyFor(name), nativeOptions(secureStoreOptions(name === "authFlag" ? false : flag)));
  },
  async getData(name) {
    const raw = await AsyncStorage.getItem(`yehsa.peer.data.${name}`);
    return raw ? JSON.parse(raw) : null;
  },
  async setData(name, value) {
    await AsyncStorage.setItem(`yehsa.peer.data.${name}`, JSON.stringify(value));
  },
  async deleteData(name) {
    await AsyncStorage.removeItem(`yehsa.peer.data.${name}`);
  }
};

const vault = createPeerVault(adapter);
let session = null;

export function peerVault() {
  return vault;
}

export async function loadOrCreateIdentity() {
  // No cached result: a failed open is never remembered (the next call tries again), and a key
  // replaced through src/phone/identity.js is seen at once. The vault shares one open between callers.
  const loaded = await vault.openSession();
  if (loaded.foreign) {
    return { foreign: true, identity: null, persisted: false, demo: false, created: false, message: loaded.message || CLONE_MESSAGE };
  }
  return { identity: loaded.identity, foreign: false, persisted: true, demo: false, created: loaded.created, message: null };
}

export async function approveFreshIdentity() {
  const result = await vault.replaceForeign({ approved: true });
  if (result.ok) session = Promise.resolve({ identity: result.identity, foreign: false, created: true });
  return result;
}

export async function savePeerSecret(identity) {
  await vault.saveIdentity(identity);
  session = Promise.resolve({ identity, created: false });
  return { ok: true };
}

export async function readPeerSecret() {
  const identity = await vault.loadIdentity();
  return identity ? JSON.stringify(identity) : null;
}

export async function readChatUnlock() {
  return vault.deviceAuth();
}

export async function setChatUnlock(requireAuthentication) {
  session = null;
  return vault.setDeviceAuth(requireAuthentication === true);
}

export async function resetPeerIdentity({ approved } = {}) {
  const result = await vault.reset({ approved });
  if (result.ok) session = null;
  return result;
}

export async function savePeerHistory(record) {
  return vault.saveHistory(record);
}

export async function loadPeerHistory() {
  return vault.loadHistory();
}

export async function exportPeerBackup(passphrase) {
  let identity;
  try {
    identity = await vault.loadIdentity();
  } catch (err) {
    if (err?.code === "unwrap-failed") return { ok: false, reason: "This phone cannot open the stored key. Import a backup to replace it." };
    throw err;
  }
  if (!identity) return { ok: false, reason: "No key is stored yet." };
  return vault.exportBackup(identity, passphrase);
}

export async function importPeerBackup(file, passphrase, { approved, replace = false } = {}) {
  const opened = vault.importBackup(file, passphrase, { approved });
  if (!opened.ok) return opened;
  let result;
  try {
    result = await vault.adoptImported(opened.identity, { replace });
  } catch (err) {
    if (err?.code === "unwrap-failed" && replace === true) {
      result = await vault.adoptImported(opened.identity, { replace: true });
    } else if (err?.code === "unwrap-failed") {
      return { ok: false, needsConfirmation: true, identity: null };
    } else {
      throw err;
    }
  }
  if (!result.ok) return result;
  if (result.unchanged) return { ...result, warning: "This phone already has this identity. Your keys and chats are unchanged." };
  session = Promise.resolve({ identity: opened.identity, created: false });
  return { ...opened, ...result, identity: opened.identity };
}
