// Imported books storage for web and tests (AsyncStorage). The phone uses book_store.native.js.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "yehsa.imported.books.v1";

export async function readImportedFile() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw == null || raw === "") return { status: "empty", raw: null };
    return { status: "ok", raw };
  } catch {
    return { status: "error", raw: null, reason: "The imported-books file could not be read. It was left untouched." };
  }
}

export async function readImportedRaw() {
  const got = await readImportedFile();
  return got.status === "ok" ? got.raw : null;
}

export async function writeImportedRaw(text) {
  await AsyncStorage.setItem(KEY, text);
}

const MEANING_KEY = "yehsa.imported.meaning.v1";

export async function readImportedMeaningFile() {
  try {
    const raw = await AsyncStorage.getItem(MEANING_KEY);
    if (raw == null || raw === "") return { status: "empty", raw: null };
    return { status: "ok", raw };
  } catch {
    return { status: "error", raw: null, reason: "The imported meaning-index file could not be read. It was left untouched." };
  }
}

export async function writeImportedMeaningRaw(text) {
  await AsyncStorage.setItem(MEANING_KEY, text);
}
