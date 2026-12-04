// Yehsa's integrated answer, shown inside the same answer bubble: the passages from other books on
// this phone that speak to the question, each quoted as written with its book and page, and an
// Open button when the reader has that book. Yehsa adds no words of its own here. R17: a reasoned
// answer shows its numbered quotes here too (kicker "From the sources, quoted as written").
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { themedStyles } from "../ui.js";

export default function LibraryPassages({ passages, lead = true, onOpen, kicker = null, numbered = false, startOpen = true }) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => { setOpen(startOpen); }, [startOpen]);
  if (!passages?.length) return null;
  const title = kicker || (lead ? "Also in your library" : "Not in my field notes. Your library has this, quoted as written");
  return (
    <View style={styles.wrap} accessibilityLabel="Also in your library">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? "Hide supporting passages" : "Show supporting passages"} onPress={() => setOpen((value) => !value)} style={styles.toggle}>
        <Text style={styles.kicker}>{open ? title : `${passages.length} supporting passage${passages.length === 1 ? "" : "s"}`}</Text>
      </Pressable>
      {open ? passages.map((p, i) => (
        <View key={`${p.title}-${p.where}-${i}`} style={styles.item}>
          <Text style={styles.quote}>{numbered ? `[${p.n || i + 1}] "${p.text}"` : `"${p.text}"`}</Text>
          <View style={styles.row}>
            <Text style={styles.cite}>{`${p.title}, ${p.where}`}</Text>
            {p.readerId && p.page && onOpen ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${p.title} at page ${p.page}`} hitSlop={8} onPress={() => onOpen(p.readerId, p.page)}>
                <Text style={styles.open}>Open</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )) : null}
    </View>
  );
}

const styles = themedStyles((c) => ({
  wrap: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.line, gap: 8 },
  toggle: { minHeight: 48, justifyContent: "center" },
  kicker: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.4 },
  item: { gap: 2 },
  quote: { color: c.ink, fontSize: 15, lineHeight: 21, fontStyle: "italic" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  cite: { color: c.muted, fontSize: 12, lineHeight: 17, flexShrink: 1 },
  open: { color: c.brassText, fontSize: 13, fontWeight: "700" }
}));
