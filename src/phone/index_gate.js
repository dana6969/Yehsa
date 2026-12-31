// The phone's one indexing gate (symbolic/docs/index_gate.js): when background meaning indexing may
// run. R16 ran every pending meaning index at launch, flat out, which made the whole app lag. Now:
//   - nothing indexes while you touch the screen or the keyboard is open (it waits until you've
//     been idle a few seconds), or while Yehsa is in the background,
//   - by default it runs only on the charger, or for a book you asked for (opened, added, Build,
//     Re-index); Library lets you pick "whenever idle" or "only when I ask", and pause it,
//   - each batch is followed by a rest at least twice as long.
// The choice is kept under yehsa.index.policy.v1 (a new key; nothing else is moved).
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createIndexGate, DEFAULT_INDEX_POLICY, INDEX_POLICIES } from "../../symbolic/docs/index_gate.js";
import { onKeyboardChange } from "./keyboard_inset.js";

export const INDEX_POLICY_KEY = "yehsa.index.policy.v1";
export const INDEX_PAUSED_KEY = "yehsa.index.paused.v1";

export const indexGate = createIndexGate({ policy: DEFAULT_INDEX_POLICY });

let wired = false;

/** Start listening for app state, keyboard and charger. Called once by the app shell. */
export function wireIndexGate() {
  if (wired) return;
  wired = true;
  // Launch counts as use: nothing indexes in the first seconds after opening.
  indexGate.noteInteraction();
  indexGate.setActive(AppState.currentState == null || AppState.currentState === "active");
  AppState.addEventListener("change", (next) => {
    indexGate.setActive(next === "active");
    if (next === "active") indexGate.noteInteraction();
  });
  try {
    onKeyboardChange((kb) => indexGate.setInteracting(kb?.open === true));
  } catch {
    // No keyboard events here; touches still count.
  }
  AsyncStorage.multiGet([INDEX_POLICY_KEY, INDEX_PAUSED_KEY]).then((pairs) => {
    const map = Object.fromEntries(pairs || []);
    if (INDEX_POLICIES.includes(map[INDEX_POLICY_KEY])) indexGate.setPolicy(map[INDEX_POLICY_KEY]);
    if (map[INDEX_PAUSED_KEY] === "1") indexGate.pause();
  }).catch(() => {});
  try {
    // eslint-disable-next-line global-require
    const Battery = require("expo-battery");
    const charging = (s) => s === Battery.BatteryState.CHARGING || s === Battery.BatteryState.FULL;
    Battery.getBatteryStateAsync().then((s) => indexGate.setCharging(charging(s))).catch(() => {});
    Battery.addBatteryStateListener(({ batteryState }) => indexGate.setCharging(charging(batteryState)));
  } catch {
    // No battery module: the "charging" choice then means "only when asked" (default "idle" is unaffected).
  }
}

/** Any touch on the app: indexing steps aside until you've been idle a few seconds. */
export function noteInteraction() {
  indexGate.noteInteraction();
}

export function setIndexPolicy(policy) {
  if (!INDEX_POLICIES.includes(policy)) return;
  indexGate.setPolicy(policy);
  AsyncStorage.setItem(INDEX_POLICY_KEY, policy).catch(() => {});
}

export function setIndexPaused(paused) {
  if (paused) indexGate.pause();
  else indexGate.resume();
  AsyncStorage.setItem(INDEX_PAUSED_KEY, paused ? "1" : "0").catch(() => {});
}

export function useIndexGate() {
  const [snap, setSnap] = useState(indexGate.status());
  useEffect(() => {
    setSnap(indexGate.status());
    return indexGate.subscribe(setSnap);
  }, []);
  return snap;
}
