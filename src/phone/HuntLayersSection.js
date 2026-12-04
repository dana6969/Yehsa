// "Public land and hunting units" in Layers and packs: two switches, the color key (each color
// has a word), where the data comes from, Download for the states whose units each phone gets
// from the agency, and the plain notices: public land is not permission, and Yehsa does not
// state hunting rules.

import React, { useState } from "react";
import { Linking, Pressable, Switch, Text, View } from "react-native";
import { Action, Quiet, themedStyles } from "./ui.js";
import { hit, space, type } from "./tokens.js";
import { NOT_PERMISSION, PUBLIC_LAND_SOURCE, publicLandLegend } from "../../symbolic/hunt/public_land.js";
import { BOUNDARY_NOTICE, GMU_SOURCES, REGS_NOTICE, gmuCoverageList } from "../../symbolic/hunt/gmu.js";

function Row({ label, value, onChange, hint }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch accessibilityLabel={label} accessibilityHint={hint} value={value} onValueChange={onChange} />
    </View>
  );
}

export default function HuntLayersSection({ layers }) {
  const [sources, setSources] = useState(false);
  if (!layers) return null;
  const coverage = gmuCoverageList(layers.downloaded);
  return (
    <View>
      <Text style={styles.section}>Public land and hunting units</Text>
      <Row
        label="Public land (Hunt map)"
        value={layers.publicLandOn}
        onChange={layers.setPublicLandOn}
        hint="Asks the free USGS PAD-US service for public land around where you look, and saves it on this phone for offline use."
      />
      <Quiet>{`Colored by who manages it: federal, state, local and tribal land only. No private land and no owner names are asked for or shown. When on, Yehsa asks the USGS PAD-US service for the land around the map area you look at (it sees the area, nothing else) and saves it on this phone with the date. Zoom in to load it.`}</Quiet>
      <Quiet>{NOT_PERMISSION}</Quiet>
      {layers.publicLandOn ? (
        <View style={styles.legend}>
          {publicLandLegend().map((item) => (
            <View key={item.id} style={styles.key}>
              <View style={[styles.swatch, { backgroundColor: item.color }]} />
              <Text style={styles.keyText}>{item.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {layers.publicLandOn && layers.landText ? <Quiet live>{layers.landBusy ? `Loading public land… ${layers.landText}` : layers.landText}</Quiet> : null}
      {layers.publicLandOn ? (
        <View style={styles.buttons}>
          <Action label="Save public land for this view" tone="quiet" onPress={layers.saveLandHere} accessibilityHint="Downloads the public land for the map area on screen so it shows with no signal." />
          <Action label="Remove saved public land" tone="clay" onPress={layers.clearLand} />
        </View>
      ) : null}

      <Row
        label="Hunting units (Hunt map)"
        value={layers.gmuOn}
        onChange={layers.setGmuOn}
        hint="Shows state wildlife management unit outlines. Tap the map to see which unit a spot is in and the official regulations link."
      />
      <Quiet>{REGS_NOTICE}</Quiet>
      <Quiet>{BOUNDARY_NOTICE}</Quiet>
      {layers.gmuOn ? (
        <View style={styles.buttons}>
          {GMU_SOURCES.filter((s) => s.mode === "download").map((s) => (
            layers.downloaded.has(s.state)
              ? <Action key={s.state} label={`Remove ${s.name} units`} tone="quiet" onPress={() => layers.removeUnits(s.state)} />
              : <Action key={s.state} label={layers.gmuBusy === s.state ? `Downloading ${s.name}…` : `Download ${s.name} units`} tone="quiet" disabled={Boolean(layers.gmuBusy)} onPress={() => layers.download(s.state)} accessibilityHint={`Gets the unit outlines from ${s.agency} once. Then they work offline.`} />
          ))}
        </View>
      ) : null}
      {layers.gmuOn && layers.gmuText ? <Quiet live>{layers.gmuText}</Quiet> : null}
      <Pressable accessibilityRole="button" onPress={() => setSources((v) => !v)}>
        <Text style={styles.link}>{sources ? "Hide where this comes from" : "Where public land and units come from"}</Text>
      </Pressable>
      {sources ? (
        <>
          <Text style={styles.meta}>{`Public land: ${PUBLIC_LAND_SOURCE.title}. ${PUBLIC_LAND_SOURCE.license} ${PUBLIC_LAND_SOURCE.citation}`}</Text>
          {coverage.map((item) => (
            <View key={item.state}>
              <Text style={item.mode === "none" ? styles.gap : styles.meta}>{item.text}</Text>
            </View>
          ))}
          {GMU_SOURCES.map((s) => (
            <Pressable key={`regs-${s.state}`} accessibilityRole="link" onPress={() => Linking.openURL(s.regs.url).catch(() => {})}>
              <Text style={styles.link}>{`Open ${s.regs.title}`}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = themedStyles((c) => ({
  section: { ...type.label, color: c.muted, marginTop: space.lg, textTransform: "uppercase", letterSpacing: 1 },
  row: { minHeight: hit.min, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.sm },
  rowLabel: { ...type.action, color: c.ink, flex: 1 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  key: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: "45%" },
  swatch: { width: 16, height: 16, borderRadius: 4, borderWidth: 1, borderColor: c.lineStrong },
  keyText: { color: c.ink, fontSize: 13, flexShrink: 1 },
  buttons: { gap: 6, marginTop: 6 },
  meta: { color: c.muted, fontSize: 13, marginTop: 6 },
  gap: { color: c.ink, fontSize: 13, marginTop: 6 },
  link: { color: c.brassText, fontSize: 14, minHeight: 32, paddingTop: 6 }
}));
