import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SETTINGS_CATEGORIES, searchSettings } from "./nav_model.js";
import VoiceSearchButton from "./VoiceSearchButton.js";
import { voiceSearchText } from "../../symbolic/voice_search.js";
import { Quiet, ScreenHeader, colors, tokens, useDisplay, themedStyles } from "./ui.js";

const webPointer = Platform.OS === "web" ? { cursor: "pointer" } : null;

// Settings (the header gear): seven expandable categories instead of one long list. Search covers
// every category and every item (labels, hints and the words people use for them); a search opens
// the categories that match. Every child screen has a Back control and the hardware back key does
// the same. onOpen gets the whole item ({ id, go }) so the shell can open a screen, a tab, or SOS.
export default function MorePane({ onOpen, onBack, backLabel, categories = SETTINGS_CATEGORIES }) {
  const display = useDisplay();
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState({});
  const searching = query.trim().length > 0;
  const shown = searchSettings(query, categories);
  const matches = shown.flatMap((cat) => cat.items);
  const toggle = (id) => setOpen((current) => ({ ...current, [id]: !current[id] }));
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Settings" lead="Display, privacy, learning, connections, safety, storage, and about." onBack={onBack} backLabel={backLabel} />
      {/* R10: type or say what you want; the categories narrow to it. */}
      <View style={[styles.search, { borderColor: display.line }]}>
        <Ionicons name="search" size={18} color={display.muted} />
        <TextInput
          accessibilityLabel="Search settings"
          value={query}
          onChangeText={(t) => { setQuery(t); setNote(""); }}
          onSubmitEditing={() => { if (matches.length === 1) onOpen(matches[0]); }}
          autoCorrect={false} placeholder="Search settings"
          placeholderTextColor={display.muted}
          returnKeyType="search"
          style={[styles.searchInput, { fontSize: display.size(16) }]}
        />
        <VoiceSearchButton
          label="Search settings by voice"
          onText={setQuery}
          onNote={setNote}
          onDone={(spoken) => {
            const words = voiceSearchText(spoken);
            setQuery(words);
            const found = searchSettings(words, categories).flatMap((cat) => cat.items);
            if (found.length === 1) { setNote(""); onOpen(found[0]); }
            else setNote(found.length ? `${found.length} matches for "${words}".` : `No setting matches "${words}".`);
          }}
        />
      </View>
      {note ? <Quiet live>{note}</Quiet> : null}
      {searching && !shown.length ? <Quiet live>{`No setting matches "${query.trim()}".`}</Quiet> : null}
      {shown.map((cat) => {
        const expanded = searching || open[cat.id] === true;
        return (
          <View key={cat.id} style={[styles.group, { borderColor: display.line }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cat.label}
              accessibilityHint={expanded ? "Collapses this category" : cat.hint}
              accessibilityState={{ expanded }}
              onPress={() => toggle(cat.id)}
              disabled={searching}
              style={({ pressed }) => [styles.head, webPointer, pressed && styles.pressed]}
            >
              <View style={styles.iconBox}>
                <Ionicons name={cat.icon} size={20} color={colors.brassText} />
              </View>
              <View style={styles.copy}>
                <Text style={[styles.headLabel, { fontSize: display.size(17) }]}>{cat.label}</Text>
                {!expanded ? <Text style={[styles.hint, { color: display.muted, fontSize: display.size(13) }]}>{cat.hint}</Text> : null}
              </View>
              {!searching ? <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={20} color={display.muted} /> : null}
            </Pressable>
            {expanded ? cat.items.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityHint={item.hint}
                onPress={() => onOpen(item)}
                style={({ pressed }) => [styles.row, webPointer, { borderTopColor: display.line }, pressed && styles.pressed]}
              >
                <View style={styles.copy}>
                  <Text style={[styles.label, { fontSize: display.size(16) }]}>{item.label}</Text>
                  <Text style={[styles.hint, { color: display.muted, fontSize: display.size(13) }]}>{item.hint}</Text>
                </View>
                <Ionicons name={item.go?.kind === "screen" ? "chevron-forward" : "arrow-forward"} size={20} color={display.muted} />
              </Pressable>
            )) : null}
          </View>
        );
      })}
      <Quiet>Location, radio, and models each stay off until you turn them on.</Quiet>
    </ScrollView>
  );
}

const styles = themedStyles((colors) => ({
  scroll: {
    paddingTop: 22,
    paddingHorizontal: tokens.space.xl,
    paddingBottom: 120
  },
  group: {
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
    backgroundColor: colors.surface,
    marginBottom: 10,
    overflow: "hidden"
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12
  },
  iconBox: { width: 32, alignItems: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingLeft: 22,
    paddingRight: 14,
    paddingVertical: 10,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  copy: { flex: 1 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: tokens.radius.lg, backgroundColor: colors.surface, paddingLeft: 12, marginBottom: 12, minHeight: 48 },
  searchInput: { flex: 1, color: colors.ink, minHeight: 48 },
  headLabel: { color: colors.ink, fontWeight: "700" },
  label: { color: colors.ink, fontWeight: "600" },
  hint: { marginTop: 4 },
  pressed: { opacity: 0.82 }
}));
