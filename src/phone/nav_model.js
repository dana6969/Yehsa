// Navigation model for the Yehsa phone shell.
// Pure JavaScript with no React Native imports, so node tests can load it.
// The shell keeps its custom tab host. This adds a small screen stack, an
// emergency overlay flag, and one place that decides what the back key does.
// None of this is on the knowledge path (getMappedAction never loads it).

export const TAB_IDS = ["ask", "map", "field", "people", "library"];

export const TABS = [
  { id: "ask", label: "Ask", icon: "chatbubble-ellipses" },
  { id: "map", label: "Map", icon: "map" },
  { id: "field", label: "Field", icon: "compass" },
  { id: "people", label: "Connect", icon: "people" },
  { id: "library", label: "Library", icon: "library" }
];

// Settings (the header gear): seven expandable categories. Every item says where it goes:
//   { kind: "screen", screen }               a screen on the stack (rendered by YehsaApp.js)
//   { kind: "tab", target, tile?, request? } a tab, optionally a Field tool (tile) or a tab sheet
//   { kind: "sos" }                          the emergency overlay
// Nothing here is a placeholder: test_settings_nav.mjs checks every item reaches a real screen.
export const SETTINGS_CATEGORIES = [
  {
    id: "appearance",
    label: "Appearance",
    icon: "color-palette-outline",
    hint: "Field, Sunlight, Night · Red or Amber · text size",
    items: [
      { id: "display", label: "Display and accessibility", hint: "Field, Sunlight, Night · Red or Amber night color · larger text", words: "display night sunlight field mode red amber color colour text size larger accessibility contrast dark theme", go: { kind: "screen", screen: "display" } }
    ]
  },
  {
    id: "privacy-security",
    label: "Privacy & Security",
    icon: "shield-checkmark-outline",
    hint: "Privacy, permissions, location, chat keys, pledge",
    items: [
      { id: "privacy", label: "Privacy", hint: "Nothing leaves the phone unless you approve", words: "privacy data share upload", go: { kind: "screen", screen: "privacy" } },
      { id: "actions", label: "What I may do", hint: "Permission toggles", words: "actions settings permissions allow approve", go: { kind: "screen", screen: "actions" } },
      { id: "location", label: "Location and consent", hint: "Off until you turn it on", words: "location position consent gps lock share coordinates", go: { kind: "screen", screen: "location" } },
      { id: "keys", label: "Chat keys and security", hint: "Your key fingerprint, backup, and resets", words: "keys chat keys fingerprint security safety number encryption reset backup export import transfer new phone", go: { kind: "screen", screen: "keys" } },
      { id: "trust", label: "No-account pledge", hint: "What Yehsa never collects", words: "pledge account privacy data collect trust", go: { kind: "screen", screen: "trust" } }
    ]
  },
  {
    id: "intelligence",
    label: "Intelligence & Learning",
    icon: "bulb-outline",
    hint: "Helpers, optional models, learned notes, indexing",
    items: [
      { id: "helpers", label: "Helpers", hint: "Each helper has a visible off-switch", words: "helpers voice microphone mic radio off switch toggles", go: { kind: "screen", screen: "helpers" } },
      { id: "offlinechat", label: "Offline chat", hint: "Read your notes, calculate, or install a model for use without internet", words: "offline ai local private model llm airplane mode", go: { kind: "screen", screen: "offlinechat" } },
      { id: "models", label: "Models and Yehsa AI", hint: "Optional. Off by default", words: "models model ai provider key optional", go: { kind: "screen", screen: "models" } },
      { id: "learned", label: "Learned notes", hint: "Kept on this phone", words: "learned notes memory learning remember", go: { kind: "screen", screen: "learned" } },
      { id: "memory", label: "Conversational memory", hint: "Inspect, correct, delete, or roll back what this phone learned", words: "conversational memory relations provenance rollback inspect delete correct lesson import", go: { kind: "screen", screen: "memory" } },
      { id: "diagnostics", label: "Ask diagnostics", hint: "Which engine answered, and the last errors kept on this phone", words: "diagnostics engine error log ask timeout reason", go: { kind: "screen", screen: "diagnostics" } },
      { id: "indexing", label: "Library and indexing", hint: "Word and meaning index for each book · Library", words: "library books index indexing reindex re-index meaning word progress scripture bible texts", go: { kind: "tab", target: "library", tile: "library" } },
      { id: "passages", label: "Also in your library", hint: "Show quotes from your books below answers, even offline.", words: "also in your library passages quotes grounded integrated ai answer books documents switch toggle helpers", go: { kind: "screen", screen: "helpers" } },
      { id: "reasoning", label: "Reasoning across books (experimental)", hint: "Compare quotes across books offline. Conclusions follow strict rules.", words: "reasoning across books experimental compare agree disagree verdict quotes helpers switch toggle", go: { kind: "screen", screen: "helpers" } }
    ]
  },
  {
    id: "connectivity",
    label: "Connectivity & Communication",
    icon: "radio-outline",
    hint: "Hotspot and mesh, radio, trusted devices, Online and Nearby",
    items: [
      { id: "hotspot", label: "Hotspot and mesh", hint: "Sharing a connection, and what the mesh does offline", words: "hotspot wifi tether share network mesh", go: { kind: "screen", screen: "hotspot" } },
      { id: "radio", label: "Radio, scan and connection status", hint: "Check your connection. Bluetooth permission is requested when you tap Scan.", words: "radio bluetooth ble permissions scan connection status diagnostics link peers", go: { kind: "tab", target: "people", request: "scan" } },
      { id: "trusted", label: "Trusted devices and pairing", hint: "Pair a device or scan a QR code in Connect", words: "trusted devices pairing pair qr contacts people chat safety number code", go: { kind: "tab", target: "people", request: "pair" } },
      { id: "messages", label: "Online and Nearby messages", hint: "Manage Online and Nearby in Connect. Both start off.", words: "online nearby bluetooth offline phone to phone relay relays internet messages messaging delivery status practice contact", go: { kind: "tab", target: "people", request: "messages" } },
      { id: "disappearing", label: "Disappearing messages", hint: "In Connect, open a chat and tap Disappearing.", words: "disappearing disappear timer expire expiring delete self destruct ephemeral messages", go: { kind: "tab", target: "people", request: "messages" } }
    ]
  },
  {
    id: "emergency",
    label: "Emergency & Safety",
    icon: "medkit-outline",
    hint: "Family card, contacts and medicines, satellite SOS",
    items: [
      { id: "family", label: "Family card", hint: "ICE contacts and medicines, also in Kit and SOS", words: "family card emergency contacts ice medications medicines medical allergies", go: { kind: "screen", screen: "family" } },
      { id: "satsos", label: "Satellite SOS", hint: "How your phone's own satellite SOS works, and which phones have it", words: "satellite sos iphone pixel messages no signal compatibility device", go: { kind: "screen", screen: "satsos" } },
      { id: "sos", label: "Emergency screen", hint: "The same screen as the SOS button", words: "sos emergency help 911 112 cpr bleeding", go: { kind: "sos" } }
    ]
  },
  {
    id: "storage",
    label: "Storage & Data",
    icon: "server-outline",
    hint: "Space by category, downloads, maps, backup, index",
    items: [
      { id: "storage", label: "Storage use", hint: "Storage by category and indexing progress", words: "storage space usage size free disk index progress", go: { kind: "screen", screen: "storage" } },
      { id: "downloads", label: "Downloaded books", hint: "Sizes on this phone; remove to free space", words: "downloaded downloads books documents remove delete undownload storage space free", go: { kind: "screen", screen: "downloads" } },
      { id: "mappacks", label: "Map packs and areas", hint: "Offline map storage · on the Map", words: "map packs areas tiles elevation offline maps storage", go: { kind: "tab", target: "map", request: "layers" } },
      { id: "imports", label: "Import books and Kiwix files", hint: "EPUB, TXT, and ZIM from this phone", words: "import epub txt zim kiwix file add book", go: { kind: "screen", screen: "imports" } },
      { id: "backup", label: "Back up learned notes", hint: "Export or import your notes as a file", words: "backup back up export import restore file notes", go: { kind: "screen", screen: "learned" } },
      { id: "transfer", label: "Move Yehsa to a new phone", hint: "Passphrase-locked file for a new phone", words: "transfer move backup export import new phone restore migrate", go: { kind: "screen", screen: "transfer" } }
    ]
  },
  {
    id: "about",
    label: "About & Transparency",
    icon: "information-circle-outline",
    hint: "What Yehsa did, trust pledge, tests, version, AI speed test",
    items: [
      { id: "did", label: "What Yehsa did", hint: "Action log and undo", words: "log undo history did actions", go: { kind: "screen", screen: "did" } },
      { id: "about", label: "Trust pledge and test results", hint: "The pledge and the 411-question test", words: "about trust pledge test results eval score", go: { kind: "screen", screen: "about" } },
      { id: "build", label: "Version and build", hint: "App version, build number, and runtime", words: "version build number about update runtime developer", go: { kind: "screen", screen: "build" } },
      { id: "licenses", label: "Licenses", hint: "Third-party notices and data credits", words: "licenses license credits third party notices attribution copyright open source data", go: { kind: "screen", screen: "licenses" } },
      { id: "bench", label: "AI speed test (airplane mode)", hint: "Check offline speed, memory, storage, and accuracy.", words: "ai speed test benchmark bench airplane offline timing performance memory ram accuracy developer", go: { kind: "screen", screen: "bench" } }
    ]
  }
];

// Every Settings item, flat, with its category id. MORE_ITEMS is the same list (its older name).
export const SETTINGS_ITEMS = SETTINGS_CATEGORIES.flatMap((cat) => cat.items.map((item) => ({ ...item, category: cat.id, categoryLabel: cat.label })));
export const MORE_ITEMS = SETTINGS_ITEMS;

const SEARCH_STOP = new Set(["the", "and", "my", "to", "of", "for", "an", "in", "on", "settings", "setting", "open", "show", "me"]);
function searchText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/\s+/g, " ");
}

function settingsWords(text) {
  return searchText(text).replace(/[–—’“”·]/g, " ").replace(/[^a-z0-9 \u0080-\uffff-]+/g, " ").split(/[\s-]+/).filter((w) => (w.length > 1 || /[^\x00-\x7f]/.test(w)) && !SEARCH_STOP.has(w));
}

/**
 * Settings search across every category and item. Each query word has to match a word of the item's
 * label, hint, search words or category name (as a prefix, or without a plural s).
 * Returns the categories that have a match, each with only its matching items.
 */
export function searchSettings(query, categories = SETTINGS_CATEGORIES) {
  const words = settingsWords(query);
  if (!words.length) return categories;
  const out = [];
  for (const cat of categories) {
    const items = cat.items.filter((item) => {
      const hay = settingsWords(`${item.label} ${item.hint || ""} ${item.words || ""} ${cat.label} ${item.id}`);
      return words.every((w) => hay.some((h) => h.startsWith(w) || h === w.replace(/s$/, "")));
    });
    if (items.length) out.push({ ...cat, items });
  }
  return out;
}

/** What one Settings item does, as shell actions (same shape as destinationActions). */
export function settingsActions(item) {
  const go = item?.go;
  if (!go) return [];
  if (go.kind === "sos") return [{ type: "openSos" }];
  if (go.kind === "screen") return [{ type: "push", screen: go.screen }];
  if (go.kind === "tab") return [{ type: "tab", tab: go.target }];
  return [];
}

export const SCREEN_TITLES = {
  more: "Settings",
  display: "Display",
  privacy: "Privacy",
  helpers: "Helpers",
  actions: "What I may do",
  did: "What Yehsa did",
  family: "Family card",
  location: "Location",
  models: "Models",
  offlinechat: "Offline chat",
  learned: "Learned notes",
  memory: "Conversational memory",
  diagnostics: "Ask diagnostics",
  downloads: "Downloaded books",
  imports: "Import books",
  storage: "Storage use",
  keys: "Chat keys",
  transfer: "Move Yehsa to a new phone",
  satsos: "Satellite SOS",
  hotspot: "Hotspot and mesh",
  trust: "Trust",
  about: "About",
  build: "Version and build",
  licenses: "Licenses",
  bench: "AI speed test"
};

export const STACK_SCREENS = Object.keys(SCREEN_TITLES);

export function initialNav() {
  return { tab: "ask", stack: [], sos: false, command: false };
}

export function topScreen(state) {
  const stack = state?.stack || [];
  return stack.length ? stack[stack.length - 1] : null;
}

// The label a Back control shows: the screen you return to.
export function backLabel(state, tabs = TABS) {
  const stack = state?.stack || [];
  if (stack.length > 1) return SCREEN_TITLES[stack[stack.length - 2]] || "Back";
  const tab = tabs.find((item) => item.id === state?.tab);
  return tab ? tab.label : "Back";
}

export function navReduce(state, action) {
  const current = state || initialNav();
  switch (action?.type) {
    case "tab": {
      if (typeof action.tab !== "string" || !action.tab) return current;
      return { ...current, tab: action.tab, stack: [], command: false };
    }
    case "push": {
      if (!STACK_SCREENS.includes(action.screen)) return current;
      if (topScreen(current) === action.screen) return current;
      // More always starts its own stack. Other screens stack on top of what is open.
      const stack = action.screen === "more" ? ["more"] : [...current.stack.filter((id) => id !== action.screen), action.screen];
      return { ...current, stack, command: false };
    }
    case "pop":
      return { ...current, stack: current.stack.slice(0, -1) };
    case "closeStack":
      return { ...current, stack: [] };
    case "openSos":
      // The overlay sits above everything. The screen underneath stays as it was.
      return { ...current, sos: true, command: false };
    case "closeSos":
      return { ...current, sos: false };
    case "openCommand":
      return current.sos ? current : { ...current, command: true };
    case "closeCommand":
      return { ...current, command: false };
    default:
      return current;
  }
}

// What the Android back key does, in order. A screen-level layer (an open
// sheet or subview) gets the key first through the shell's layer list; this
// is what happens when no layer took it.
export function backAction(state) {
  const current = state || initialNav();
  if (current.sos) return { handled: true, state: navReduce(current, { type: "closeSos" }) };
  if (current.command) return { handled: true, state: navReduce(current, { type: "closeCommand" }) };
  if (current.stack.length) return { handled: true, state: navReduce(current, { type: "pop" }) };
  if (current.tab !== (current.home || "ask")) return { handled: true, state: navReduce(current, { type: "tab", tab: current.home || "ask" }) };
  return { handled: false, state: current };
}

// Last-in, first-out handlers registered by open sheets and subviews.
export function createBackLayers() {
  const layers = [];
  return {
    push(handler) {
      layers.push(handler);
      return () => {
        const index = layers.lastIndexOf(handler);
        if (index >= 0) layers.splice(index, 1);
      };
    },
    run() {
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        if (layers[index]() === true) return true;
      }
      return false;
    },
    size() {
      return layers.length;
    }
  };
}

// "Ask or go" destinations. Words are what a person might type.
const BASE_DESTINATIONS = [
  { id: "ask", label: "Ask", kind: "tab", words: "ask chat question yehsa talk" },
  { id: "map", label: "Navigate", kind: "tab", words: "map navigate gps waypoint track land terrain" },
  { id: "layers", label: "Map layers and packs", kind: "tab", target: "map", words: "layers packs elevation import declination download offline" },
  { id: "hunt", label: "Hunt view on the map", kind: "tab", target: "map", words: "hunt hunting hud legal light wind deer" },
  { id: "field", label: "Field tools", kind: "tab", words: "field tools" },
  { id: "pictures", label: "Pictures", kind: "tab", target: "field", tile: "pictures", words: "pictures picture guide plants knots photos images" },
  { id: "compass", label: "Compass", kind: "tab", target: "field", tile: "compass", words: "compass bearing course distance declination" },
  { id: "sun", label: "Sun times", kind: "tab", target: "field", tile: "sun", words: "sun sunrise sunset daylight" },
  { id: "morse", label: "Morse", kind: "tab", target: "field", tile: "morse", words: "morse code signal" },
  { id: "timers", label: "Timers", kind: "tab", target: "field", tile: "timers", words: "timer countdown clock" },
  { id: "calculator", label: "Calculator", kind: "tab", target: "field", tile: "calculator", words: "calculator math units convert" },
  { id: "before", label: "Before you go", kind: "tab", target: "field", tile: "before", words: "before trip plan checklist" },
  { id: "first-aid", label: "First-aid pictures", kind: "tab", target: "field", tile: "first-aid", words: "first aid splint burn" },
  { id: "people", label: "Connect", kind: "tab", words: "people connect contacts chat friends message party online nearby bluetooth disappearing practice pairing pair" },
  { id: "scan", label: "Scan and radio", kind: "tab", target: "people", words: "scan radio mesh bluetooth peers pair" },
  { id: "sos", label: "Emergency", kind: "sos", words: "sos emergency help 911 112 cpr bleeding satellite" },
  { id: "library", label: "Library", kind: "tab", target: "library", tile: "library", words: "library books read reader scripture bible manuals documents texts find index" },
  { id: "settings", label: "Settings", kind: "screen", screen: "more", words: "settings more preferences options" },
  { id: "display", label: "Display", kind: "screen", words: "display night sunlight red amber text size contrast dark mode" },
  { id: "privacy", label: "Privacy", kind: "screen", words: "privacy data share upload" },
  { id: "helpers", label: "Helpers", kind: "screen", words: "helpers voice microphone radio off switch" },
  { id: "location", label: "Location and consent", kind: "screen", words: "location position consent gps lock share coordinates" },
  { id: "actions", label: "What I may do", kind: "screen", words: "actions settings permissions allow" },
  { id: "did", label: "What Yehsa did", kind: "screen", words: "log undo history did" },
  { id: "models", label: "Models", kind: "screen", words: "models model ai provider key" },
  { id: "learned", label: "Learned notes", kind: "screen", words: "learned notes memory" },
  { id: "imports", label: "Import books", kind: "screen", words: "import epub txt zim kiwix" },
  { id: "storage", label: "Storage use", kind: "screen", words: "storage space usage size free" },
  { id: "build", label: "Version and build", kind: "screen", words: "version build number" },
  { id: "licenses", label: "Licenses", kind: "screen", words: "licenses license credits third party notices attribution copyright" },
  { id: "downloads", label: "Downloaded books", kind: "screen", words: "downloaded downloads books documents remove delete undownload storage space free" },
  { id: "keys", label: "Chat keys", kind: "screen", words: "keys chat keys fingerprint security backup export import transfer new phone" },
  { id: "transfer", label: "Move Yehsa to a new phone", kind: "screen", words: "transfer move backup export import new phone restore" },
  { id: "family", label: "Family card", kind: "screen", words: "family card contacts medical" },
  { id: "satsos", label: "Satellite SOS guide", kind: "screen", words: "satellite sos iphone pixel messages no signal" },
  { id: "hotspot", label: "Hotspot and mesh", kind: "screen", words: "hotspot wifi tether share network" },
  { id: "trust", label: "No-account pledge", kind: "screen", words: "pledge account privacy data collect trust" },
  { id: "identify", label: "Identify a plant from a photo", kind: "tab", target: "field", tile: "identify", words: "identify camera photo plant id" },
  { id: "about", label: "About", kind: "screen", words: "about trust pledge test" }
];

// Every unique field tool and Settings row is reachable from Ask or go.
// Field aliases reuse FieldPane's own navigation instead of guessing a screen.
const FIELD_COMMANDS = [
  ["weather","Weather","forecast barometer"],
  ["elevation","Elevation and terrain","elevation terrain map"],
  ["declination","Declination","magnetic true compass"],
  ["huntmap","Hunt map","hunt hunting map"],
  ["wind","Wind and scent","wind scent cone"],
  ["marks","Hunt marks","stands trails bedding waypoint"],
  ["sightings","Sightings","wildlife log"],
  ["ballistics","Ballistics","ballistics tool"],
  ["legal","Legal light","hunting legal light"],
  ["deer","Deer movement estimate","deer activity"],
  ["blood","Blood trail","hunt trail"],
  ["dressing","Field dressing pictures","field dressing guide"],
  ["connect","Connect messages","messages people"],
  ["radio","Weather radio","radio weather"],
  ["kit","Kit","pack checklist expiry"],
  ["packs","Offline map packs","map download offline area"]
].map(([id,label,words]) => ({id,label,words,kind:"tab",target:"field",tile:id}));
const known = new Map([...BASE_DESTINATIONS,...FIELD_COMMANDS].map(d=>[d.id,d]));
const settingCommands = SETTINGS_ITEMS.filter(item=>item.go).flatMap(item=>{
  const prior=known.get(item.id);
  const sameRoute=prior && JSON.stringify(destinationActions(prior))===JSON.stringify(settingsActions(item))
    && prior.tile===item.go.tile && prior.request===item.go.request;
  if (sameRoute) return [];
  return [{
    id:prior ? "settings-"+item.id : item.id,label:item.label,words:[item.words||"",item.hint||""].join(" "),
    kind:item.go.kind,screen:item.go.screen,target:item.go.target,tile:item.go.tile,request:item.go.request
  }];
});
export const DESTINATIONS = [...BASE_DESTINATIONS,...FIELD_COMMANDS,...settingCommands];

// Field uses shorter titles than the command list. Accept either title.
const fieldAliases = {
  map: "Map, waypoints and routes", wind: "Wind", marks: "Marks",
  dressing: "Field dressing", "first-aid": "First aid", identify: "Identify",
  pictures: "Pictures guide", satsos: "Satellite SOS", radio: "Radio",
  scan: "Scan and pairing", downloads: "Downloads"
};
const exactCommands = new Map(DESTINATIONS.map(item => [searchText(item.label), item]));
for (const item of DESTINATIONS) {
  if (fieldAliases[item.id]) exactCommands.set(searchText(fieldAliases[item.id]), item);
}

export function filterDestinations(query, limit = 6) {
  const text = searchText(query);
  if (!text) return DESTINATIONS.slice(0, limit);
  const exact = exactCommands.get(text);
  const parts = text.split(/\s+/).filter(Boolean);
  const scored = DESTINATIONS.map((item) => {
    if (item === exact) return { item, score: Infinity };
    const hay = searchText(`${item.label} ${item.words}`);
    let score = 0;
    for (const part of parts) {
      if (item.label.toLowerCase().startsWith(part)) score += 3;
      else if (hay.split(/\s+/).some((word) => word.startsWith(part))) score += 2;
    }
    return { item, score };
  }).filter((entry) => entry.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.item);
}

// A destination becomes one or two shell actions.
export function destinationActions(destination) {
  if (!destination) return [];
  if (destination.kind === "sos") return [{ type: "openSos" }];
  if (destination.kind === "screen") return [{ type: "push", screen: destination.screen || destination.id }];
  return [{ type: "tab", tab: destination.target || destination.id }];
}

// Text that reads like a question goes to Ask instead of a destination.
export function looksLikeQuestion(query) {
  const text = String(query || "").trim();
  if (!text) return false;
  if (/[?？؟]$/.test(text)) return true;
  const normalized = searchText(text);
  if (exactCommands.has(normalized)) return false;
  if (text.split(/\s+/).length >= 3) return true;
  return /^(how|what|why|when|where|which|who|can|should|is|are|do|does)\b/i.test(text);
}
