// The Hunt view's three cards: Legal light, Wind, Deer. Each one is real and tappable.
import React from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Action, Quiet, themedStyles, useDisplay, colors } from "./ui.js";
import { lightFreshness, windFreshness } from "../../symbolic/map_chrome.js";
import { Chips, Line, SourceTag } from "./hunt_ui.js";
import { setHunt, useHunt } from "./hunt_state.js";
import { conditionsFor, hudCards } from "../../symbolic/hunt/conditions.js";
import { SPECIES, STATES } from "../../symbolic/hunt/legal_light.js";
import { DISCLAIMER } from "../../symbolic/hunt/deer_estimate.js";

export default function HuntHud({ position, onOpenTool, onOpenWind, open = "", setOpen }) {
  const hunt = useHunt();
  const display = useDisplay();
  const { height } = useWindowDimensions();
  // The detail card stays short so the map under it keeps a usable, tappable piece.
  const sheetMax = Math.min(260, Math.max(88, Math.round(height * 0.22)));
  const cond = conditionsFor(hunt, { position, now: Date.now(), offsetMinutes: -new Date().getTimezoneOffset() });
  const cards = hudCards(cond);
  const light = cond.light;
  const est = cond.estimate;
  const toggle = (key) => setOpen?.(open === key ? "" : key);
  const windFresh = windFreshness(cond.wind);
  const legalFresh = lightFreshness(light);
  return (
    <View style={styles.hud} accessibilityLabel="Hunt view">
      <View style={styles.row}>
        <HudCard label="Legal light" value={cards.legal.value} fresh={legalFresh} onPress={() => toggle("legal")} active={open === "legal"} />
        <HudCard label="Wind" value={cards.wind.value} fresh={windFresh} onPress={() => (onOpenWind ? onOpenWind() : onOpenTool?.("wind"))} active={false} />
        <HudCard label="Deer" value={cards.deer.value} onPress={() => toggle("deer")} active={open === "deer"} />
      </View>
      {open ? (
        <ScrollView style={[styles.sheet, { borderColor: display.line, maxHeight: sheetMax }]} nestedScrollEnabled>
          <Text style={styles.group}>WIND</Text>
          <Quiet>{cards.wind.value}</Quiet>
          <Action label="Wind and marks" tone="quiet" onPress={() => (onOpenWind ? onOpenWind() : onOpenTool?.("wind"))} />
          {open === "legal" ? <>
          <Text style={styles.group}>LEGAL LIGHT</Text>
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
          </> : null}
          {open === "deer" ? <>
          <Text style={styles.group}>DEER</Text>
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
          </> : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

function HudCard({ label, value, fresh, onPress, active }) {
  const display = useDisplay();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}. ${fresh ? fresh.label : ""}`} accessibilityState={{ selected: Boolean(active) }} onPress={onPress} style={[styles.card, active && { backgroundColor: colors.field }]}>
      <Text style={[styles.cardValue, { fontSize: display.size(13), flexShrink: 1 }]}>{value}</Text>
      {fresh ? (
        <View style={styles.fresh}>
          <Ionicons name={fresh.icon} size={12} color={colors.ink} />
          <Text style={[styles.cardSub, { color: display.muted, fontSize: display.size(11), flexShrink: 1 }]}>{fresh.label}</Text>
        </View>
      ) : <Text style={[styles.cardSub, { color: display.muted, fontSize: display.size(11), flexShrink: 1 }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = themedStyles((c) => ({
  hud: { minHeight: 48 },
  row: { flexDirection: "row", minHeight: 48, borderRadius: 12, overflow: "hidden", backgroundColor: c.surface },
  card: { flex: 1, minWidth: 48, minHeight: 48, paddingHorizontal: 6, paddingVertical: 4, alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderRightColor: c.line },
  cardValue: { color: c.ink, fontWeight: "700", textAlign: "center" },
  cardSub: { textAlign: "center", maxWidth: "100%" },
  fresh: { maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 3 },
  sheet: { marginTop: 4, flexShrink: 1, borderWidth: 1, borderRadius: 14, backgroundColor: c.surface, padding: 12 },
  group: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1, marginTop: 6, marginBottom: 6 },
  level: { color: c.ink, fontSize: 20, fontWeight: "700" },
  factor: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6, marginTop: 6 },
  factorTitle: { color: c.ink, fontWeight: "600", fontSize: 15 }
}));
