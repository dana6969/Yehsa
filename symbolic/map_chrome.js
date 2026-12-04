// Map chrome: live / cached / stale / unavailable, and how far a bottom sheet opens.
// No coordinates are included in the label.

export const LIVE_MS = 2 * 60 * 1000;
export const STALE_MS = 30 * 60 * 1000;

/**
 * What the map may claim about the picture and the position.
 * tilesReady: a pack or a local tile server is on this phone.
 * fixAt: when the current fix was observed (ms). 0 means there is no timestamp.
 */
export function mapFreshness({ consent = false, status = "off", fixAt = 0, now = Date.now(), tilesReady = false, mapFailed = false } = {}) {
  if (mapFailed) return { key: "unavailable", label: "Map unavailable" };
  if (consent !== true) {
    return tilesReady
      ? { key: "cached", label: "Map cached" }
      : { key: "unavailable", label: "Location unavailable" };
  }
  if (status !== "locked" || !fixAt) {
    return tilesReady
      ? { key: "cached", label: "Map cached" }
      : { key: "unavailable", label: "Position unavailable" };
  }
  const age = Math.max(0, now - fixAt);
  if (age <= LIVE_MS) return { key: "live", label: "Live" };
  if (age <= STALE_MS) return { key: "cached", label: "Cached" };
  return tilesReady ? { key: "stale", label: "Stale" } : { key: "stale", label: "Stale" };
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
