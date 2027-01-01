// Activity profiles reorganize shortcuts. They do not turn tools off, and they are
// not a display mode (Field / Sunlight / Night stays separate).

export const ACTIVITY_PROFILES = [
  { id: "everyday", label: "Everyday", leadGroup: "nav-env", suggest: ["identify", "weather", "radio", "calculator"] },
  { id: "hunting", label: "Hunting", leadGroup: "hunt-wild", suggest: ["wind", "sightings", "ballistics", "before"] },
  { id: "hiking", label: "Hiking", leadGroup: "nav-env", suggest: ["compass", "weather", "packs", "first-aid"] },
  { id: "survival", label: "Survival", leadGroup: "survival", suggest: ["first-aid", "identify", "weather", "radio"] },
  { id: "research", label: "Research", leadGroup: "instruments", suggest: ["pictures", "calculator", "learned", "compass"] },
  { id: "custom", label: "Custom", leadGroup: null, suggest: [] }
];

export const ACTIVITY_KEY = "yehsa.activity.v1";

export function activityProfile(id) {
  return ACTIVITY_PROFILES.find((item) => item.id === id) || ACTIVITY_PROFILES[0];
}

/**
 * Favorites first, then every group. The lead group of the profile is listed first.
 * Collapsed groups keep their header. No tile is removed.
 */
export function arrangeField({ groups, profileId = "everyday", favorites = null, collapsed = {} }) {
  const profile = activityProfile(profileId);
  const sections = [...(groups || [])];
  if (profile.leadGroup) {
    sections.sort((a, b) => Number(b.id === profile.leadGroup) - Number(a.id === profile.leadGroup));
  }
  const byId = new Map();
  for (const group of groups || []) {
    for (const tile of group.tiles || []) byId.set(tile.id, tile);
  }
  // A saved empty list means the person deliberately cleared Quick access.
  const chosen = Array.isArray(favorites) ? favorites : profile.suggest;
  const seen = new Set();
  const favTiles = [];
  for (const id of chosen) {
    const tile = byId.get(id);
    if (!tile || seen.has(tile.id)) continue;
    seen.add(tile.id);
    favTiles.push(tile);
  }
  return {
    profile,
    favorites: favTiles,
    sections: sections.map((group) => ({
      ...group,
      collapsed: collapsed?.[group.id] === true,
      tiles: group.tiles || []
    })),
    toolCount: byId.size
  };
}

export function toggleFavorite(favorites, id) {
  const list = Array.isArray(favorites) ? [...favorites] : [];
  const at = list.indexOf(id);
  if (at >= 0) list.splice(at, 1);
  else list.push(id);
  return list;
}

export function toggleCollapsed(collapsed, id) {
  return { ...(collapsed || {}), [id]: collapsed?.[id] !== true ? true : false };
}
