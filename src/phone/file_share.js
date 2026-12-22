// Write a JSON (or text) file and hand it to the share sheet. Android backup is off, so this
// is how a person moves Yehsa data. Nothing is uploaded. Web keeps a Blob download.
// If file sharing is missing, fall back to sharing the text itself.

import { Platform, Share } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";

export function stripBackupText(text) {
  return String(text || "").replace(/^\uFEFF/, "").trim();
}

export function parseBackupJson(text) {
  return JSON.parse(stripBackupText(text));
}

export async function writeAndShareFile(filename, text, { mimeType = "application/json", dialogTitle } = {}) {
  const body = String(text ?? "");
  const name = String(filename || "yehsa-backup.json");
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const blob = new Blob([body], { type: mimeType });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    return { ok: true, via: "download" };
  }
  try {
    const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
    if (dir && typeof FileSystem.writeAsStringAsync === "function") {
      const uri = `${dir}${name}`;
      await FileSystem.writeAsStringAsync(uri, body);
      const canShare = typeof Sharing?.isAvailableAsync === "function" ? await Sharing.isAvailableAsync() : false;
      if (canShare && typeof Sharing.shareAsync === "function") {
        await Sharing.shareAsync(uri, { mimeType, dialogTitle: dialogTitle || name, UTI: "public.json" });
        return { ok: true, via: "file", uri };
      }
    }
  } catch {
    // Fall through to a text share so a missing share sheet is not a dead end.
  }
  try {
    await Share.share({ title: name, message: body });
    return { ok: true, via: "text" };
  } catch {
    return { ok: false, reason: "The share sheet did not open. Nothing was uploaded." };
  }
}

export async function pickUtf8File({ types } = {}) {
  try {
    const picked = await DocumentPicker.getDocumentAsync({
      type: types || ["application/json", "text/plain", "*/*"],
      copyToCacheDirectory: true
    });
    const asset = picked?.assets?.[0];
    if (picked?.canceled || !asset?.uri) return { ok: false, canceled: true };
    const raw = await FileSystem.readAsStringAsync(asset.uri);
    return { ok: true, text: stripBackupText(raw), uri: asset.uri, name: asset.name || "" };
  } catch {
    return { ok: false, reason: "The file picker did not open." };
  }
}

export async function readClipboardText() {
  try {
    const Clipboard = await import("expo-clipboard");
    if (typeof Clipboard.getStringAsync !== "function") return { ok: false, reason: "Clipboard is not available." };
    const text = await Clipboard.getStringAsync();
    return { ok: true, text: stripBackupText(text) };
  } catch {
    return { ok: false, reason: "Clipboard is not available." };
  }
}
