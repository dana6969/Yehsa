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

/**
 * Share of the content area left for the map when the hunt sheet is collapsed.
 * The sheet floats over the bottom edge, so the map itself stays edge to edge.
 */
export function huntMapShare({ contentHeight, sheetPeek = 96 } = {}) {
  const height = Number(contentHeight) || 0;
  if (height <= 0) return 0;
  const peek = Math.min(height, Math.max(0, sheetPeek));
  return (height - peek) / height;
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
