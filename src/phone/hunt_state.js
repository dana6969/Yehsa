// One small shared store for hunting mode: the barometer log, saved weather, wind entry,
// ballistics numbers, kit, and the private data (sightings, family card, party, stands).
// Private data is sealed with a key held in the phone's secure store before it is written.
// Everything stays on this phone.

import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import "./install_prng.js";
import { open as openBox, seal } from "../../symbolic/hunt/secure_box.js";
import { resolveHuntKey } from "../../symbolic/hunt/hunt_key.js";
import { emptyLog as emptyBaro } from "../../symbolic/hunt/baro.js";
import { emptyLog as emptySightings } from "../../symbolic/hunt/sightings.js";
import { emptyKit, emptyFamily } from "../../symbolic/hunt/kit.js";
import { emptyRoster } from "../../symbolic/hunt/party.js";
import { emptyTrails } from "../../symbolic/hunt/blood_trail.js";

const SEALED = new Set(["sightings", "family", "roster", "spots", "trails"]);

export const DEFAULTS = {
  baro: emptyBaro(),
  baroOn: false,
  saved: null,
  wxNotes: [],
  wind: { fromPoint: "", speedClass: "light", swirling: false, source: "manual" },
  manual: { tempF: "", precip: "", windMph: "" },
  ballistics: { preset: "308", grains: "150", bc: "0.294", fps: "2820", sightIn: "1.5", zeroYd: "100", windMph: "10", windClock: "3", tempF: "", altitudeFt: "" },
  legal: { state: "", species: "deer" },
  huntPressure: "normal",
  rutPeak: "",
  kit: emptyKit(),
  sightings: emptySightings(),
  family: emptyFamily(),
  roster: emptyRoster(),
  spots: { stands: [], avoid: [] },
  trails: emptyTrails()
};

let state = { ...DEFAULTS, loaded: false };
let loading = null;
const listeners = new Set();

// R15: the sealing key comes from symbolic/hunt/hunt_key.js. It is never written to AsyncStorage,
// and a secure-store read error never makes a new key (see that file).
let keyInfo = null;
let keyLoading = null;

async function keyState() {
  if (keyInfo && keyInfo.status !== "store-error") return keyInfo;
  if (keyLoading) return keyLoading;
  keyLoading = resolveHuntKey({
    secure: {
      get: (name) => SecureStore.getItemAsync(name, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
      set: (name, value) => SecureStore.setItemAsync(name, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY })
    },
    plain: {
      get: (name) => AsyncStorage.getItem(name),
      remove: (name) => AsyncStorage.removeItem(name)
    }
  }).then((info) => {
    keyInfo = info;
    keyLoading = null;
    if (info.status !== "ok") {
      state = { ...state, keyStatus: info.status };
      listeners.forEach((listener) => listener(state));
    }
    return info;
  }, () => {
    keyLoading = null;
    return { key: null, persist: false, status: "store-error", legacy: null };
  });
  return keyLoading;
}

export function huntKeyStatus() {
  return keyInfo?.status || "ok";
}

// Names whose sealed copy on disk could not be opened. They are never written over this session,
// so a temporary key problem cannot replace real saved data with an empty default.
const unreadable = new Set();

async function readOne(name) {
  const raw = await AsyncStorage.getItem(`yehsa.hunt.${name}`).catch(() => null);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (!SEALED.has(name)) return parsed;
    const info = await keyState();
    if (!info.key) {
      unreadable.add(name);
      return undefined;
    }
    let value = openBox(parsed, info.key);
    if ((value === null || value === undefined) && info.legacy) {
      value = openBox(parsed, info.legacy);
      // Re-seal with the secure key so the old key is no longer needed for this item.
      if (value !== null && value !== undefined && info.persist) {
        await AsyncStorage.setItem(`yehsa.hunt.${name}`, JSON.stringify(seal(value, info.key))).catch(() => {});
      }
    }
    if (value === null || value === undefined) {
      // No key we hold opens it. Keep the sealed copy aside (never deleted) so new entries can be saved.
      const aside = `yehsa.hunt.${name}.unopened.v1`;
      const kept = await AsyncStorage.getItem(aside).catch(() => null);
      if (!kept) await AsyncStorage.setItem(aside, raw).catch(() => {});
      return undefined;
    }
    unreadable.delete(name);
    return value;
  } catch {
    return undefined;
  }
}

async function writeOne(name, value) {
  if (!SEALED.has(name)) {
    await AsyncStorage.setItem(`yehsa.hunt.${name}`, JSON.stringify(value)).catch(() => {});
    return;
  }
  const info = await keyState();
  // No key, a key that cannot be saved securely, or saved data we could not open: keep it in memory only.
  if (!info.key || !info.persist || unreadable.has(name)) return;
  await AsyncStorage.setItem(`yehsa.hunt.${name}`, JSON.stringify(seal(value, info.key))).catch(() => {});
}

export function loadHunt() {
  if (loading) return loading;
  loading = (async () => {
    const next = { ...state };
    for (const name of Object.keys(DEFAULTS)) {
      const value = await readOne(name);
      if (value !== undefined && value !== null) next[name] = value;
    }
    state = { ...next, loaded: true };
    listeners.forEach((listener) => listener(state));
    return state;
  })();
  return loading;
}

export function getHunt() {
  return state;
}

export function setHunt(name, value) {
  const resolved = typeof value === "function" ? value(state[name]) : value;
  state = { ...state, [name]: resolved };
  listeners.forEach((listener) => listener(state));
  writeOne(name, resolved);
  return resolved;
}

export function useHunt() {
  const [snapshot, setSnapshot] = useState(state);
  useEffect(() => {
    listeners.add(setSnapshot);
    loadHunt();
    setSnapshot(state);
    return () => { listeners.delete(setSnapshot); };
  }, []);
  return snapshot;
}
