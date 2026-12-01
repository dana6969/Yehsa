// Settings > Intelligence & Learning > "Reasoning across books (experimental)": the switch for Yehsa's
// offline reasoning layer (symbolic/reason). Off by default. Off: Ask takes exactly the routes it had
// before reasoning (section lookups, side-by-side compare, book, named document, core answer) and the
// "not enough evidence" probe never runs. On: questions across books are answered in conservative mode
// (numbered quotes, a verdict line only when a high-precision rule gives one). Offline either way.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const REASONING_SETTING_KEY = "yehsa.ask.reasoning-across-books.v1";
export const REASONING_SETTING_LABEL = "Reasoning across books (experimental)";

let on = false;
let loaded = false;
const listeners = new Set();

function emit() {
  for (const fn of listeners) fn(on);
}

export function loadReasoningSetting() {
  if (loaded) return Promise.resolve(on);
  return AsyncStorage.getItem(REASONING_SETTING_KEY)
    .then((raw) => { on = raw === "on"; loaded = true; emit(); return on; })
    .catch(() => { loaded = true; return on; });
}

export function reasoningAcrossBooksOn() {
  return on;
}

export function setReasoningAcrossBooksOn(value) {
  on = value === true;
  loaded = true;
  emit();
  return AsyncStorage.setItem(REASONING_SETTING_KEY, on ? "on" : "off").catch(() => {});
}

export function useReasoningSetting() {
  const [value, setValue] = useState(on);
  useEffect(() => {
    listeners.add(setValue);
    loadReasoningSetting().then(setValue);
    return () => listeners.delete(setValue);
  }, []);
  return [value, setReasoningAcrossBooksOn];
}
