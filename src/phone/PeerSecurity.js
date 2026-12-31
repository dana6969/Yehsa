import React, { useEffect, useState } from "react";
import { Switch, Text, TextInput, View } from "react-native";
import { publicCard } from "../../symbolic/peer_chat.js";
import { safetyNumber } from "../../symbolic/online/safety.js";
import {
  exportPeerBackup,
  importPeerBackup,
  loadOrCreateIdentity,
  readChatUnlock,
  resetPeerIdentity,
  setChatUnlock
} from "./mesh_keys.js";
import { parseBackupJson, pickUtf8File, readClipboardText, writeAndShareFile } from "./file_share.js";
import { restartOnline } from "./online_link.js";
import { onlineVault } from "./sealed_stores.js";
import { Action, Quiet, colors } from "./ui.js";

const REPLACE_NOTE = "This backup has a different chat identity than the one currently on this phone. Tap again to replace it and clear old local peer chats, or Cancel to keep this phone's identity.";

export default function PeerSecurity() {
  const [fingerprint, setFingerprint] = useState("");
  const [demo, setDemo] = useState(false);
  const [auth, setAuth] = useState(false);
  const [resetOffer, setResetOffer] = useState(false);
  const [exportOffer, setExportOffer] = useState(false);
  const [importOffer, setImportOffer] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [backupText, setBackupText] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const replace = confirmation?.text === backupText && confirmation?.passphrase === passphrase;
  function clearBackup() {
    setConfirmation(null);
    setPassphrase("");
    setBackupText("");
    setNote("");
  }
  const [note, setNote] = useState("");

  useEffect(() => {
    loadOrCreateIdentity().then((result) => {
      if (result.foreign || !result.identity) {
        setNote(result.message || "This copy can't open the original owner's chats");
        return;
      }
      // R15: the same v2 scheme as People (both keys). It identifies this phone only; it is not a pairing number.
      setFingerprint(safetyNumber(publicCard(result.identity), publicCard(result.identity)));
      setDemo(result.demo === true);
    }).catch(() => setNote("The key could not be read."));
    readChatUnlock().then(setAuth).catch(() => {});
  }, []);

  async function toggleAuth(value) {
    const result = await setChatUnlock(value);
    if (result?.demo) {
      setNote(result.reason);
      return;
    }
    setAuth(value === true);
  }

  async function afterIdentityChange() {
    try { await onlineVault.clear(); } catch { /* a missing online store is already empty */ }
    restartOnline();
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.ink, fontSize: 18, fontWeight: "600" }}>Chat keys</Text>
      <Quiet>Keys stay on this phone. A lost phone is a new identity.</Quiet>
      {demo ? <Quiet>This web preview is a demo identity only.</Quiet> : null}
      <Text accessibilityLabel="Your key fingerprint" style={{ color: colors.brass, letterSpacing: 1 }}>{fingerprint}</Text>
      <Quiet>This is your own key fingerprint. It does not pair phones: pair in People, Pair, and compare the number shown under the contact's name.</Quiet>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: colors.ink }}>Unlock chat with PIN or biometrics</Text>
        <Switch accessibilityLabel="Unlock chat with PIN or biometrics" value={auth} onValueChange={toggleAuth} />
      </View>
      <Action label="Export backup" tone="quiet" onPress={() => { clearBackup(); setExportOffer(true); setImportOffer(false); setResetOffer(false); }} />
      <Action label="Import backup" tone="quiet" onPress={() => { clearBackup(); setImportOffer(true); setExportOffer(false); setResetOffer(false); }} />
      <Action label="Reset identity" tone="clay" onPress={() => { clearBackup(); setResetOffer(true); setExportOffer(false); setImportOffer(false); }} />
      {resetOffer ? (
        <View style={{ gap: 8 }}>
          <Quiet>This deletes your keys and chat history. Contacts must re-verify you.</Quiet>
          <Action label="Approve reset" onPress={async () => {
            const result = await resetPeerIdentity({ approved: true });
            setResetOffer(false);
            setNote(result.warning || result.reason);
            const next = await loadOrCreateIdentity();
            if (next.identity) setFingerprint(safetyNumber(publicCard(next.identity), publicCard(next.identity)));
            if (result.ok) await afterIdentityChange();
          }} />
          <Action label="Decline" tone="clay" onPress={() => setResetOffer(false)} />
        </View>
      ) : null}
      {exportOffer ? (
        <View style={{ gap: 8 }}>
          <TextInput accessibilityLabel="Backup passphrase" value={passphrase} onChangeText={value => { setConfirmation(null); setPassphrase(value); }} placeholder="Passphrase" placeholderTextColor={colors.muted} secureTextEntry autoCapitalize="none" autoCorrect={false} style={fieldStyle()} />
          <Action label="Approve export" onPress={async () => {
            const result = await exportPeerBackup(passphrase);
            if (!result?.ok) {
              setNote(result?.reason || "Nothing was exported.");
              return;
            }
            const text = JSON.stringify(result.file);
            const shared = await writeAndShareFile("yehsa-peer-backup.json", text, { dialogTitle: "Yehsa chat key backup" });
            if (!shared.ok) {
              setNote(shared.reason || "Nothing was exported.");
              return;
            }
            setExportOffer(false);
            setPassphrase("");
            setNote("The backup was handed to you. Yehsa did not upload it.");
          }} />
          <Action label="Decline" tone="clay" onPress={() => { clearBackup(); setExportOffer(false); }} />
        </View>
      ) : null}
      {importOffer ? (
        <View style={{ gap: 8 }}>
          <Action label="Pick backup file" tone="quiet" onPress={async () => {
            const picked = await pickUtf8File();
            if (picked.canceled) return;
            if (!picked.ok) { setNote(picked.reason || "That file could not be read."); return; }
            setConfirmation(null);
            setBackupText(picked.text);
            setNote("Backup file loaded. Enter the passphrase, then check the backup.");
          }} />
          <Action label="Paste backup" tone="quiet" onPress={async () => {
            const clip = await readClipboardText();
            if (!clip.ok) { setNote(clip.reason); return; }
            setConfirmation(null);
            setBackupText(clip.text);
          }} />
          <TextInput
            accessibilityLabel="Backup file"
            value={backupText}
            onChangeText={value => { setConfirmation(null); setBackupText(value); }}
            placeholder="Paste the backup"
            placeholderTextColor={colors.muted}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            style={[fieldStyle(), { minHeight: 96, textAlignVertical: "top" }]}
          />
          <TextInput accessibilityLabel="Import passphrase" value={passphrase} onChangeText={value => { setConfirmation(null); setPassphrase(value); }} placeholder="Passphrase" placeholderTextColor={colors.muted} secureTextEntry autoCapitalize="none" autoCorrect={false} style={fieldStyle()} />
          <Quiet>A key backup restores your identity only. Keep the backup and passphrase private. A contact’s safety number verifies the pairing.</Quiet>
          {replace ? <Quiet>{REPLACE_NOTE}</Quiet> : null}
          <Action label={replace ? "Replace identity and delete local peer chats" : "Check backup"} onPress={async () => {
            let file;
            try { file = parseBackupJson(backupText); } catch { setNote("That file is not a Yehsa key backup."); return; }
            let result;
            try {
              result = await importPeerBackup(file, passphrase, { approved: true, replace });
            } catch {
              setConfirmation(null);
              setNote("Could not complete the key check or import. Check your identity before trying again.");
              return;
            }
            setConfirmation(result.needsConfirmation ? { text: backupText, passphrase } : null);
            if (result.needsConfirmation) { setNote(REPLACE_NOTE); return; }
            setNote(result.warning || result.reason);
            if (result.ok) {
              setFingerprint(safetyNumber(publicCard(result.identity), publicCard(result.identity)));
              if (!result.unchanged) await afterIdentityChange();
              setImportOffer(false);
              setBackupText("");
              setPassphrase("");
            }
          }} />
          <Action label="Cancel" tone="clay" onPress={() => { clearBackup(); setImportOffer(false); }} />
        </View>
      ) : null}
      {note ? <Quiet>{note}</Quiet> : null}
    </View>
  );
}

const fieldStyle = () => ({ minHeight: 48, color: colors.ink, backgroundColor: colors.field, borderRadius: 12, paddingHorizontal: 12 });
