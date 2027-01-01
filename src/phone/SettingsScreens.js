// Settings > Storage & Data > Storage use, and Settings > About & Transparency > Version and build.
// Both read what is really on this phone (or in this build). Nothing is estimated or uploaded.
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import appConfig from "../../app.json";
import { formatBytes } from "../../symbolic/map_packs.js";
import { exportLearned } from "../../symbolic/learned_notes.js";
import { indexSummary } from "../../symbolic/library/index_status.js";
import { buildInfoLines, storageRows } from "../../symbolic/settings_info.js";
import { currentImportIndex } from "../../symbolic/imported_registry.js";
import { loadDownloadedBooks } from "./downloaded_books.js";
import { libraryEntries } from "./library_source.js";
import { useDocuments } from "./documents.js";
import { onIndexProgress } from "./imported_books.js";
import { indexContext } from "./LibraryScreen.js";
import { freeBytes, loadAreas } from "./area_store";
import { Action, Quiet, ScreenHeader, colors, tokens, themedStyles } from "./ui.js";
import { THIRD_PARTY_NOTICES } from "../../symbolic/third_party_notices.js";
import { licenseSections } from "../../symbolic/license_sections.js";
import inventory from "../../licenses/production-notices.json";
import { DIAGNOSTICS_KEY, diagnostics as diagnosticRing } from "../../symbolic/diagnostics.js";
import { DEM_ATTRIBUTION } from "../../symbolic/dem_tiles.js";
import { COLORADO_PARCEL_CREDIT } from "../../symbolic/parcels.js";
import { MAP_OSM_CREDIT } from "./hunt_map_ui.js";

export function StorageScreen({ onBack, backLabel, mapPacks, learned, onOpenScreen, onOpenMapPacks, onOpenLibrary }) {
  const docs = useDocuments();
  const [downloaded, setDownloaded] = useState(null);
  const [areas, setAreas] = useState([]);
  const [free, setFree] = useState(null);
  const [entries, setEntries] = useState([]);
  const [progress, setProgress] = useState({ done: 0, total: 0, running: false });
  useEffect(() => {
    let live = true;
    loadDownloadedBooks().then((d) => live && setDownloaded(d)).catch(() => live && setDownloaded({ downloaded: [] }));
    loadAreas().then((a) => live && setAreas(a)).catch(() => {});
    freeBytes().then((n) => live && setFree(n)).catch(() => {});
    libraryEntries().then((e) => live && setEntries(e)).catch(() => {});
    const off = onIndexProgress(setProgress);
    return () => { live = false; off(); };
  }, []);
  let learnedBytes = 0;
  try { learnedBytes = exportLearned(learned).length; } catch { learnedBytes = 0; }
  const rows = storageRows({ downloaded, mapPacks, areas, learnedBytes });
  const total = rows.reduce((s, r) => s + r.bytes, 0);
  const summary = indexSummary(entries, indexContext(docs, { progress, ready: progress.running ? false : currentImportIndex() != null || progress.total === 0 }));
  const open = (row) => (row.open === "mappacks" ? onOpenMapPacks?.() : onOpenScreen?.(row.open));
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Storage use" lead="See how much space downloads and notes use. Built-in books and manuals are included in the app size." onBack={onBack} backLabel={backLabel} />
      {!downloaded ? <Quiet live>Checking storage…</Quiet> : (
        <>
          <Text style={styles.total}>{`Your data: ${formatBytes(total)}`}</Text>
          {Number.isFinite(free) ? <Quiet>{`Free on this phone: ${formatBytes(free)}`}</Quiet> : null}
          {rows.map((row) => (
            <View key={row.id} style={[styles.row, { flexWrap: "wrap" }]}>
              <View style={{ flexBasis: 150, flexGrow: 1 }}>
                <Text style={styles.label}>{row.label}</Text>
                <Text style={styles.meta}>{`${formatBytes(row.bytes)} · ${row.detail}`}</Text>
              </View>
              <Action label="Manage" tone="quiet" onPress={() => open(row)} accessibilityHint={`Opens where ${row.label.toLowerCase()} are managed.`} />
            </View>
          ))}
        </>
      )}
      <Text style={styles.sub}>Index</Text>
      <Quiet>{`Word index ready for ${summary.wordReady} of ${summary.total} Library books${summary.wordBuilding ? `, ${summary.wordBuilding} building` : ""}.`}</Quiet>
      <Quiet>{`Meaning index ready for ${summary.meaningReady} of ${summary.total}${summary.meaningBuilding ? `, ${summary.meaningBuilding} building` : ""}. Books without one still answer by words.`}</Quiet>
      {progress.running ? <Quiet live>{`Imported books: indexing ${progress.done} of ${progress.total} passages.`}</Quiet> : null}
      <Action label="Index status and re-index in Library" tone="quiet" onPress={onOpenLibrary} />
      <Text style={styles.sub}>Backup</Text>
      <Quiet>Learned notes export to a file you keep, and import back on this phone. Books and documents can be downloaded or imported again.</Quiet>
      <Action label="Export or import learned notes" tone="quiet" onPress={() => onOpenScreen?.("learned")} />
    </ScrollView>
  );
}

function buildLines() {
  return buildInfoLines({ config: { expo: Constants.expoConfig || appConfig.expo }, app: Application, platform: Platform, hermes: typeof HermesInternal === "object" });
}

export function BuildScreen({ onBack, backLabel }) {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Version and build" lead="What is installed on this phone." onBack={onBack} backLabel={backLabel} />
      {buildLines().map((line) => (
        <View key={line.label} style={styles.detailRow} accessibilityLabel={`${line.label}: ${line.value}`}>
          <Text style={styles.label}>{line.label}</Text>
          <Text style={styles.meta} selectable>{line.value}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function DiagnosticsScreen({ onBack, backLabel }) {
  const [rows, setRows] = useState(() => diagnosticRing().reverse());
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(DIAGNOSTICS_KEY).then((raw) => {
      if (!live || !raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved)) {
        const combined = [...saved, ...diagnosticRing()];
        const unique = [...new Map(combined.map((row) => [JSON.stringify(row), row])).values()];
        setRows(unique.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 40));
      }
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Ask diagnostics" lead="Which engine answered each message, and the last errors kept on this phone. Nothing here is sent." onBack={onBack} backLabel={backLabel} />
      {!rows.length ? <Quiet>No diagnostic rows yet.</Quiet> : rows.map((row, index) => (
        <View key={`${row.at}-${index}`} style={styles.detailRow}>
          <Text style={styles.label}>{`${row.engine || "ask"} · ${row.stage || "ask"}`}</Text>
          <Text selectable style={styles.meta}>{`${row.at || ""}\n${row.error || ""}`}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function LicensesScreen({ onBack, backLabel }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [showPackages, setShowPackages] = useState(false);
  const [limit, setLimit] = useState(30);
  const needle = query.trim().toLowerCase();
  const groups = showPackages ? inventory.groups.filter(g =>
    !needle || g.packages.some(p => (p.id + " " + p.license).toLowerCase().includes(needle)) || g.body.toLowerCase().includes(needle)
  ) : [];
  const missing = inventory.missing.filter(p => !needle || (p.id + " " + p.license).toLowerCase().includes(needle));
  const sections = licenseSections(THIRD_PARTY_NOTICES).filter((section) => !needle || `${section.bucket} ${section.title} ${section.body}`.toLowerCase().includes(needle));
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Licenses" lead="Third-party notices and data credits for what is in this app. The proprietary license is a draft and still needs attorney review." onBack={onBack} backLabel={backLabel} />
      <Text style={styles.sub}>Data credits</Text>
      <Quiet>{MAP_OSM_CREDIT}. Map data © OpenStreetMap contributors, ODbL.</Quiet>
      <Quiet>{DEM_ATTRIBUTION}</Quiet>
      <Quiet>Land cover: NLCD 2021, U.S. Geological Survey / Multi-Resolution Land Characteristics Consortium. Public domain.</Quiet>
      <Quiet>{COLORADO_PARCEL_CREDIT}</Quiet>
      <Quiet>Other property-line sources and their terms are listed under Layers and packs, and in the notices below.</Quiet>
      <Quiet>Photographs keep the author, license, and source page on each picture. Medical names are NLM MeSH 2026 descriptors and entry terms, a U.S. government work.</Quiet>
      <Text style={styles.sub}>Notices</Text>
      <TextInput
        value={query}
        onChangeText={(value) => { setQuery(value); setOpen(""); setLimit(30); }}
        placeholder="Search notices"
        accessibilityLabel="Search notices"
        style={styles.search}
      />
      <Action label={showPackages ? "Hide package copyright notices" : "Browse package copyright notices"} tone="quiet" onPress={() => { setShowPackages(v => !v); setLimit(30); setOpen(""); }} />
      {showPackages ? <>
        <Quiet>{`${groups.length} matching license texts. Open one to see every covered package and its original text.`}</Quiet>
        {groups.slice(0, limit).map((g) => (
          <View key={g.hash}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === g.hash }} onPress={() => setOpen(v => v === g.hash ? "" : g.hash)} style={styles.row}>
              <Text style={[styles.label, {flex:1}]}>{g.packages[0].id}</Text>
              <Text style={[styles.meta, {maxWidth: "40%"}]}>{g.packages.length > 1 ? `+${g.packages.length - 1} more` : g.packages[0].license}</Text>
            </Pressable>
            {open === g.hash ? <>
              <Quiet>{g.packages.map(p => `${p.id} · ${p.file} · ${p.license}`).join("\n")}</Quiet>
              <Text selectable style={styles.notice}>{g.body}</Text>
            </> : null}
          </View>
        ))}
        {groups.length > limit ? <Action label="More package notices" tone="quiet" onPress={() => setLimit(n => n + 30)} /> : null}
        {missing.length ? <Quiet>{`${missing.length} package entries still require manual or platform-specific notice review. Native library and data terms are reviewed separately.`}</Quiet> : null}
      </> : null}
      {sections.map((section) => (
        <View key={section.title}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${section.bucket}: ${section.title}`} accessibilityState={{ expanded: open === section.title }} onPress={() => setOpen((current) => current === section.title ? "" : section.title)} style={styles.row}>
            <Text style={[styles.label, {flex: 1}]}>{section.title}</Text>
            <Text style={[styles.meta, {maxWidth: "40%"}]}>{section.bucket}</Text>
          </Pressable>
          {open === section.title ? <Text selectable style={styles.notice}>{section.body}</Text> : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = themedStyles((c) => ({
  scroll: { paddingTop: 22, paddingHorizontal: tokens.space.xl, paddingBottom: 120, gap: 8 },
  total: { color: c.ink, fontSize: 18, fontWeight: "700" },
  sub: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginTop: 16, textTransform: "uppercase" },
  detailRow: { gap: 5, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line },
  label: { color: c.ink, fontSize: 16, fontWeight: "600" },
  meta: { color: c.muted, fontSize: 13, lineHeight: 18 },
  notice: { color: c.ink, fontSize: 13, lineHeight: 18 },
  search: { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, color: c.ink, fontSize: 16 }
}));
