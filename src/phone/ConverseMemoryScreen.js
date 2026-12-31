import { LocalProfile } from "./LocalProfile.js";
import { copyConversation } from "../../symbolic/converse/copy.js";
// Owner view of conversational memory: inspect, correct, delete, roll back, import a lesson.
// Buttons use the shared Action control (48dp). Nothing is uploaded.
import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { correctRecord, deleteRecord, markVerified, rollbackRecord } from "../../symbolic/converse/learn.js";
import { emptyConverseState, exportConverseMemory, loadLessons } from "../../symbolic/converse/turn.js";
import { DEFAULT_LIMITS } from "../../symbolic/converse/limits.js";
import { parseBackupJson, pickUtf8File, writeAndShareFile } from "./file_share.js";
import { Action, Quiet, ScreenHeader, colors, themedStyles } from "./ui.js";

export default function ConverseMemoryScreen({ profile, state, onChange, onBack, backLabel }) {
  const memory = state || emptyConverseState();
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState("");
  const [lesson, setLesson] = useState("");
  const [note, setNote] = useState("");
  const records = (memory.memory?.records || []).filter((item) => !item.deleted);
  const edges = memory.relations?.edges || [];
  const verified = edges.filter((edge) => edge.status === "verified").length;
  const inferred = edges.filter((edge) => edge.status === "inferred").length;

  function commit(next, message) {
    onChange?.(next);
    setNote(message);
  }

  function saveCorrection() {
    if (!selected) return;
    const next = copyConversation(memory);
    const result = correctRecord(next, selected, draft);
    if (!result.ok) { setNote(result.reason); return; }
    commit(next, "Saved a new revision. The previous text is still on the record.");
  }

  function removeSelected() {
    if (!selected) return;
    const next = copyConversation(memory);
    const result = deleteRecord(next, selected);
    if (!result.ok) { setNote(result.reason); return; }
    setSelected(null);
    commit(next, "Deleted from retrieval. A tombstone remains on this phone.");
  }

  function verifySelected() {
    if (!selected) return;
    const next = copyConversation(memory);
    const result = markVerified(next, selected);
    if (!result.ok) { setNote(result.reason); return; }
    commit(next, "Marked verified by you. The earlier category stays in the revision history.");
  }

  function rollBack() {
    if (!selected) return;
    const next = copyConversation(memory);
    const result = rollbackRecord(next, selected);
    if (!result.ok) { setNote(result.reason); return; }
    setDraft(result.record.text);
    commit(next, "Restored the earlier revision.");
  }

  function importText(text) {
    const next = copyConversation(memory);
    const result = loadLessons(text, next);
    const problems = result.warnings?.length ? ` ${result.warnings.slice(0, 2).join(" ")}` : "";
    commit(next, result.applied ? `Imported ${result.applied} lesson${result.applied === 1 ? "" : "s"}.${problems}` : `Nothing imported.${problems}`);
  }

  async function exportMemory() {
    const body = exportConverseMemory(memory);
    const shared = await writeAndShareFile("yehsa-converse-memory.json", body, { dialogTitle: "Yehsa conversational memory" });
    setNote(shared.ok ? "Memory file handed to you. Yehsa did not upload it." : (shared.reason || "Nothing was exported."));
  }

  function importFile() {
    pickUtf8File({ types: ["application/json", "application/jsonl", "text/plain"] })
      .then((picked) => {
        if (picked.canceled) return;
        if (!picked.ok) { setNote(picked.reason || "That file could not be read. Nothing changed."); return; }
        try {
          parseBackupJson(picked.text);
          importText(picked.text);
        } catch {
          try { importText(picked.text); } catch { setNote("That file could not be read. Nothing changed."); }
        }
      })
      .catch(() => setNote("The file picker did not open."));
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Conversational memory" lead="What this phone stored from conversation and lessons. User statements stay marked as yours until a sourced lesson verifies them." onBack={onBack} backLabel={backLabel} />
      <LocalProfile profile={profile} styles={styles} />
      <Quiet>{`${records.length} records · ${verified} verified relations · ${inferred} inferred relations`}</Quiet>
      <Quiet>{`Limits: depth ${DEFAULT_LIMITS.depth}, ${DEFAULT_LIMITS.passes} passes, ${DEFAULT_LIMITS.timeMs} ms.`}</Quiet>
      {records.length === 0 ? <Quiet>Nothing is stored in conversational memory on this phone yet.</Quiet> : null}
      {records.slice().reverse().map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.label}>{`${item.category} · ${item.confidence}`}</Text>
          <Text style={styles.body}>{item.text}</Text>
          <Text style={styles.meta}>{`${item.provenance?.source || "no source"}${item.provenance?.locator ? `, ${item.provenance.locator}` : ""} · ${item.updatedAt || item.createdAt || ""}`}</Text>
          <Text style={styles.meta}>{`Revisions: ${(item.revisions || []).length}`}</Text>
          <Action label={selected === item.id ? "Selected" : "Select"} tone="quiet" onPress={() => { setSelected(item.id); setDraft(item.text); }} />
        </View>
      ))}
      {(memory.memory?.deleted || []).length ? <Quiet>{`Deleted tombstones: ${memory.memory.deleted.length}`}</Quiet> : null}
      <Text style={styles.label}>Correction</Text>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder="Correct the selected record"
        placeholderTextColor={colors.muted}
        style={styles.input}
        multiline
        accessibilityLabel="Correction text"
      />
      <Action label="Save correction" onPress={saveCorrection} disabled={!selected} />
      <Action label="Delete" tone="clay" onPress={removeSelected} disabled={!selected} />
      <Action label="Roll back" tone="quiet" onPress={rollBack} disabled={!selected} />
      <Action label="Mark verified" tone="quiet" onPress={verifySelected} disabled={!selected} />
      <Text style={styles.label}>Memory file</Text>
      <Action label="Export memory" tone="quiet" onPress={exportMemory} />
      <Text style={styles.label}>Lesson import</Text>
      <TextInput
        value={lesson}
        onChangeText={setLesson}
        placeholder="Paste lesson JSON or JSONL"
        placeholderTextColor={colors.muted}
        style={[styles.input, { minHeight: 96 }]}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Lesson JSON"
      />
      <Action label="Import pasted lesson" onPress={() => importText(lesson)} disabled={!lesson.trim()} />
      <Action label="Import a lesson file" tone="quiet" onPress={importFile} />
      {note ? <Quiet live>{note}</Quiet> : null}
    </ScrollView>
  );
}

const styles = themedStyles((c) => ({
  scroll: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 120, gap: 8 },
  card: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 4 },
  label: { color: c.ink, fontSize: 16, fontWeight: "600" },
  body: { color: c.ink, fontSize: 15, lineHeight: 22 },
  meta: { color: c.muted, fontSize: 13, lineHeight: 18 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.lineStrong, borderRadius: 12, padding: 12, color: c.ink, fontSize: 16 }
}));
