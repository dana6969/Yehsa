// Documents on screen: the search results card in Ask (title, site, size, date, link, Download).
// Managing downloaded documents (read, rename, delete, re-index, index status) lives in Field >
// Library (LibraryScreen.js). Reading opens the full reader (ReaderScreen.js).
// Document text is shown as plain text only. Nothing in a document is run, rendered as HTML, or
// followed; links open only when the person taps them.

import React, { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Action, Quiet, themedStyles } from "./ui.js";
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
  const [expanded, setExpanded] = useState(null);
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
      setMsg(candidates(found) > 1 ? `${result.reason} Try another result.` : result.reason);
      return;
    }
    const meta = result.meta;
    const line = result.already
      ? `"${meta.title}" is already on this phone.`
      : `Saved “${meta.title}” in Library. You can ask about it offline.`;
    setDone((prev) => ({ ...prev, [candidate.id]: { line, id: meta.id } }));
    onSaved?.(line, meta);
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.kicker}>{found.candidates.length === 1 ? "1 result" : `${found.candidates.length} results`}</Text>
      {found.candidates.map((c) => (
        <View key={c.id} style={styles.item}>
          <Text selectable accessibilityRole="header" style={styles.title}>{c.displayTitle || c.title}</Text>
          {c.matchLabel ? <Text style={styles.meta}>{c.matchLabel}</Text> : null}
          <Text style={styles.meta}>{c.line}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === c.id }}
            style={styles.details} onPress={() => setExpanded(expanded === c.id ? null : c.id)}>
            <Text style={styles.link}>{expanded === c.id ? "Hide links" : "Show links"}</Text>
          </Pressable>
          {expanded === c.id ? (
            <View style={styles.row}>
              {c.pageUrl ? <Text selectable style={styles.meta}>Catalog page{"\n"}{c.pageUrl}</Text> : null}
              <Text selectable style={styles.link}>{c.url}</Text>
              {c.downloadable !== false ? <Action label="Open file in browser" tone="quiet" onPress={() => Linking.openURL(c.url).catch(() => setMsg("Could not open the file. Copy the link to try again."))} /> : null}
              {c.pageUrl ? <Action label="Open catalog page" tone="quiet" onPress={() => Linking.openURL(c.pageUrl).catch(() => setMsg("Could not open the catalog page."))} /> : null}
            </View>
          ) : null}
          {done[c.id] ? (
            <View style={styles.row}>
              <Quiet live>{done[c.id].line}</Quiet>
              <Action label="Read it" tone="quiet" onPress={() => openReader(`doc:${done[c.id].id}`)} />
            </View>
          ) : c.downloadable === false ? (
            <View style={styles.row}>
              <Action label="Open in browser" tone="quiet" onPress={() => Linking.openURL(c.url).catch(() => setMsg("Could not open this link. Try copying its address."))} accessibilityHint="This is a library web page, not a file. It opens in your browser; nothing is saved." />
            </View>
          ) : c.tooBig ? (
            <Quiet>Over 50 MB, so I won't download it.</Quiet>
          ) : (
            <View style={styles.row}>
              <Action label={busy === c.id ? "Working..." : "Download"} disabled={busy != null} onPress={() => get(c)} accessibilityHint="Downloads this document, reads it on the phone, and keeps its text sealed so Ask can answer from it offline." />
            </View>
          )}
          {busy === c.id && step ? <Quiet live>{stepText(step, c.displayTitle || c.title)}</Quiet> : null}
        </View>
      ))}
      {msg ? <Quiet live>{msg}</Quiet> : null}
      {found.disclosure ? <Text style={styles.meta}>{found.disclosure}</Text> : null}
    </View>
  );
}

const styles = themedStyles((c) => ({
  card: { backgroundColor: c.surface, borderRadius: 16, borderWidth: 2, borderColor: c.lineStrong, paddingHorizontal: 10, paddingVertical: 12, gap: 8 },
  item: { gap: 8, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.lineStrong },
  row: { gap: 8 },
  kicker: { color: c.brassText, fontSize: 13, fontWeight: "700" },
  title: { color: c.ink, fontSize: 16, lineHeight: 22, fontWeight: "600" },
  meta: { color: c.muted, fontSize: 13, lineHeight: 18 },
  link: { color: c.brassText, fontSize: 14, lineHeight: 20 },
  details: { minHeight: 48, justifyContent: "center", paddingVertical: 6 }
}));
