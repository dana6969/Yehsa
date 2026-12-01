// Pure helpers for Settings > Storage use and Settings > Version and build (SettingsScreens.js).
// No React Native imports, so node tests load them. The phone passes in what its stores report.

/** Storage rows by category from what the stores report. */
export function storageRows({ downloaded = null, mapPacks = null, areas = [], learnedBytes = 0 } = {}) {
  const items = downloaded?.downloaded || [];
  const sum = (kind) => items.filter((i) => i.kind === kind).reduce((s, i) => s + (Number(i.bytes) || 0), 0);
  const count = (kind) => items.filter((i) => i.kind === kind).length;
  const areaBytes = (areas || []).reduce((s, a) => s + (Number(a.receivedBytes) || 0), 0);
  return [
    { id: "documents", label: "Downloaded documents", bytes: sum("document"), detail: `${count("document")} on this phone`, open: "downloads" },
    { id: "imported", label: "Imported books", bytes: sum("imported"), detail: `${count("imported")} on this phone`, open: "downloads" },
    { id: "zim", label: "Kiwix ZIM files", bytes: sum("zim"), detail: `${count("zim")} on this phone`, open: "downloads" },
    { id: "packs", label: "Map packs", bytes: Number(mapPacks?.usedBytes) || 0, detail: `${(mapPacks?.packs || []).length} installed`, open: "mappacks" },
    { id: "areas", label: "Downloaded map areas", bytes: areaBytes, detail: `${(areas || []).length} saved`, open: "mappacks" },
    { id: "learned", label: "Learned notes", bytes: learnedBytes, detail: "Kept on this phone", open: "learned" }
  ];
}

/** The version lines this build reports. */
export function buildInfoLines({ config = null, app = null, platform = null, hermes = false } = {}) {
  const expo = config?.expo || {};
  return [
    { label: "App", value: expo.name || "Yehsa" },
    { label: "Version", value: app?.nativeApplicationVersion || expo.version || "unknown" },
    { label: "Build number", value: String(app?.nativeBuildVersion || expo.android?.versionCode || "unknown") },
    { label: "Package", value: app?.applicationId || expo.android?.package || "unknown" },
    { label: "Runtime", value: `${platform?.OS || "unknown"}${platform?.Version != null ? ` ${platform.Version}` : ""}${hermes ? " · Hermes" : ""}` },
    { label: "Works offline", value: "Yes. Ask, Library, Field, and Map read from this phone." }
  ];
}

