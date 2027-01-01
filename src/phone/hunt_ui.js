// Small shared pieces for the hunting screens. Meaning is always in words, never color alone.
import React from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { selectedFirst } from "../../symbolic/hunt/chip_order.js";
import { Quiet, colors, tokens, themedStyles, useDisplay } from "./ui.js";

export const screenStyles = themedStyles((c) => ({
  scroll: { paddingTop: Platform.OS === "ios" ? 52 : 22, paddingHorizontal: tokens.space.xl, paddingBottom: 180, gap: 10 }
}));

// Chips wrap by default. scroll: one horizontal row that never wraps or clips (selected first),
// for lists that can grow, such as the legal-light states.
export function orderChips(options, value, pickedFirst) {
  return pickedFirst ? selectedFirst(options, value) : options;
}

export function Chips({ options, value, onChange, label, scroll = false }) {
  const display = useDisplay();
  const list = orderChips(options, value, scroll);
  const chips = list.map((option) => {
    const on = option.id === value;
    return (
      <Pressable
        key={option.id}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${option.label}${on ? ", selected" : ""}`}
        onPress={() => onChange(option.id)}
        style={[styles.chip, { borderColor: on ? colors.brass : display.line, backgroundColor: on ? colors.surface : "transparent" }]}
      >
        <Text style={[styles.chipText, { color: on ? colors.brassText : colors.ink, fontSize: display.size(14) }]}>{on ? `${option.label} ✓` : option.label}</Text>
      </Pressable>
    );
  });
  if (scroll) {
    return (
      <ScrollView
        horizontal
        accessibilityLabel={label}
        showsHorizontalScrollIndicator
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
      >
        {chips}
      </ScrollView>
    );
  }
  return (
    <View accessibilityLabel={label} style={styles.chips}>
      {chips}
    </View>
  );
}

export function SourceTag({ source }) {
  return <Text style={styles.tag}>{`Source: ${source}`}</Text>;
}

export function Card({ title, children }) {
  const display = useDisplay();
  return (
    <View style={[styles.card, { borderColor: display.line }]}>
      {title ? <Text accessibilityRole="header" style={[styles.cardTitle, { fontSize: display.size(16) }]}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Line({ label, value, strong }) {
  const display = useDisplay();
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, { color: display.muted, fontSize: display.size(14) }]}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.strong, { fontSize: display.size(16) }]}>{value}</Text>
    </View>
  );
}

export function Footer({ children }) {
  return <Quiet>{children}</Quiet>;
}

const styles = themedStyles((c) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 },
  chipScroll: { flexGrow: 0, marginBottom: 6 },
  chipRow: { flexDirection: "row", flexWrap: "nowrap", gap: 8, paddingRight: 8 },
  chip: { paddingVertical: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  chipText: { fontWeight: "600" },
  tag: { color: c.muted, fontSize: 12, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: tokens.radius.lg, backgroundColor: c.surface, padding: 14, gap: 6 },
  cardTitle: { color: c.ink, fontWeight: "700" },
  line: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12, paddingVertical: 2 },
  lineLabel: { flexGrow: 1, flexShrink: 1 },
  lineValue: { color: c.ink, fontWeight: "500", textAlign: "right", flexShrink: 1 },
  strong: { fontWeight: "700" }
}));
