import React, { useState } from "react";
import { ScrollView, Switch, Text, TextInput, View } from "react-native";
import { OTHER_PHONE_NOTE, SAME_PHONE_NOTE } from "../../symbolic/full_backup.js";
import { exportLiveBackup, previewLiveBackup, restoreLiveBackup } from "./backup_phone.js";
import { parseBackupJson, pickUtf8File, readClipboardText, writeAndShareFile } from "./file_share.js";
import { Action, Quiet, ScreenHeader, colors, themedStyles } from "./ui.js";

export default function FullBackupScreen({ onBack, backLabel, onRestored }) {
  const [passphrase, setPassphrase] = useState("");
  const [includeIdentity, setIncludeIdentity] = useState(true);
  const [replaceLearned, setReplaceLearned] = useState(false);
  const [replaceMemory, setReplaceMemory] = useState(false);
  const [backupText, setBackupText] = useState("");
  const [preview, setPreview] = useState(null);
  const [origin, setOrigin] = useState(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState("");

  async function runExport() {
    setWorking(true);
    setNote("Working...");
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const packed = await exportLiveBackup(passphrase, { includeIdentity });
      if (!packed.ok) { setNote(packed.reason); return; }
      const shared = await writeAndShareFile("yehsa-full-backup.yehsa-backup.json", JSON.stringify(packed.file), { dialogTitle: "Move Yehsa to a new phone" });
      setNote(shared.ok ? "The backup was handed to you. Yehsa did not upload it." : (shared.reason || "Nothing was exported."));
    } catch {
      setNote("The backup could not be made. Nothing was uploaded.");
    } finally {
      setWorking(false);
    }
  }

  async function loadPreview() {
    setWorking(true);
    setNote("Working...");
    setConfirmReplace(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const file = parseBackupJson(backupText);
      const opened = await previewLiveBackup(file, passphrase);
      if (!opened.ok) {
        setPreview(null);
        setOrigin(null);
        setNote(opened.reason);
        return;
      }
      setPreview(opened.preview);
      setOrigin(opened.origin);
      setNote(opened.origin.message);
    } catch {
      setPreview(null);
      setOrigin(null);
      setNote("That file is not a Yehsa full backup. Nothing on this phone was changed.");
    } finally {
      setWorking(false);
    }
  }

  async function applyRestore() {
    if (!preview || !origin) { await loadPreview(); return; }
    if (!origin.samePhone && preview.includeIdentity && !confirmReplace) {
      setConfirmReplace(true);
      setNote(OTHER_PHONE_NOTE);
      return;
    }
    setWorking(true);
    setNote("Working...");
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const file = parseBackupJson(backupText);
      const result = await restoreLiveBackup(file, passphrase, {
        replaceIdentity: origin.samePhone ? false : confirmReplace,
        replaceLearned,
        replaceMemory
      });
      if (result.needsConfirmation) {
        setConfirmReplace(true);
        setNote(result.origin?.message || OTHER_PHONE_NOTE);
        return;
      }
      if (!result.ok) {
        setNote(result.reason || "Nothing on this phone was changed.");
        return;
      }
      setNote(origin.samePhone ? SAME_PHONE_NOTE : "Restore finished. Yehsa reloaded the restored data on this phone.");
      onRestored?.();
    } catch {
      setNote("Restore failed. Nothing on this phone was changed.");
    } finally {
      setWorking(false);
    }
  }

  const omitted = preview?.omitted || {};
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Move Yehsa to a new phone" lead="One passphrase-locked file. Nothing is uploaded. Map packs and downloaded books stay out of this file." onBack={onBack} backLabel={backLabel} />
      <Quiet>This file can include learned notes, conversational memory, names and style, settings, reading places, emergency contacts, trip plans, and hunt data. Chat identity is included unless you turn that off.</Quiet>
      <TextInput accessibilityLabel="Backup passphrase" value={passphrase} onChangeText={setPassphrase} placeholder="Passphrase" placeholderTextColor={colors.muted} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.input} />
      <View style={styles.row}>
        <Text style={styles.label}>Include chat identity, peer chat history, and contacts</Text>
        <Switch accessibilityLabel="Include chat identity, peer chat history, and contacts" value={includeIdentity} onValueChange={setIncludeIdentity} />
      </View>
      <Action label={working ? "Working..." : "Export backup file"} onPress={runExport} disabled={working} />
      <Text style={styles.label}>Restore</Text>
      <Action label="Pick backup file" tone="quiet" onPress={async () => {
        const picked = await pickUtf8File();
        if (picked.canceled) return;
        if (!picked.ok) { setNote(picked.reason); return; }
        setBackupText(picked.text);
        setPreview(null);
        setOrigin(null);
        setConfirmReplace(false);
      }} />
      <Action label="Paste backup" tone="quiet" onPress={async () => {
        const clip = await readClipboardText();
        if (!clip.ok) { setNote(clip.reason); return; }
        setBackupText(clip.text);
      }} />
      <TextInput accessibilityLabel="Backup file" value={backupText} onChangeText={(value) => { setBackupText(value); setPreview(null); setOrigin(null); setConfirmReplace(false); }} placeholder="Paste the backup" placeholderTextColor={colors.muted} multiline autoCapitalize="none" autoCorrect={false} style={[styles.input, { minHeight: 96 }]} />
      <View style={styles.row}>
        <Text style={styles.label}>Replace learned notes instead of merging</Text>
        <Switch accessibilityLabel="Replace learned notes instead of merging" value={replaceLearned} onValueChange={setReplaceLearned} />
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Replace conversational memory instead of merging</Text>
        <Switch accessibilityLabel="Replace conversational memory instead of merging" value={replaceMemory} onValueChange={setReplaceMemory} />
      </View>
      <Action label="Preview backup" tone="quiet" onPress={loadPreview} disabled={working} />
      {preview ? (
        <View style={{ gap: 6 }}>
          <Quiet>{`Notes ${preview.notes} · memories ${preview.memories} · contacts ${preview.contacts} · reading places ${preview.readingPositions} · hunt items ${preview.huntItems} · settings ${preview.settings}`}</Quiet>
          <Quiet>{preview.includeIdentity ? "This backup includes chat identity, peer history, and contacts." : "This backup does not include chat identity."}</Quiet>
          {origin ? <Quiet>{origin.message}</Quiet> : null}
          <Quiet>Not in this file: downloaded map packs, offline ZIM/books/DOC files. Re-download or re-import those separately.{omitted.mapPacks?.length ? ` Map packs: ${omitted.mapPacks.join(", ")}.` : ""}{omitted.books?.length ? ` Books: ${omitted.books.join(", ")}.` : ""}{omitted.documents?.length ? ` Documents: ${omitted.documents.join(", ")}.` : ""}</Quiet>
        </View>
      ) : null}
      {confirmReplace ? <Quiet>{OTHER_PHONE_NOTE} Tap again to replace this phone's temporary identity, or Cancel to keep it.</Quiet> : null}
      <Action label={confirmReplace ? "Replace identity and restore" : "Restore backup"} onPress={applyRestore} disabled={working} />
      <Action label="Cancel" tone="clay" onPress={() => { setPreview(null); setOrigin(null); setConfirmReplace(false); setBackupText(""); setNote(""); }} />
      {note ? <Quiet live>{note}</Quiet> : null}
    </ScrollView>
  );
}

const styles = themedStyles((c) => ({
  scroll: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 120, gap: 8 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.lineStrong, borderRadius: 12, padding: 12, color: c.ink, fontSize: 16 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  label: { color: c.ink, fontSize: 15, flex: 1 }
}));
