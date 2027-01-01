import React, { useEffect, useState } from "react";
import { useWindowDimensions, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { textLayout } from "./text_layout.js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import PictureGuide from "./PictureGuide.js";
import BeforeYouGoScreen from "./BeforeYouGo.js";
import CameraIdScreen from "./CameraIdScreen.js";
import WeatherScreen from "./WeatherScreen.js";
import BallisticsScreen from "./BallisticsScreen.js";
import SightingsScreen from "./SightingsScreen.js";
import KitScreen from "./KitScreen.js";
import CompassScreen from "./CompassScreen.js";
import RadioScreen from "./RadioScreen.js";
import LibraryScreen from "./LibraryScreen.js";
import { Action, Field, Quiet, ScreenHeader, colors, tokens, useDisplay, themedStyles } from "./ui.js";
import { useBackLayer } from "./back_layers.js";
import { ACTIVITY_KEY, ACTIVITY_PROFILES, arrangeField, toggleFavorite } from "../../symbolic/activity_profile.js";

const FAVORITES_KEY = "yehsa.field.favorites.v1";
const COLLAPSED_KEY = "yehsa.field.collapsed.v1";
import { courseText, declinationText, sunText } from "../../symbolic/phone_land.js";
import { calculate } from "../../symbolic/calculator.js";
import { GUIDE_ENTRIES } from "../../symbolic/picture_guide.js";
import { toMorse } from "../../symbolic/morse_signal.js";
import MorseSignal from "./MorseSignal.js";

const GUIDE_SYMBOLS = new Set(GUIDE_ENTRIES.map((entry) => entry.symbol));

const webPointer = Platform.OS === "web" ? { cursor: "pointer" } : null;

// One row per existing tool. Profiles reorder these groups and the Quick access row.
// They never hide a tile. Nothing here is a new tool: jumps open Map, Hunt, Connect, or Settings.
export const FIELD_GROUPS = [
  {
    id: "nav-env",
    label: "Navigation & environment",
    icon: "compass-outline",
    tiles: [
      { id: "compass", label: "Compass", sub: "Heading, bearing, course, and declination", icon: "compass-outline" },
      { id: "map", label: "Map, waypoints and routes", sub: "Opens Map", icon: "map-outline" },
      { id: "sun", label: "Sun times", sub: "Sunrise and sunset. Moon times are in Ask", icon: "sunny-outline" },
      { id: "weather", label: "Weather", sub: "Forecast and barometer", icon: "cloud-outline" },
      { id: "elevation", label: "Elevation and terrain", sub: "Opens Map layers", icon: "trending-up-outline" },
      { id: "declination", label: "Declination", sub: "Magnetic to true, on the compass", icon: "magnet-outline" }
    ]
  },
  {
    id: "hunt-wild",
    label: "Hunting & wildlife",
    icon: "eye-outline",
    tiles: [
      { id: "huntmap", label: "Hunt map", sub: "Opens Map in Hunt view", icon: "map-outline" },
      { id: "wind", label: "Wind", sub: "Scent cone on the Hunt map", icon: "flag-outline" },
      { id: "marks", label: "Marks", sub: "Stands, trails, bedding on the Hunt map", icon: "pin-outline" },
      { id: "sightings", label: "Sightings", sub: "Private log", icon: "eye-outline" },
      { id: "ballistics", label: "Ballistics", sub: "Drop and wind you enter", icon: "analytics-outline" },
      { id: "legal", label: "Legal light", sub: "On the Hunt map", icon: "sunny-outline" },
      { id: "deer", label: "Deer movement estimate", sub: "On the Hunt map", icon: "paw-outline" },
      { id: "blood", label: "Blood trail", sub: "Opens the Hunt map", icon: "git-commit-outline" },
      { id: "dressing", label: "Field dressing", sub: "Pictures guide, hunting domain", icon: "images-outline" }
    ]
  },
  {
    id: "survival",
    label: "Survival & medical",
    icon: "medkit-outline",
    tiles: [
      { id: "first-aid", label: "First aid", sub: "Pictures and steps", icon: "medkit-outline" },
      { id: "identify", label: "Identify", sub: "Photo hints, never a verdict", icon: "camera-outline" },
      { id: "pictures", label: "Pictures guide", sub: "Look-alikes and how-to pictures", icon: "images-outline" },
      { id: "sos", label: "Emergency", sub: "Same as the SOS button", icon: "warning-outline" },
      { id: "satsos", label: "Satellite SOS", sub: "How it works, which phones", icon: "planet-outline", screen: "satsos" }
    ]
  },
  {
    id: "signals",
    label: "Communication & signals",
    icon: "radio-outline",
    tiles: [
      { id: "connect", label: "Connect", sub: "Messages", icon: "chatbubbles-outline" },
      { id: "morse", label: "Morse", sub: "Text, sound, and flashlight light mode", icon: "megaphone-outline" },
      { id: "radio", label: "Radio", sub: "Weather and emergency radio", icon: "radio-outline" },
      { id: "scan", label: "Scan and pairing", sub: "Connect, Connections", icon: "bluetooth-outline" },
      { id: "hotspot", label: "Hotspot and mesh", sub: "Settings for this phone's link", icon: "git-network-outline", screen: "hotspot" }
    ]
  },
  {
    id: "instruments",
    label: "Instruments & utilities",
    icon: "calculator-outline",
    tiles: [
      { id: "calculator", label: "Calculator", sub: "Units and field math", icon: "calculator-outline" },
      { id: "timers", label: "Timers", sub: "Countdown", icon: "timer-outline" },
      { id: "learned", label: "Learned notes", sub: "Notes this phone has kept", icon: "document-text-outline", screen: "learned" }
    ]
  },
  {
    id: "planning",
    label: "Planning & preparation",
    icon: "checkbox-outline",
    tiles: [
      { id: "before", label: "Before you go", sub: "Plan, packs, check", icon: "checkbox-outline" },
      { id: "kit", label: "Kit", sub: "Pack list and expiry", icon: "bag-outline" },
      { id: "family", label: "Family card", sub: "ICE contacts and medicines", icon: "people-circle-outline", screen: "family" },
      { id: "packs", label: "Map packs and areas", sub: "Opens Map layers", icon: "layers-outline" },
      { id: "downloads", label: "Downloads", sub: "Books already on this phone", icon: "download-outline", screen: "downloads" }
    ]
  }
];

// Tiles that open a shared screen on the stack (also in Settings) instead of a Field tool.
const SCREEN_TILES = Object.fromEntries(FIELD_GROUPS.flatMap((g) => g.tiles).filter((t) => t.screen).map((t) => [t.id, t.screen]));

export { toMorse };

function todayText() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function heldPair(position) {
  if (position?.consent !== true || position.status !== "locked" || !position.fix) return "";
  return `${position.fix.latitude.toFixed(5)}, ${position.fix.longitude.toFixed(5)}`;
}

export default function FieldPane({ position, mapPacks, waypoints, onEmergency, openRequest, onOpenLayers, onOpenScreen, onOpenWind, onOpenMap, onOpenHunt, onOpenPeople, onOpenScan, onAsk }) {
  const [open, setOpenRaw] = useState(null);
  const [guideDomain, setGuideDomain] = useState("");
  // Wind is not a Field screen any more. It is a sheet on the Hunt map, with the cone on it.
  const setOpen = (id) => {
    const open = id;
    if (open === "wind" && onOpenWind) { onOpenWind(); setOpenRaw(null); return; }
    if (open === "sos" && onEmergency) { onEmergency(); setOpenRaw(null); return; }
    if (open === "map") { (onOpenMap || onOpenLayers)?.("map"); setOpenRaw(null); return; }
    if (open === "elevation" || open === "packs") { (onOpenMap || onOpenLayers)?.("layers"); setOpenRaw(null); return; }
    if (open === "huntmap" || open === "marks" || open === "legal" || open === "deer" || open === "blood") { onOpenHunt?.(); setOpenRaw(null); return; }
    if (open === "connect") { onOpenPeople?.(); setOpenRaw(null); return; }
    if (open === "scan") { onOpenScan?.(); setOpenRaw(null); return; }
    if (open === "dressing") { setGuideDomain("hunting"); setOpenRaw("pictures"); return; }
    if (SCREEN_TILES[id] && onOpenScreen) { onOpenScreen(SCREEN_TILES[id]); setOpenRaw(null); return; }
    if (open === "pictures" || open === "first-aid") setGuideDomain("");
    setOpenRaw(id);
  };
  const [guideSymbol, setGuideSymbol] = useState("");
  const [profileId, setProfileId] = useState("everyday");
  const [favorites, setFavorites] = useState(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingFav, setEditingFav] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(ACTIVITY_KEY).then((raw) => { if (ACTIVITY_PROFILES.some(p => p.id === raw)) setProfileId(raw); }).catch(() => {});
    AsyncStorage.getItem(FAVORITES_KEY).then((raw) => { const ids = JSON.parse(raw); if (Array.isArray(ids)) setFavorites(ids); }).catch(() => {});
    AsyncStorage.getItem(COLLAPSED_KEY).then((raw) => { const value = JSON.parse(raw); if (value && typeof value === "object") setCollapsed(value); }).catch(() => {});
  }, []);
  const home = arrangeField({ groups: FIELD_GROUPS, profileId, favorites, collapsed });
  // A sighting mark on the Hunt map opens Sightings with its spot and time filled in.
  const [sightingPrefill, setSightingPrefill] = useState(null);
  useEffect(() => {
    if (openRequest?.tile) {
      setEditingFav(false);
      setSightingPrefill(openRequest.tile === "sightings" && openRequest.prefill ? { ...openRequest.prefill, requestId: openRequest.id } : null);
      setOpen(openRequest.tile);
    }
  }, [openRequest?.id]);
  useBackLayer(editingFav, () => setEditingFav(false));
  useBackLayer(open != null, () => setOpen(null));
  const close = () => {
    setOpen(null);
    setGuideSymbol("");
    setGuideDomain("");
  };

  if (open === "pictures" || open === "first-aid") {
    return (
      <PictureGuide
        key={`${open}-${guideSymbol}-${guideDomain}`}
        onBack={close}
        backLabel="Field"
        initialDomain={open === "first-aid" ? "first-aid" : guideDomain}
        initialSymbol={guideSymbol}
      />
    );
  }
  if (open === "compass" || open === "course" || open === "declination") return <CompassScreen position={position} waypoints={waypoints || []} onBack={close} onOpenBearing={() => setOpen("bearing")}><ManualBearing position={position} /></CompassScreen>;
  if (open === "bearing") return <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"><ScreenHeader title="Bearing between two points" lead="Straight-line bearing and distance. Not a road route." onBack={() => setOpen("compass")} backLabel="Compass" /><ManualBearing position={position} /></ScrollView>;
  if (open === "sun") return <SunTool position={position} onBack={close} />;
  if (open === "radio") return <RadioScreen position={position} onBack={close} onOpenMorse={() => setOpen("morse")} />;
  if (open === "morse") return <MorseTool onBack={close} />;
  if (open === "timers") return <TimerTool onBack={close} />;
  if (open === "calculator") return <CalculatorTool onBack={close} />;
  if (open === "before") {
    const fix = position?.consent === true && position.status === "locked" ? position.fix : null;
    return (
      <BeforeYouGoScreen
        target={fix ? { latitude: fix.latitude, longitude: fix.longitude } : null}
        packs={mapPacks}
        onBack={close}
        onOpenLayers={onOpenLayers}
        onOpenScreen={onOpenScreen}
        onOpenKit={() => setOpen("kit")}
      />
    );
  }
  if (open === "identify") {
    return (
      <CameraIdScreen
        onBack={close}
        onOpenGuide={() => { setGuideSymbol(""); setOpen("pictures"); }}
        onOpenNote={(symbol) => {
          if (!symbol) return;
          // A picture-guide entry opens here. A plant note with no pictures opens in Ask.
          if (GUIDE_SYMBOLS.has(symbol)) {
            setGuideSymbol(symbol);
            setOpen("pictures");
            return;
          }
          if (onAsk) {
            close();
            onAsk(`Tell me about ${String(symbol).replace(/_/g, " ")}`);
          }
        }}
      />
    );
  }
  if (open === "weather") return <WeatherScreen position={position} onBack={close} />;
  if (open === "ballistics") return <BallisticsScreen onBack={close} />;
  if (open === "sightings") return <SightingsScreen key={sightingPrefill?.requestId || "log"} position={position} prefill={sightingPrefill} onBack={() => { setSightingPrefill(null); close(); }} />;
  if (open === "kit") return <KitScreen onBack={close} onOpenFamily={() => onOpenScreen?.("family")} />;
  if (open === "library") return <LibraryScreen onBack={close} backLabel="Field" onOpenScreen={onOpenScreen} onAsk={onAsk ? (text) => { close(); onAsk(text); } : null} />;
  if (typeof open === "string" && open.startsWith("cat:")) {
    const group = FIELD_GROUPS.find((item) => item.id === open.slice(4));
    if (!group) return null;
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader title={group.label} onBack={close} backLabel="Field" />
        <View style={styles.catList}>
          {group.tiles.map((tile) => (
            <Pressable key={tile.id} accessibilityRole="button" accessibilityLabel={tile.label} accessibilityHint={tile.sub} onPress={() => setOpen(tile.id)} style={styles.toolRow}>
              <Ionicons name={tile.icon} size={22} color={colors.ink} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.catLabel, { flex: 0 }]}>{tile.label}</Text>
                <Text style={styles.toolSub}>{tile.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    );
  }

  if (editingFav) {
    const selected = home.favorites.map(tile => tile.id);
    const done = () => setEditingFav(false);
    const save = (ids) => {
      setFavorites(ids);
      setSaveFailed(false);
      const write = ids === null ? AsyncStorage.removeItem(FAVORITES_KEY)
        : AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
      write.catch(() => setSaveFailed(true));
    };
    return (
      <ScrollView key="favorites" contentContainerStyle={styles.scroll}>
        <ScreenHeader title="Edit favorites" onBack={done} backLabel="Field" />
        <Quiet>Choose tools for Quick access across all activities. Every tool stays in its category.</Quiet>
        <Action label="Use profile suggestions" onPress={() => save(null)} />
        {saveFailed && <Quiet>Could not save favorites on this device.</Quiet>}
        {home.sections.map(group => (
          <View key={group.id} style={styles.catList}>
            <Text accessibilityRole="header" style={styles.groupLabel}>{group.label}</Text>
            {group.tiles.map(tile => {
              const checked = selected.includes(tile.id);
              return (
                <Pressable key={tile.id} accessibilityRole="checkbox" accessibilityLabel={tile.label}
                  accessibilityState={{ checked }} style={styles.toolRow}
                  onPress={() => save(toggleFavorite(selected, tile.id))}>
                  <Ionicons name={checked ? "checkbox" : "square-outline"} size={24} color={colors.brass} />
                  <Text style={styles.catLabel}>{tile.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
        <Action label="Done" onPress={done} />
      </ScrollView>
    );
  }

  const profile = ACTIVITY_PROFILES.find((item) => item.id === profileId) || ACTIVITY_PROFILES[0];
  const profilePill = (
    <Pressable accessibilityRole="button" accessibilityLabel={`Activity, ${profile.label}`} accessibilityHint="One list of Everyday, Hunting, Hiking, Survival, Research, and Custom. It does not turn tools off." onPress={() => setProfileOpen((value) => !value)} style={styles.dropdown}>
      <Text style={styles.dropdownText}>{profile.label}</Text>
      <Ionicons name={profileOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.brass} />
    </Pressable>
  );
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Field" aside={profilePill} />
      {profileOpen ? (
        <View accessibilityRole="menu" style={styles.menu}>
          {ACTIVITY_PROFILES.map((item) => (
            <Pressable key={item.id} accessibilityRole="menuitem" accessibilityState={{ selected: item.id === profileId }} onPress={() => { setProfileId(item.id); setProfileOpen(false); AsyncStorage.setItem(ACTIVITY_KEY, item.id).catch(() => {}); }} style={styles.menuRow}>
              <Text style={[styles.menuText, item.id === profileId && { color: colors.brass }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Quiet>Offline tools available</Quiet>
      <LibraryCard onPress={() => setOpen("library")} />
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={styles.quickTitle}>Quick access</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit favorites" onPress={() => setEditingFav(true)} style={styles.editFav}>
          <Text style={styles.editFavText}>Edit favorites</Text>
        </Pressable>
      </View>
      {saveFailed && <Quiet>Could not save favorites on this device.</Quiet>}
      {!home.favorites.length && <Quiet>Tap Edit favorites to choose your shortcuts.</Quiet>}
      <View style={styles.grid}>
        {home.favorites.map(tile => (
          <Tile key={tile.id} tile={tile} onPress={() => setOpen(tile.id)} />
        ))}
      </View>
      <Text style={styles.groupLabel}>Tool categories</Text>
      {home.sections.map((group) => (
        <Pressable key={group.id} accessibilityRole="button" accessibilityLabel={group.label} onPress={() => setOpen(`cat:${group.id}`)} style={styles.catRow}>
          <Ionicons name={group.icon} size={22} color={colors.brass} />
          <Text style={styles.catLabel}>{group.label}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

function LibraryCard({ onPress }) {
  const display = useDisplay();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Library"
      accessibilityHint="Books, Army manuals, and documents on this phone. Read, find, download, rename, delete, re-index."
      onPress={onPress}
      style={({ pressed }) => [styles.library, webPointer, { borderColor: colors.brass }, pressed && styles.pressed]}
    >
      <Ionicons name="library-outline" size={28} color={colors.brassText} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.tileLabel, { fontSize: display.size(18) }]}>Library</Text>
        <Text style={[styles.tileSub, { color: display.muted, fontSize: display.size(13) }]}>Search books, Army manuals, and saved documents. Resume where you left off.</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={display.muted} />
    </Pressable>
  );
}

function Tile({ tile, onPress }) {
  const display = useDisplay();
  const windowSize = useWindowDimensions();
  const layout = textLayout(windowSize.width, windowSize.fontScale, display.scale);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tile.label}
      accessibilityHint={tile.sub}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { flexBasis: layout.tileBasis }, webPointer, { borderColor: display.line }, pressed && styles.pressed]}
    >
      <View style={styles.tileTop}>
        <Ionicons name={tile.icon} size={24} color={colors.ink} />
      </View>
      <Text style={[styles.tileLabel, { fontSize: display.size(15), textAlign: "center" }]}>{tile.label}</Text>
    </Pressable>
  );
}

// Typed-coordinate tools from before the live compass: bearing between two points and a
// magnetic-to-true converter that takes the angle printed on a paper map.
function ManualBearing({ position }) {
  const [from, setFrom] = useState(heldPair(position));
  const [to, setTo] = useState("");
  const [result, setResult] = useState(null);
  const [bearing, setBearing] = useState("");
  const [decl, setDecl] = useState("");
  const [declResult, setDeclResult] = useState(null);
  return (
    <View>
      <Text style={styles.groupLabel}>BEARING BETWEEN TWO POINTS</Text>
      <Field label="From (latitude, longitude)" value={from} onChangeText={setFrom} placeholder="45.1, -69.2" />
      <Field label="To (latitude, longitude)" value={to} onChangeText={setTo} placeholder="45.2, -69.1" />
      <Action label="Work out bearing and distance" onPress={() => setResult(courseText(from, to))} />
      {result ? <Quiet live>{result.text}</Quiet> : null}
      <Text style={styles.groupLabel}>CONVERT USING A MAP'S DECLINATION</Text>
      <Field label="Magnetic bearing in degrees" value={bearing} onChangeText={setBearing} placeholder="90" />
      <Field label="Declination from your map, east positive" value={decl} onChangeText={setDecl} placeholder="-15" />
      <Action label="Convert to true" tone="quiet" onPress={() => setDeclResult(declinationText(bearing, decl))} />
      {declResult ? <Quiet live>{declResult.text}</Quiet> : null}
    </View>
  );
}

function MorseTool({ onBack }) {
  const [text, setText] = useState("SOS");
  const code = toMorse(text);
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Morse" lead="Text to code, for a light or a tone." onBack={onBack} backLabel="Field" />
      <View style={styles.morseCard}>
        <Field label="Words" value={text} onChangeText={setText} placeholder="SOS" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {["SOS", "HELP", "OK", "NEED WATER"].map((preset) => (
            <Action key={preset} label={preset} tone="quiet" onPress={() => setText(preset)} accessibilityHint={preset === "SOS" ? "Sets the distress signal: three short, three long, three short, run together." : `Sets the words to ${preset}.`} />
          ))}
        </View>
      </View>
      <View style={styles.morseCard}>
        <Text style={styles.groupLabel}>CODE</Text>
        <Text selectable accessibilityLabel={`Morse code ${code}`} style={styles.morse}>{code || " "}</Text>
        <MorseSignal text={text} />
      </View>
      <View style={styles.morseExplain}>
        <Text style={styles.groupLabel}>HOW THE TIMING WORKS</Text>
        <Quiet>Short is one unit, long is three. One unit between marks, three between letters, seven between words. SOS is three short, three long, three short, sent run together. One unit is 1200 divided by the words per minute, in milliseconds.</Quiet>
      </View>
    </ScrollView>
  );
}

function TimerTool({ onBack }) {
  const [minutes, setMinutes] = useState("10");
  const [endsAt, setEndsAt] = useState(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => setTick((value) => value + 1), 500);
    return () => clearInterval(timer);
  }, [endsAt]);
  const left = endsAt ? Math.max(0, Math.round((endsAt - Date.now()) / 1000)) : null;
  const done = left === 0;
  const clock = left == null ? "" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Timers" lead="A countdown on this screen." onBack={onBack} backLabel="Field" />
      <Field label="Minutes" value={minutes} onChangeText={setMinutes} placeholder="10" />
      <Action label={endsAt ? "Restart" : "Start"} onPress={() => {
        const value = Number(minutes);
        if (Number.isFinite(value) && value > 0 && value <= 24 * 60) setEndsAt(Date.now() + value * 60000);
      }} />
      {endsAt ? <Action label="Stop" tone="quiet" onPress={() => setEndsAt(null)} /> : null}
      {endsAt ? <Text accessibilityLiveRegion="polite" style={styles.clock}>{done ? "Time is up" : clock}</Text> : null}
      <Quiet>The timer runs while this screen is open. It does not ring when the phone is locked on this build.</Quiet>
    </ScrollView>
  );
}

function CalculatorTool({ onBack }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState(null);
  function run() {
    const answer = calculate(input.trim());
    setResult(answer?.text || "That was not read as math or a unit change. Try 12 * 7 + 3 or 300 yards to feet.");
  }
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Calculator" lead="Units and field math." onBack={onBack} backLabel="Field" />
      <Field label="Math or a unit change" value={input} onChangeText={setInput} placeholder="12 * 7 + 3 or 300 yards to feet" />
      <Action label="Work it out" onPress={run} />
      {result ? <Quiet live>{result}</Quiet> : null}
    </ScrollView>
  );
}

function SunTool({ position, onBack }) {
  const [where, setWhere] = useState(heldPair(position));
  const [date, setDate] = useState(todayText());
  const [result, setResult] = useState(null);
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Sunrise and sunset" lead="Worked out on this phone." onBack={onBack} backLabel="Field" />
      <Field label="Where (latitude, longitude)" value={where} onChangeText={setWhere} placeholder="45.1, -69.2" />
      <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder={todayText()} />
      <Action label="Show sun times" onPress={() => setResult(sunText(where, date))} />
      {result ? <Quiet live>{result.text}</Quiet> : null}
    </ScrollView>
  );
}

const styles = themedStyles((colors) => ({
  scroll: {
    paddingTop: 22,
    paddingHorizontal: tokens.space.xl,
    paddingBottom: 180
  },
  titleRow: { flexWrap: "wrap", flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, gap: 8 },
  pageTitle: { color: colors.ink, fontSize: 22, fontWeight: "700" },
  quickTitle: { color: colors.ink, fontSize: 18, fontWeight: "700" },
  dropdown: { maxWidth: "100%", paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  dropdownText: { flexShrink: 1, color: colors.brass, fontSize: 15, fontWeight: "600" },
  menu: { backgroundColor: colors.surface, borderRadius: 12, overflow: "hidden" },
  menuRow: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 },
  menuText: { color: colors.ink, fontSize: 16 },
  editFav: { minHeight: 48, justifyContent: "center", paddingHorizontal: 8 },
  editFavText: { color: colors.brassText, fontSize: 15, fontWeight: "600" },
  catList: { gap: 8 },
  toolRow: { paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface },
  toolSub: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  catRow: { paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, marginBottom: 8, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface },
  catLabel: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: "600" },
  group: { marginBottom: 6 },
  groupHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  groupLabel: { color: colors.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginBottom: 8, marginTop: 8 },
  profileRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  profileChip: { minHeight: 48, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  profileChipOn: { backgroundColor: colors.brass, borderColor: colors.brass },
  profileText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  profileTextOn: { color: colors.brassInk },
  tileTop: { gap: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  morseCard: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.lineStrong, borderRadius: 16, padding: 14, gap: 6 },
  morseExplain: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, marginTop: 8 },
  morse: { color: colors.ink, fontSize: 26, letterSpacing: 2, marginVertical: 16, fontVariant: ["tabular-nums"] },
  clock: { color: colors.ink, fontSize: 48, fontWeight: "700", textAlign: "center", marginVertical: 16, fontVariant: ["tabular-nums"] },
  checkRow: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 6 },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  checkText: { color: colors.ink, fontSize: 16, flex: 1 },
  checkAction: { alignSelf: "flex-start", minHeight: 40, paddingVertical: 6 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 16
  },
  tile: {
    maxWidth: "100%",
    flexGrow: 1,
    minWidth: 0,
    minHeight: 72,
    borderRadius: tokens.radius.lg,
    backgroundColor: colors.surface,
    padding: 8,
    gap: 4,
    alignItems: "center",
    justifyContent: "center"
  },
  tileLabel: {
    color: colors.ink,
    fontWeight: "600"
  },
  tileSub: {
    lineHeight: 18
  },
  library: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 84,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    backgroundColor: colors.surface,
    padding: 16,
    marginBottom: 8
  },
  pressed: { opacity: 0.82 }
}));
