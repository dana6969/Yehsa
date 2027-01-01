import React, { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { Action, Quiet, ScreenHeader, colors, themedStyles } from "./ui.js";
import { searchLearned } from "../../symbolic/learned_notes.js";
import { offlineAnswer } from "../../symbolic/offline_chat.js";
import * as pack from "./offline_pack.js";

export default function OfflineChat({ store, onBack, backLabel, runtime = pack }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("Checking storage…");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    runtime.installed().then(setReady).catch(() => setNotice("Cannot check storage.")).finally(() => setBusy(""));
    return () => runtime.cancel();
  }, [runtime]);
  const notes = searchLearned(store, query).filter(n => !n.hidden);
  const note = notes.find(n => n.id === selected);
  async function changePack() {
    if (ready && !confirm) { setConfirm(true); return; }
    setBusy(ready ? "Removing model…" : "Downloading and checking the model…");
    setNotice("");
    try {
      if (ready) await runtime.remove();
      else await runtime.install();
      setReady(await runtime.installed());
    } catch {
      setNotice(ready ? "Could not remove the model." : "Could not install. Check your connection and free up at least 140 MB, then try again.");
    } finally { setBusy(""); setConfirm(false); }
  }
  async function ask() {
    setBusy("Answering on this device…");
    setAnswer(null);
    setNotice("");
    try {
      setAnswer(await offlineAnswer(question, note?.text || note?.title, runtime.generate));
    } catch (error) {
      if (error.message === "length" || question.length > 2000) setNotice("Shorten your question or select a shorter note.");
      else if (error.message === "cancelled") setNotice("Stopped.");
      else if (error.message === "missing") setNotice("No built-in answer. You can still read your notes or install the optional model.");
      else setNotice(ready ? "No answer. Try a shorter question or note, or reinstall the model. Nothing was sent." :
        "No built-in answer. You can still read your notes or install the optional model.");
    } finally { setBusy(""); }
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      <ScreenHeader title="Offline chat" onBack={onBack} backLabel={backLabel} />
      <Quiet>Only this question and the note you select go to the local model. Each question starts fresh. Leaving clears this conversation.</Quiet>
      <Quiet>Without a model you can read notes, calculate, check the time, and follow simple rules. For books and documents, open Library.</Quiet>
      {runtime.supported ? <>
        <Quiet>{ready ? "SmolLM2 is on this phone. No internet needed." : "Optional one-time download from Hugging Face. SmolLM2 135M, about 106 MB. Install before going offline."}</Quiet>
        <Action tone={ready ? "quiet" : "brass"} disabled={!!busy} label={ready ? (confirm ? "Confirm removal of model only" : "Remove offline model") : "Download offline model"} onPress={changePack} />
        {confirm && <Action label="Keep model" onPress={() => setConfirm(false)} />}
      </> : <Quiet>The model needs the native phone app.</Quiet>}
      <Text accessibilityRole="header" style={styles.title}>Your saved notes</Text>
      <TextInput accessibilityLabel="Find a saved note" editable={!busy} style={styles.input} placeholder="Find a saved note" placeholderTextColor={colors.muted}
        value={query} onChangeText={value => { setQuery(value); setSelected(null); setAnswer(null); }} />
      {notes.length > 5 && <Quiet>Showing five matches. Search to narrow the list.</Quiet>}
      {!notes.length && <Quiet>No matching saved notes.</Quiet>}
      {notes.slice(0, 5).map(n => <View key={n.id}>
        <Action tone="quiet" disabled={!!busy} label={(n === note ? "Unselect " : "Use note — ") + n.title}
          onPress={() => { setSelected(n === note ? null : n.id); setAnswer(null); }} />
        {n === note && <Text selectable style={styles.body}>{n.text}</Text>}
      </View>)}
      <TextInput accessibilityLabel="Offline question" value={question} editable={!busy} multiline autoCorrect={false}
        style={styles.input} placeholder="Ask offline" placeholderTextColor={colors.muted} onChangeText={value => { setQuestion(value); setAnswer(null); }} />
      <Action label="Ask offline" disabled={!!busy || !question.trim()} onPress={ask} />
      {busy.startsWith("Answering") && <Action tone="quiet" label="Stop" onPress={runtime.cancel} />}
      <Text accessibilityLiveRegion="polite" style={styles.body}>{busy || notice || answer?.source || ""}</Text>
      {answer && <Text selectable style={styles.body}>{answer.text}</Text>}
      <Quiet>Small models can make mistakes. Check the original note. For emergencies, use SOS.</Quiet>
    </ScrollView>
  );
}

const styles = themedStyles(c => ({
  page: { padding: 20, paddingBottom: 160, gap: 12 },
  title: { color: c.ink, fontSize: 18, fontWeight: "600" },
  body: { color: c.ink, fontSize: 16 },
  input: { color: c.ink, minHeight: 52, padding: 12, backgroundColor: c.surface, borderRadius: 12 }
}));
