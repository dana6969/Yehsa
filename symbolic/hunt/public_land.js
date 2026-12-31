// Color-coded public land for the Hunt map (Jeff's hunting item 1). Data: USGS Protected Areas
// Database of the United States (PAD-US 4.1), "Fee Managers" service, a U.S. Government work
// (public domain). Fetched only while the layer is on and the Hunt map is open, for the map cells
// on screen, then saved on the phone with the date so it works with no signal. Refreshed when
// online and the saved copy is older than PUBLIC_LAND_REFRESH_DAYS.
//
// Only publicly owned land is asked for (owner type federal, state, local, regional district,
// joint, territorial or tribal). Private and non-profit land is filtered out on the server and
// again here, and no owner-name field is ever requested, so this is never a landowner layer.
// Public land is not permission: closures, refuges, parks, safety zones and agency rules apply.

import {
  cellBox, cellsCovering, clipPolygons, dateText, inPolygons, polygonFeature, polygonsFromGeometry, validPoint, withTimeout
} from "./hunt_geo.js";

export const PUBLIC_LAND_REFRESH_DAYS = 90; // PAD-US is updated about once a year
export const PUBLIC_LAND_MIN_ZOOM = 10;
export const PUBLIC_LAND_CELL_ZOOM = 12; // one saved cell is about 10 x 7 km in New England
export const PUBLIC_LAND_MAX_CELLS = 6;
export const PUBLIC_LAND_MAX_PAGES = 3;
export const PUBLIC_LAND_PAGE = 1000;
export const PUBLIC_LAND_CACHE_LIMIT = 300;
const DAY_MS = 86400000;

export const PUBLIC_LAND_SOURCE = {
  id: "padus-4.1-fee",
  url: "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Fee_Managers_PADUS/FeatureServer/0",
  title: "USGS Gap Analysis Project, Protected Areas Database of the United States (PAD-US) 4.1, Fee Managers",
  citation: "U.S. Geological Survey (USGS) Gap Analysis Project (GAP), 2025, Protected Areas Database of the United States (PAD-US) 4.1: U.S. Geological Survey data release, https://doi.org/10.5066/P96WBCHS",
  license: "U.S. Government work, public domain. Provided as is, no warranty (USGS terms).",
  checked: "2026-12-01"
};

// Owner types that are public. PVT (private), NGO (non-profit) and UNK (unknown) are never asked for.
export const PUBLIC_OWNER_TYPES = ["FED", "STAT", "LOC", "DIST", "JNT", "TERR", "TRIB"];
// The only fields ever requested. No Own_Name, Loc_Own, Loc_Mang, easement holder or comments.
export const PUBLIC_LAND_FIELDS = ["Own_Type", "Mang_Type", "Mang_Name", "Unit_Nm", "Pub_Access", "Des_Tp", "State_Nm", "Src_Date"];

// Map colors, each with a word so color is never the only signal.
export const CATEGORIES = [
  { id: "usfs", label: "National Forest (USFS)", color: "#4f9a3a" },
  { id: "blm", label: "Bureau of Land Management", color: "#e6c440" },
  { id: "fws", label: "National Wildlife Refuge (FWS)", color: "#2f9c94" },
  { id: "nps", label: "National Park Service", color: "#8a6bc0", note: "Hunting is not allowed in most national park units. Check the park's rules." },
  { id: "dod", label: "Military land", color: "#b5525a", note: "Military land: entry and hunting usually need base permission or are closed." },
  { id: "fed", label: "Other federal land", color: "#7f9a52" },
  { id: "state-wildlife", label: "State wildlife land", color: "#3c7fd6" },
  { id: "state-forest", label: "State forest or land", color: "#5b9bd5" },
  { id: "state-park", label: "State park", color: "#79b6e8", note: "State parks often limit or ban hunting. Check the park's rules." },
  { id: "local", label: "Town, city or county land", color: "#e0893c", note: "Town and county land often bans hunting or firearms. Check local rules." },
  { id: "other-public", label: "Other public land", color: "#a08b6a" },
  { id: "tribal", label: "Tribal land", color: "#8a5a3c", note: "Tribal land: the tribe's own permits and rules apply. State licenses usually are not enough." }
];

const ACCESS = {
  OA: "Open access (as recorded in PAD-US)",
  RA: "Restricted access: a permit, season or other limit applies",
  XA: "Closed to the public",
  UK: "Public access unknown"
};

export const NOT_PERMISSION = "Public land is not permission to hunt. Closures, refuges, parks, safety zones and agency rules still apply. Boundaries are approximate; signs and the managing agency win.";

export function categoryOf(props = {}) {
  const own = String(props.Own_Type || "").toUpperCase();
  const type = String(props.Mang_Type || "").toUpperCase();
  const name = String(props.Mang_Name || "").toUpperCase();
  const des = String(props.Des_Tp || "").toUpperCase();
  if (own === "TRIB" || type === "TRIB") return "tribal";
  if (type === "FED" || own === "FED") {
    if (name === "USFS") return "usfs";
    if (name === "BLM") return "blm";
    if (name === "FWS") return "fws";
    if (name === "NPS") return "nps";
    if (["DOD", "ARMY", "NAVY", "USAF", "USMC"].includes(name)) return "dod";
    return "fed";
  }
  if (type === "STAT" || own === "STAT") {
    if (name === "SFW") return "state-wildlife";
    if (name === "SPR" || des === "SP" || des === "SREC") return "state-park";
    return "state-forest";
  }
  if (type === "LOC" || own === "LOC") return "local";
  return "other-public";
}

export function categoryInfo(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES.find((c) => c.id === "other-public");
}

export function accessText(code) {
  return ACCESS[String(code || "UK").toUpperCase()] || ACCESS.UK;
}

export function isPublicOwner(props) {
  return PUBLIC_OWNER_TYPES.includes(String(props?.Own_Type || "").toUpperCase());
}

export function publicLandQueryUrl(box, { offset = 0, page = PUBLIC_LAND_PAGE } = {}) {
  const params = new URLSearchParams({
    where: `Own_Type IN (${PUBLIC_OWNER_TYPES.map((t) => `'${t}'`).join(",")})`,
    geometry: `${box.west.toFixed(6)},${box.south.toFixed(6)},${box.east.toFixed(6)},${box.north.toFixed(6)}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: PUBLIC_LAND_FIELDS.join(","),
    returnGeometry: "true",
    outSR: "4326",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0002",
    resultOffset: String(offset),
    resultRecordCount: String(page),
    orderByFields: "Unit_Nm",
    f: "geojson"
  });
  return `${PUBLIC_LAND_SOURCE.url}/query?${params.toString()}`;
}

function clean(text, max = 80) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

// One PAD-US GeoJSON page -> compact areas clipped to the cell. Anything not publicly owned is
// dropped; only the category, area name, access code, state and source date are kept.
export function areasFromGeoJson(json, box) {
  const out = [];
  for (const feature of json?.features || []) {
    const props = feature?.properties || {};
    if (!isPublicOwner(props)) continue;
    const polygons = clipPolygons(polygonsFromGeometry(feature.geometry), box);
    if (!polygons.length) continue;
    out.push({
      cat: categoryOf(props),
      name: clean(props.Unit_Nm) || categoryInfo(categoryOf(props)).label,
      access: ["OA", "RA", "XA", "UK"].includes(props.Pub_Access) ? props.Pub_Access : "UK",
      state: clean(props.State_Nm, 4),
      srcDate: clean(props.Src_Date, 12),
      polygons
    });
  }
  return out;
}

export async function fetchPublicLandCell(cell, { fetchImpl = globalThis.fetch, timeoutMs = 25000 } = {}) {
  if (typeof fetchImpl !== "function") return { ok: false, error: "no network" };
  const areas = [];
  let partial = false;
  try {
    for (let page = 0; page < PUBLIC_LAND_MAX_PAGES; page += 1) {
      const res = await withTimeout(fetchImpl, publicLandQueryUrl(cell.box, { offset: page * PUBLIC_LAND_PAGE }), timeoutMs);
      if (!res || !res.ok) return { ok: false, error: `the PAD-US service answered ${res?.status || "nothing"}` };
      const json = await res.json();
      if (json?.error) return { ok: false, error: "the PAD-US service refused the request" };
      areas.push(...areasFromGeoJson(json, cell.box));
      const count = (json?.features || []).length;
      const more = json?.exceededTransferLimit === true || json?.properties?.exceededTransferLimit === true || count >= PUBLIC_LAND_PAGE;
      if (!more) break;
      if (page === PUBLIC_LAND_MAX_PAGES - 1) partial = true;
    }
  } catch (error) {
    return { ok: false, error: /abort/i.test(String(error?.name || error)) ? "the PAD-US service took too long" : "no connection" };
  }
  return { ok: true, areas, partial };
}

export function publicLandCells(box, { zoom, max = PUBLIC_LAND_MAX_CELLS } = {}) {
  if (!box || !(zoom >= PUBLIC_LAND_MIN_ZOOM)) return [];
  return cellsCovering(box, PUBLIC_LAND_CELL_ZOOM, max).map((c) => ({ ...c, key: `PL-${c.z}-${c.x}-${c.y}` }));
}

export function cellFromKey(key) {
  const m = /^PL-(\d+)-(\d+)-(\d+)$/.exec(String(key || ""));
  if (!m) return null;
  const z = Number(m[1]); const x = Number(m[2]); const y = Number(m[3]);
  return { key, z, x, y, box: cellBox(z, x, y) };
}

export function isStale(entry, now = Date.now(), days = PUBLIC_LAND_REFRESH_DAYS) {
  return !entry || !Number.isFinite(entry.fetchedAt) || now - entry.fetchedAt > days * DAY_MS;
}

// storage: { get, put, list, remove } (same shape as the property-line store).
export function createPublicLandCache(storage, { now = () => Date.now(), fetchImpl = globalThis.fetch, limit = PUBLIC_LAND_CACHE_LIMIT } = {}) {
  const inflight = new Map();
  async function trim() {
    const all = await storage.list();
    if (all.length <= limit) return;
    all.sort((a, b) => (a.usedAt || 0) - (b.usedAt || 0));
    for (const item of all.slice(0, all.length - limit)) await storage.remove(item.key);
  }
  async function refresh(cell) {
    if (inflight.has(cell.key)) return inflight.get(cell.key);
    const job = (async () => {
      const got = await fetchPublicLandCell(cell, { fetchImpl });
      if (!got.ok) return { ok: false, error: got.error };
      const entry = { key: cell.key, fetchedAt: now(), usedAt: now(), areas: got.areas, partial: got.partial };
      await storage.put(cell.key, entry);
      await trim();
      return { ok: true, entry };
    })().finally(() => inflight.delete(cell.key));
    inflight.set(cell.key, job);
    return job;
  }
  // Areas for a view: saved cells at once, online fetches for missing or stale ones when allowed.
  async function areasFor(box, { zoom, online = true } = {}) {
    const cells = publicLandCells(box, { zoom });
    const out = { areas: [], cells: [], fetched: 0, failed: [], tooWide: !(zoom >= PUBLIC_LAND_MIN_ZOOM) };
    for (const cell of cells) {
      let entry = await storage.get(cell.key);
      let fresh = false;
      if (online && isStale(entry, now())) {
        const got = await refresh(cell);
        if (got.ok) { entry = got.entry; fresh = true; out.fetched += 1; } else out.failed.push(got.error);
      }
      if (entry) {
        if (!fresh) await storage.put(cell.key, { ...entry, usedAt: now() });
        out.areas.push(...entry.areas);
        out.cells.push({ key: cell.key, fetchedAt: entry.fetchedAt, partial: entry.partial });
      }
    }
    return out;
  }
  // "Save public land for offline": every cell in a box, a few at a time.
  async function saveBox(box, { max = 40 } = {}) {
    const cells = cellsCovering(box, PUBLIC_LAND_CELL_ZOOM, max).map((c) => ({ ...c, key: `PL-${c.z}-${c.x}-${c.y}` }));
    let saved = 0; const failed = [];
    for (const cell of cells) {
      const entry = await storage.get(cell.key);
      if (!isStale(entry, now())) { saved += 1; continue; }
      const got = await refresh(cell);
      if (got.ok) saved += 1; else failed.push(got.error);
    }
    return { cells: cells.length, saved, failed };
  }
  return { areasFor, refresh, saveBox, trim };
}

// Areas -> GeoJSON polygons with only { cat, name, access, color } for the map's fill layer.
export function publicLandGeoJson(areas) {
  return {
    type: "FeatureCollection",
    features: (areas || []).map((a) => polygonFeature(a.polygons, { cat: a.cat, name: a.name, access: a.access, color: categoryInfo(a.cat).color }))
  };
}

// MapLibre fill-color expression from the category table.
export function publicLandFillColor() {
  const expr = ["match", ["get", "cat"]];
  for (const c of CATEGORIES) expr.push(c.id, c.color);
  expr.push(categoryInfo("other-public").color);
  return expr;
}

// "What land is this?" for a tapped point or your position. Smallest matching area wins when
// areas overlap (a state wildlife area inside a national forest).
export function landAt(areas, point) {
  if (!validPoint(point)) return null;
  const hits = (areas || []).filter((a) => inPolygons(point.longitude, point.latitude, a.polygons));
  if (!hits.length) return null;
  const size = (a) => a.polygons.reduce((s, p) => s + p[0].length, 0);
  hits.sort((a, b) => size(a) - size(b));
  const a = hits[0];
  const info = categoryInfo(a.cat);
  return {
    name: a.name,
    category: info.label,
    color: info.color,
    access: accessText(a.access),
    note: info.note || "",
    srcDate: a.srcDate,
    text: `${a.name} · ${info.label}. ${accessText(a.access)}.${info.note ? ` ${info.note}` : ""}`
  };
}

export function publicLandNote(result) {
  if (!result) return "";
  if (result.tooWide) return "Zoom in to see public land.";
  if (!result.cells.length) {
    if (result.failed.length) return `Public land could not load (${result.failed[0]}) and none is saved for this spot.`;
    return "No public land saved here yet.";
  }
  const oldest = Math.min(...result.cells.map((c) => c.fetchedAt));
  const partial = result.cells.some((c) => c.partial) ? " Some small areas in busy places were left out." : "";
  const offline = result.failed.length && !result.fetched ? " Offline: showing the copy saved on this phone." : "";
  return `Public land from USGS PAD-US 4.1, saved ${dateText(oldest)}. ${NOT_PERMISSION}${partial}${offline}`;
}

export function publicLandLegend() {
  return CATEGORIES.map((c) => ({ id: c.id, label: c.label, color: c.color }));
}
