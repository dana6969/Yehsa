// Settings > Intelligence & Learning > "Also in your library": the individual switch for the
// verified passages Yehsa adds under an answer (src/phone/grounded_provider.js). On by default; it
// only reads books and documents already on this phone and never touches the network. Turning it off
// leaves every core answer exactly as it is and adds nothing.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const LIBRARY_PASSAGES_KEY = "yehsa.ask.library-passages.v1";

let on = true;
let loaded = false;
const listeners = new Set();

function emit() {
  for (const fn of listeners) fn(on);
}

export function loadLibraryPassagesSetting() {
  if (loaded) return Promise.resolve(on);
  return AsyncStorage.getItem(LIBRARY_PASSAGES_KEY)
    .then((raw) => { on = raw !== "off"; loaded = true; emit(); return on; })
    .catch(() => { loaded = true; return on; });
}

export function libraryPassagesOn() {
  return on;
}

export function setLibraryPassagesOn(value) {
  on = value !== false;
  loaded = true;
  emit();
  return AsyncStorage.setItem(LIBRARY_PASSAGES_KEY, on ? "on" : "off").catch(() => {});
}

export function useLibraryPassagesSetting() {
  const [value, setValue] = useState(on);
  useEffect(() => {
    listeners.add(setValue);
    loadLibraryPassagesSetting().then(setValue);
    return () => listeners.delete(setValue);
  }, []);
  return [value, setLibraryPassagesOn];
}
