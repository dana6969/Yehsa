import React, { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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
import { ACTIVITY_KEY, ACTIVITY_PROFILES, arrangeField, toggleCollapsed, toggleFavorite } from "../../symbolic/activity_profile.js";

const FAVORITES_KEY = "yehsa.field.favorites.v1";
const COLLAPSED_KEY = "yehsa.field.collapsed.v1";
import { courseText, declinationText, sunText } from "../../symbolic/phone_land.js";
import { calculate } from "../../symbolic/calculator.js";
import { GUIDE_ENTRIES } from "../../symbolic/picture_guide.js";
import { toMorse } from "../../symbolic/morse_signal.js";
import MorseSignal from "./MorseSignal.js";

const GUIDE_SYMBOLS = new Set(GUIDE_ENTRIES.map((entry) => entry.symbol));

const webPointer = Platform.OS === "web" ? { cursor: "pointer" } : null;

// Grouped as in the design: Everyday, Hunt, More tools. Every tile opens a working tool.
export const FIELD_GROUPS = [
  {
    id: "everyday",
    label: "Everyday",
    tiles: [
      { id: "pictures", label: "Pictures", sub: "Guide and look-alikes", icon: "images-outline" },
      { id: "compass", label: "Compass", sub: "Live heading, or a bearing", icon: "compass-outline" },
      { id: "sun", label: "Sun times", sub: "Sunrise and sunset", icon: "sunny-outline" },
      { id: "weather", label: "Weather", sub: "Forecast and pressure", icon: "cloud-outline" },
      { id: "radio", label: "Radio", sub: "Weather and emergency radio", icon: "radio-outline" },
      { id: "morse", label: "Morse", sub: "Text to code", icon: "megaphone-outline" },
      { id: "timers", label: "Timers", sub: "Countdown", icon: "timer-outline" },
      { id: "calculator", label: "Calculator", sub: "Units and field math", icon: "calculator-outline" }
    ]
  },
  {
    id: "hunt",
    label: "Hunt",
    tiles: [
      { id: "before", label: "Before you go", sub: "Plan, packs, check", icon: "checkbox-outline" },
      { id: "ballistics", label: "Ballistics", sub: "Drop and wind you enter", icon: "analytics-outline" },
      { id: "sightings", label: "Sightings", sub: "Private log", icon: "eye-outline" },
      { id: "wind", label: "Wind", sub: "Scent cone on the Hunt map", icon: "flag-outline" }
    ]
  },
  {
    id: "more",
    label: "More tools",
    tiles: [
      { id: "first-aid", label: "First aid", sub: "Pictures and steps", icon: "medkit-outline" },
      { id: "kit", label: "Kit", sub: "Pack list and expiry", icon: "bag-outline" },
      { id: "identify", label: "Identify", sub: "Photo hints, never a verdict", icon: "camera-outline" }
    ]
  },
  {
    id: "safety",
    label: "Safety",
    tiles: [
      { id: "sos", label: "Emergency", sub: "Same as the SOS button", icon: "warning-outline" },
      { id: "family", label: "Family card", sub: "ICE contacts and medicines", icon: "people-circle-outline", screen: "family" },
      { id: "satsos", label: "Satellite SOS", sub: "How it works, which phones", icon: "planet-outline", screen: "satsos" }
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

export default function FieldPane({ position, mapPacks, waypoints, onEmergency, openRequest, onOpenLayers, onOpenScreen, onOpenWind, onAsk }) {
  const [open, setOpenRaw] = useState(null);
  // Wind is not a Field screen any more. It is a sheet on the Hunt map, with the cone on it.
  const setOpen = (id) => {
    if (id === "wind" && onOpenWind) { onOpenWind(); setOpenRaw(null); return; }
    if (id === "sos" && onEmergency) { onEmergency(); setOpenRaw(null); return; }
    if (SCREEN_TILES[id] && onOpenScreen) { onOpenScreen(SCREEN_TILES[id]); setOpenRaw(null); return; }
    setOpenRaw(id);
  };
  const [guideSymbol, setGuideSymbol] = useState("");
  const [profileId, setProfileId] = useState("everyday");
  const [favorites, setFavorites] = useState([]);
  const [collapsed, setCollapsed] = useState({});
  useEffect(() => {
    AsyncStorage.getItem(ACTIVITY_KEY).then((raw) => { if (raw) setProfileId(raw); }).catch(() => {});
    AsyncStorage.getItem(FAVORITES_KEY).then((raw) => { if (raw) setFavorites(JSON.parse(raw)); }).catch(() => {});
    AsyncStorage.getItem(COLLAPSED_KEY).then((raw) => { if (raw) setCollapsed(JSON.parse(raw)); }).catch(() => {});
  }, []);
  const home = arrangeField({ groups: FIELD_GROUPS, profileId, favorites, collapsed });
  // A sighting mark on the Hunt map opens Sightings with its spot and time filled in.
  const [sightingPrefill, setSightingPrefill] = useState(null);
  useEffect(() => {
    if (openRequest?.tile) {
      setSightingPrefill(openRequest.tile === "sightings" && openRequest.prefill ? { ...openRequest.prefill, requestId: openRequest.id } : null);
      setOpen(openRequest.tile);
    }
  }, [openRequest?.id]);
  useBackLayer(open != null, () => setOpen(null));
  const close = () => {
    setOpen(null);
    setGuideSymbol("");
  };

  if (open === "pictures" || open === "first-aid") {
    return (
      <PictureGuide
        key={`${open}-${guideSymbol}`}
        onBack={close}
        backLabel="Field"
        initialDomain={open === "first-aid" ? "first-aid" : ""}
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

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <ScreenHeader title="Field" lead="Tools that work with no signal." />
      <View accessibilityRole="radiogroup" accessibilityLabel="Activity profile" style={styles.profileRow}>
        {ACTIVITY_PROFILES.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: profileId === item.id }}
            accessibilityLabel={`${item.label} profile`}
            onPress={() => { setProfileId(item.id); AsyncStorage.setItem(ACTIVITY_KEY, item.id).catch(() => {}); }}
            style={[styles.profileChip, profileId === item.id && styles.profileChipOn]}
          >
            <Text style={[styles.profileText, profileId === item.id && styles.profileTextOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      <Quiet>A profile reorders shortcuts. It does not turn tools off, and it is separate from Field, Sunlight, and Night.</Quiet>
      {/* The Library lives here and on its own tab: every book, manual, and document. */}
      <LibraryCard onPress={() => setOpen("library")} />
      {home.favorites.length ? (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.groupLabel}>FAVORITES</Text>
          <View style={styles.grid}>
            {home.favorites.map((tile) => (
              <Tile key={tile.id} tile={tile} favorite={favorites.includes(tile.id)} onPress={() => setOpen(tile.id)} onFavorite={() => {
                const next = toggleFavorite(favorites.length ? favorites : home.favorites.map((item) => item.id), tile.id);
                setFavorites(next);
                AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next)).catch(() => {});
              }} />
            ))}
          </View>
        </View>
      ) : null}
      {home.sections.map((group) => (
        <View key={group.id} style={styles.group}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: !group.collapsed }} accessibilityLabel={group.label} onPress={() => {
            const next = toggleCollapsed(collapsed, group.id);
            setCollapsed(next);
            AsyncStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)).catch(() => {});
          }} style={styles.groupHead}>
            <Text accessibilityRole="header" style={styles.groupLabel}>{group.label.toUpperCase()}</Text>
            <Ionicons name={group.collapsed ? "chevron-forward" : "chevron-down"} size={18} color={colors.muted} />
          </Pressable>
          {group.collapsed ? null : (
            <View style={styles.grid}>
              {group.tiles.map((tile) => (
                <Tile key={tile.id} tile={tile} favorite={favorites.includes(tile.id)} onPress={() => setOpen(tile.id)} onFavorite={() => {
                  const next = toggleFavorite(favorites, tile.id);
                  setFavorites(next);
                  AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next)).catch(() => {});
                }} />
              ))}
            </View>
          )}
        </View>
      ))}
      <Quiet>A picture is not a safe identification. Position stays off unless you turned it on.</Quiet>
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
        <Text style={[styles.tileSub, { color: display.muted, fontSize: display.size(13) }]}>Books, Army manuals, and your documents · Find · your place kept</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={display.muted} />
    </Pressable>
  );
}

function Tile({ tile, onPress, favorite = false, onFavorite }) {
  const display = useDisplay();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tile.label}
      accessibilityHint={tile.sub}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, webPointer, { borderColor: display.line }, pressed && styles.pressed]}
    >
      <View style={styles.tileTop}>
        <Ionicons name={tile.icon} size={22} color={colors.brassText} />
        {onFavorite ? (
          <Pressable accessibilityRole="button" accessibilityLabel={favorite ? `Remove ${tile.label} from favorites` : `Add ${tile.label} to favorites`} onPress={onFavorite} hitSlop={8} style={styles.star}>
            <Ionicons name={favorite ? "star" : "star-outline"} size={18} color={colors.brassText} />
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.tileLabel, { fontSize: display.size(16) }]}>{tile.label}</Text>
      <Text style={[styles.tileSub, { color: display.muted, fontSize: display.size(13) }]}>{tile.sub}</Text>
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
  group: { marginBottom: 6 },
  groupHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  groupLabel: { color: colors.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginBottom: 8, marginTop: 8 },
  profileRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  profileChip: { minHeight: 48, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  profileChipOn: { backgroundColor: colors.brass, borderColor: colors.brass },
  profileText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  profileTextOn: { color: colors.brassInk },
  star: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  tileTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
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
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 96,
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
    backgroundColor: colors.surface,
    padding: 14,
    gap: 6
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
