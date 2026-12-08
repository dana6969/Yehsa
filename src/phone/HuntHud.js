// The Hunt view's three cards: Legal light, Wind, Deer. Each one is real and tappable.
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Action, Quiet, themedStyles, useDisplay, colors } from "./ui.js";
import { lightFreshness, windFreshness } from "../../symbolic/map_chrome.js";
import { Chips, Line, SourceTag } from "./hunt_ui.js";
import { setHunt, useHunt } from "./hunt_state.js";
import { conditionsFor, hudCards } from "../../symbolic/hunt/conditions.js";
import { SPECIES, STATES } from "../../symbolic/hunt/legal_light.js";
import { DISCLAIMER } from "../../symbolic/hunt/deer_estimate.js";

export default function HuntHud({ position, onOpenTool, onOpenWind }) {
  const hunt = useHunt();
  const display = useDisplay();
  const { height } = useWindowDimensions();
  // The detail card stays short so the map under it keeps a usable, tappable piece.
  const sheetMax = Math.max(150, Math.min(220, Math.round(height * 0.26)));
  const [open, setOpen] = useState("");
  const cond = conditionsFor(hunt, { position, now: Date.now(), offsetMinutes: -new Date().getTimezoneOffset() });
  const cards = hudCards(cond);
  const light = cond.light;
  const est = cond.estimate;
  const toggle = (id) => setOpen((current) => (current === id ? "" : id));
  const windFresh = windFreshness(cond.wind);
  const legalFresh = lightFreshness(light);
  return (
    <View style={styles.hud} accessibilityLabel="Hunt view">
      <View style={styles.row}>
        <HudCard label="Legal light" value={cards.legal.value} fresh={legalFresh} onPress={() => toggle("legal")} active={open === "legal"} />
        <HudCard label="Wind" value={cards.wind.value} fresh={windFresh} onPress={() => (onOpenWind ? onOpenWind() : onOpenTool?.("wind"))} />
        <HudCard label="Deer" value={cards.deer.value} onPress={() => toggle("deer")} active={open === "deer"} />
      </View>
      {open === "legal" ? (
        <ScrollView style={[styles.sheet, { borderColor: display.line, maxHeight: sheetMax }]} nestedScrollEnabled>
          {light?.ok ? (
            <>
              <Line label="Sunrise" value={light.sunriseText} />
              <Line label="Sunset" value={light.sunsetText} />
              <Line label="Legal light" value={light.summary} strong />
              <Quiet>{light.label} {light.basis}</Quiet>
            </>
          ) : <Quiet>{light?.text || "Need a location to estimate legal light."}</Quiet>}
          <Text style={styles.group}>STATE</Text>
          <Chips scroll label="State" value={hunt.legal.state} onChange={(id) => setHunt("legal", (current) => ({ ...current, state: current.state === id ? "" : id }))} options={STATES.map((state) => ({ id: state.code, label: state.code }))} />
          <Text style={styles.group}>WHAT YOU HUNT</Text>
          <Chips scroll label="Species" value={hunt.legal.species} onChange={(id) => setHunt("legal", (current) => ({ ...current, species: id }))} options={SPECIES.map((item) => ({ id: item.id, label: item.name }))} />
          {light?.warning ? <Quiet>{light.warning}</Quiet> : null}
          {(light?.notes || []).map((note) => <Quiet key={note}>{note}</Quiet>)}
          {light?.source ? <Quiet>Source: {light.source.title}. Season {light.season}. Read {light.source.read}.</Quiet> : null}
          <Quiet>Check state regulations. This is worked out on this phone, not a legal opinion.</Quiet>
        </ScrollView>
      ) : null}
      {open === "deer" ? (
        <ScrollView style={[styles.sheet, { borderColor: display.line, maxHeight: sheetMax }]} nestedScrollEnabled>
          {est ? (
            <>
              <Text style={styles.level}>{est.level === "Medium" ? "Med" : est.level}. {DISCLAIMER}</Text>
              <Quiet>Based on {est.used} of {est.of} inputs. It works with what is already on this phone, with no signal.</Quiet>
              {est.factors.map((factor) => (
                <View key={factor.id} style={styles.factor}>
                  <Text style={styles.factorTitle}>{factor.label}: {factor.weight > 0 ? "pushes up" : factor.weight < 0 ? "pushes down" : "no effect"}</Text>
                  <Quiet>{factor.reason}</Quiet>
                  <SourceTag source={factor.source} />
                </View>
              ))}
              <View style={styles.factor}>
                <Text style={styles.factorTitle}>Moon: context only, never counted</Text>
                <Quiet>{est.moon.name}, {est.moon.lit}% lit.</Quiet>
                <Quiet>{est.moon.note}</Quiet>
              </View>
            </>
          ) : (
            <Quiet>Not enough to estimate. Turn on your location in Map and add a temperature or wind, or save a forecast in Weather.</Quiet>
          )}
          <Action label="Weather and wind inputs" tone="quiet" onPress={() => onOpenTool?.("weather")} />
        </ScrollView>
      ) : null}
    </View>
  );
}

function HudCard({ label, value, fresh, onPress, active }) {
  const display = useDisplay();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}. ${fresh ? fresh.label : ""}`} onPress={onPress} style={[styles.card, active && { backgroundColor: colors.field }]}>
      <Text numberOfLines={1} style={[styles.cardValue, { fontSize: display.size(13) }]}>{value}</Text>
      {fresh ? (
        <View style={styles.fresh}>
          <Ionicons name={fresh.icon} size={12} color={colors.ink} />
          <Text numberOfLines={1} style={[styles.cardSub, { color: display.muted, fontSize: display.size(11) }]}>{fresh.label}</Text>
        </View>
      ) : <Text numberOfLines={1} style={[styles.cardSub, { color: display.muted, fontSize: display.size(11) }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = themedStyles((c) => ({
  hud: { flex: 1, minHeight: 48, height: 48 },
  row: { flex: 1, flexDirection: "row", height: 48, borderRadius: 12, overflow: "hidden", backgroundColor: c.surface },
  card: { flex: 1, minWidth: 48, height: 48, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderRightColor: c.line },
  cardValue: { color: c.ink, fontWeight: "700" },
  cardSub: { lineHeight: 14 },
  fresh: { flexDirection: "row", alignItems: "center", gap: 3 },
  sheet: { position: "absolute", top: 52, left: 0, right: 0, zIndex: 8, maxHeight: 220, borderWidth: 1, borderRadius: 14, backgroundColor: c.surface, padding: 12 },
  group: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1, marginTop: 6, marginBottom: 6 },
  level: { color: c.ink, fontSize: 20, fontWeight: "700" },
  factor: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6, marginTop: 6 },
  factorTitle: { color: c.ink, fontWeight: "600", fontSize: 15 }
}));
