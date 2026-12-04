// Map chrome: live / cached / stale / unavailable, and how far a bottom sheet opens.
// No coordinates are included in the label.

export const LIVE_MS = 2 * 60 * 1000;
export const STALE_MS = 30 * 60 * 1000;

/**
 * What the map may claim about the picture and the position.
 * tilesReady: a pack or a local tile server is on this phone.
 * fixAt: when the current fix was observed (ms). 0 means there is no timestamp.
 */
const FRESH_ICON = {
  live: "radio-button-on-outline",
  cached: "time-outline",
  stale: "hourglass-outline",
  unavailable: "cloud-offline-outline"
};

function freshRow(key, label) {
  return { key, label, icon: FRESH_ICON[key] };
}

export function mapFreshness({ consent = false, status = "off", fixAt = 0, now = Date.now(), tilesReady = false, mapFailed = false } = {}) {
  if (mapFailed) return freshRow("unavailable", "Map unavailable");
  if (consent !== true) {
    return tilesReady
      ? freshRow("cached", "Map cached")
      : freshRow("unavailable", "Location unavailable");
  }
  if (status !== "locked" || !fixAt) {
    return tilesReady
      ? freshRow("cached", "Map cached")
      : freshRow("unavailable", "Position unavailable");
  }
  const age = Math.max(0, now - fixAt);
  if (age <= LIVE_MS) return freshRow("live", "Live");
  if (age <= STALE_MS) return freshRow("cached", "Cached");
  return freshRow("stale", "Stale");
}

// Heights of the hunt chrome that covers the map. They match the styles:
// hunt overlay top 12, banner minHeight 48, overlay gap 6, status row minHeight 64,
// hud marginBottom 8, field sheet peek 96. The map element is still edge to edge;
// this is the share that is not under the banner, the status strip, or the sheet.
export const HUNT_OVERLAY_TOP_DP = 12;
export const HUNT_BANNER_DP = 48;
export const HUNT_OVERLAY_GAP_DP = 6;
export const HUNT_STATUS_DP = 64;
export const HUNT_HUD_MARGIN_DP = 8;
export const HUNT_SHEET_PEEK_DP = 96;

export function huntTopChrome() {
  return HUNT_OVERLAY_TOP_DP + HUNT_BANNER_DP + HUNT_OVERLAY_GAP_DP + HUNT_STATUS_DP + HUNT_HUD_MARGIN_DP;
}

/**
 * Unobscured share of the content area when hunt panels are collapsed.
 * Subtracts the top banner and status strip as well as the sheet peek.
 * The map view itself stays edge to edge underneath those panels.
 */
export function huntMapShare({ contentHeight, sheetPeek = HUNT_SHEET_PEEK_DP, topChrome = huntTopChrome() } = {}) {
  const height = Number(contentHeight) || 0;
  if (height <= 0) return 0;
  const covered = Math.min(height, Math.max(0, topChrome) + Math.max(0, sheetPeek));
  return (height - covered) / height;
}

/** Content area from below the status bar to above the app's bottom nav. */
export function huntContentHeight(screenHeight, { statusBar = 24, systemNav = 48, tabBar = 78 } = {}) {
  return screenHeight - statusBar - systemNav - tabBar;
}

export function huntCoverageAt(screenWidth, screenHeight, insets = {}) {
  const content = huntContentHeight(screenHeight, insets);
  const topChrome = huntTopChrome();
  const sheetPeek = HUNT_SHEET_PEEK_DP;
  const share = huntMapShare({ contentHeight: content, sheetPeek, topChrome });
  return {
    width: screenWidth,
    height: screenHeight,
    content,
    topChrome,
    sheetPeek,
    unobscured: Math.max(0, Math.round(content - topChrome - sheetPeek)),
    share: Math.round(share * 1000) / 1000
  };
}

/** Wind or a stored legal-light rule: a word and an icon, never color alone. */
export function windFreshness(wind, now = Date.now()) {
  if (!wind?.ok) return freshRow("unavailable", "Unavailable");
  if (wind.stale) return freshRow("stale", "Stale");
  if (wind.source === "manual") {
    if (!wind.enteredAt) return freshRow("live", "Live");
    const age = Math.max(0, now - wind.enteredAt);
    if (age <= LIVE_MS) return freshRow("live", "Live");
    if (age <= STALE_MS) return freshRow("cached", "Cached");
    return freshRow("stale", "Stale");
  }
  return freshRow("cached", "Cached");
}

export function lightFreshness(light) {
  if (!light?.ok) return freshRow("unavailable", "Unavailable");
  return freshRow("cached", "Cached");
}

const FRACTIONS = [0.42, 0.72, 0.92];

/** Drag dy (px, down positive) picks the next sheet height. */
export function nextSheetFraction(current, dy) {
  const list = FRACTIONS;
  let index = list.findIndex((value) => Math.abs(value - current) < 0.02);
  if (index < 0) index = 1;
  if (dy < -24) index = Math.min(list.length - 1, index + 1);
  else if (dy > 24) index = Math.max(0, index - 1);
  return list[index];
}
