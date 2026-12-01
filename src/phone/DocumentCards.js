// Documents on screen: the search results card in Ask (title, site, size, date, link, Download).
// Managing downloaded documents (read, rename, delete, re-index, index status) lives in Field >
// Library (LibraryScreen.js). Reading opens the full reader (ReaderScreen.js).
// Document text is shown as plain text only. Nothing in a document is run, rendered as HTML, or
// followed; links open only when the person taps them.

import React, { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Action, Quiet, colors, themedStyles } from "./ui.js";
import { documents } from "./documents.js";
import { openReader } from "./reader_store.js";

function stepText(step, title) {
  if (!step) return null;
  if (step.phase === "download") return `Downloading "${title}"...`;
  if (step.phase === "read") return step.total ? `Reading page ${step.done} of ${step.total}...` : "Reading it on this phone...";
  if (step.phase === "saved") return "Saved. Building the meaning index in the background...";
  return null;
}

function candidates(found) {
  return found?.candidates?.length || 0;
}

/** Under "find the ... PDF": the candidates, each with its link and a Download button. */
export function DocumentResults({ found, onSaved }) {
  const [busy, setBusy] = useState(null);
  const [step, setStep] = useState(null);
  const [done, setDone] = useState({});
  const [msg, setMsg] = useState(null);
  if (!found?.candidates?.length) return null;

  async function get(candidate) {
    setBusy(candidate.id);
    setMsg(null);
    const result = await documents.download(candidate, { onStep: setStep }).catch(() => ({ ok: false, reason: "Something went wrong reading that file. Nothing was kept." }));
    setBusy(null);
    setStep(null);
    if (!result.ok) {
      setMsg(candidates(found) > 1 ? `${result.reason} You can try another link above.` : result.reason);
      return;
    }
    const meta = result.meta;
    const line = result.already
      ? `"${meta.title}" is already on this phone.`
      : `Saved "${meta.title}" on this phone: ${meta.pageCount} ${meta.pageKind === "page" ? "pages" : "parts"}, sealed. Ask me about it any time, even offline. It's in Field, Library.`;
    setDone((prev) => ({ ...prev, [candidate.id]: { line, id: meta.id } }));
    onSaved?.(line, meta);
  }

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>Documents I found. Nothing downloads until you tap one.</Text>
      {found.candidates.map((c) => (
        <View key={c.id} style={styles.item}>
          <Text style={styles.title}>{c.title}</Text>
          {c.matchLabel ? <Text style={styles.meta}>{c.matchLabel}</Text> : null}
          <Text style={styles.meta}>{c.line}</Text>
          {c.pageUrl ? <Quiet>File from the catalog page {c.pageUrl}</Quiet> : null}
          <Pressable accessibilityRole="link" accessibilityLabel={`Open link to ${c.site}`} onPress={() => Linking.openURL(c.url).catch(() => {})}>
            <Text style={styles.link} numberOfLines={2}>{c.url}</Text>
          </Pressable>
          {done[c.id] ? (
            <View style={styles.row}>
              <Quiet live>{done[c.id].line}</Quiet>
              <Action label="Read it" tone="quiet" onPress={() => openReader(`doc:${done[c.id].id}`)} />
            </View>
          ) : c.downloadable === false ? (
            <View style={styles.row}>
              <Action label="Open in browser" tone="quiet" onPress={() => Linking.openURL(c.url).catch(() => {})} accessibilityHint="This is a library web page, not a file. It opens in your browser; nothing is saved." />
            </View>
          ) : c.tooBig ? (
            <Quiet>Over 50 MB, so I won't download it.</Quiet>
          ) : (
            <View style={styles.row}>
              <Action label={busy === c.id ? "Working..." : "Download"} disabled={busy != null} onPress={() => get(c)} accessibilityHint="Downloads this document, reads it on the phone, and keeps its text sealed so Ask can answer from it offline." />
            </View>
          )}
          {busy === c.id && step ? <Quiet live>{stepText(step, c.title)}</Quiet> : null}
        </View>
      ))}
      {msg ? <Quiet live>{msg}</Quiet> : null}
      {found.disclosure ? <Text style={styles.meta}>{found.disclosure}</Text> : null}
    </View>
  );
}

const styles = themedStyles((c) => ({
  card: { backgroundColor: c.surface, borderRadius: 16, borderWidth: 2, borderColor: c.lineStrong, padding: 14, gap: 8 },
  item: { gap: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.lineStrong },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  kicker: { color: c.brassText, fontSize: 13, fontWeight: "700" },
  title: { color: c.ink, fontSize: 16, fontWeight: "600" },
  meta: { color: c.muted, fontSize: 13, lineHeight: 18 },
  link: { color: c.brassText, fontSize: 13, lineHeight: 18, minHeight: 32 }
}));
