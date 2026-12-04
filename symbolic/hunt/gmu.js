// State hunting units (wildlife management units, districts or zones) linked to each state's
// official regulations (Jeff's hunting item 2). Boundaries come from each state wildlife agency's
// own public map service. Where the agency's terms allow redistribution, a simplified copy is
// built into the app (symbolic/hunt/gmu_data/); where they do not say, or say no, each phone
// downloads the units once from the agency itself, only after the person taps Download, and
// keeps them with the date for offline use.
//
// Yehsa never states a season date, bag limit or other rule as fact here. A unit card says which
// unit you are in, where the boundary came from and when, and links to the agency's official
// regulations page, checked on the date shown. The rules are the agency's to state.

import { dateText, inPolygons, labelSpot, polygonsFromGeometry, ringLineFeatures, validPoint, withTimeout } from "./hunt_geo.js";

export const REGS_NOTICE = "Yehsa does not state seasons, bag limits or other rules. Read the official regulations for this unit before you hunt. They change every year.";
export const BOUNDARY_NOTICE = "Unit lines on the map are simplified and approximate. The written boundary description in the regulations is the legal line.";

// mode: "bundled" (a copy ships in the app; the agency's terms allow it) or "download" (each
// phone fetches from the agency after the person asks). field: the unit id field. where: rows kept.
export const GMU_SOURCES = [
  {
    state: "ME", name: "Maine", unitWord: "Wildlife Management District", short: "WMD",
    agency: "Maine Department of Inland Fisheries and Wildlife",
    url: "https://services1.arcgis.com/RbMX0mRVOFNTdLzd/arcgis/rest/services/WMD/FeatureServer/0",
    field: "IDENTIFIER", linkFields: { map: "MapPDF", description: "DescriptionPDF" }, where: "1=1",
    mode: "bundled", simplifyDeg: 0.001,
    terms: "May be used and redistributed without written permission from MDIFW, but may not be sold. Reference only, not for legal boundary determinations (MDIFW terms, read 2026-12-01).",
    regs: { title: "Maine IFW Hunting Laws & Rules", url: "https://www.maine.gov/ifw/hunting-trapping/hunting/laws-rules/", checked: "2026-12-01" }
  },
  {
    state: "PA", name: "Pennsylvania", unitWord: "Wildlife Management Unit", short: "WMU",
    agency: "Pennsylvania Game Commission",
    url: "https://services1.arcgis.com/k8yxvICm95iIFicb/arcgis/rest/services/PGC_Boundaries/FeatureServer/301",
    field: "wmu_id", where: "wmu_status='Active'",
    mode: "bundled",
    terms: "PGC data; the PGC must be cited in any derived product and modifications described (PGC terms, read 2026-12-01). Yehsa's copy is simplified to about 30 m and keeps only the unit id.",
    regs: { title: "Pennsylvania Game Commission Regulations", url: "https://www.pa.gov/agencies/pgc/huntingandtrapping/regulations", checked: "2026-12-01" }
  },
  {
    state: "NH", name: "New Hampshire", unitWord: "Wildlife Management Unit", short: "WMU",
    agency: "New Hampshire Fish and Game Department",
    url: "https://services8.arcgis.com/hg1B9Egwk1I5p300/arcgis/rest/services/WMU/FeatureServer/0",
    field: "WMU", where: "1=1",
    mode: "download",
    terms: "Published by NH Fish and Game for public use; not intended for legal use. No redistribution terms published, so each phone downloads from NH Fish and Game.",
    regs: { title: "NH Fish and Game Laws and Rules (Hunting Digest)", url: "https://www.wildlife.nh.gov/laws-and-rules", checked: "2026-12-01" }
  },
  {
    state: "VT", name: "Vermont", unitWord: "Wildlife Management Unit", short: "WMU",
    agency: "Vermont Fish and Wildlife Department (ANR)",
    url: "https://anrmaps.vermont.gov/arcgis/rest/services/Open_Data/OPENDATA_ANR_BOUNDARIES_SP_NOCACHE_v2/MapServer/164",
    field: "BOUNDARY", where: "1=1",
    mode: "download",
    terms: "Vermont ANR open data service. No redistribution terms found, so each phone downloads from Vermont ANR.",
    regs: { title: "Vermont Fish & Wildlife Hunting Regulations", url: "https://vtfishandwildlife.com/hunt/hunting-regulations", checked: "2026-12-01" }
  },
  {
    state: "MA", name: "Massachusetts", unitWord: "Wildlife Management Zone", short: "WMZ",
    agency: "MassWildlife (MA Executive Office of Energy and Environmental Affairs)",
    url: "https://services1.arcgis.com/7iJyYTjCtKsZS1LR/arcgis/rest/services/WildlifeManagementZones/FeatureServer/0",
    field: "DMZ", where: "1=1",
    mode: "download",
    terms: "Published by MA EEA for MassWildlife. No license text published, so each phone downloads from the state service.",
    regs: { title: "Mass.gov Hunting Regulations", url: "https://www.mass.gov/hunting-regulations", checked: "2026-12-01" }
  },
  {
    state: "CT", name: "Connecticut", unitWord: "Deer and Turkey Management Zone", short: "Zone",
    agency: "Connecticut Department of Energy and Environmental Protection",
    url: "https://services1.arcgis.com/FjPcSmEFuDYlIdKC/arcgis/rest/services/Deer_Turkey_Management_Zones/FeatureServer/0",
    field: "zone", where: "1=1",
    mode: "download",
    terms: "Published by CT DEEP. No license text published, so each phone downloads from CT DEEP.",
    regs: { title: "2026 Connecticut Hunting and Trapping Guide", url: "https://portal.ct.gov/deep/hunting/2026-connecticut-hunting-and-trapping-guide", checked: "2026-12-01" }
  },
  {
    state: "NY", name: "New York", unitWord: "Wildlife Management Unit", short: "WMU",
    agency: "New York State Department of Environmental Conservation",
    url: "https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/Wildlife_Management_Units/FeatureServer/0",
    field: "UNIT", where: "1=1",
    mode: "download",
    terms: "NYS DEC asks to be credited and does not allow secondary distribution, so Yehsa never ships a copy; each phone downloads from NYS DEC.",
    regs: { title: "NYSDEC Hunting", url: "https://dec.ny.gov/things-to-do/hunting", checked: "2026-12-01" }
  }
];

// Map-pack states with no unit source added yet. Their agency is still named so the person
// knows where to look; nothing is guessed.
export const GMU_GAPS = [
  { state: "RI", name: "Rhode Island", note: "Rhode Island does not use statewide hunting units in a public map service Yehsa found. Check RI DEM Fish and Wildlife." },
  { state: "CO", name: "Colorado", note: "Not added yet. Colorado Parks and Wildlife publishes GMUs; check CPW." },
  { state: "ID", name: "Idaho", note: "Not added yet. Check Idaho Fish and Game for hunt units." },
  { state: "MI", name: "Michigan", note: "Not added yet. Check the Michigan DNR for deer management units." },
  { state: "MN", name: "Minnesota", note: "Not added yet. Check the Minnesota DNR for deer permit areas." },
  { state: "MT", name: "Montana", note: "Not added yet. Check Montana FWP for hunting districts." },
  { state: "WI", name: "Wisconsin", note: "Not added yet. Check the Wisconsin DNR for deer management units." },
  { state: "WY", name: "Wyoming", note: "Not added yet. Check Wyoming Game and Fish for hunt areas." }
];

export function gmuSource(state) {
  return GMU_SOURCES.find((s) => s.state === String(state || "").toUpperCase()) || null;
}

export function gmuGap(state) {
  return GMU_GAPS.find((g) => g.state === String(state || "").toUpperCase()) || null;
}

// ArcGIS query for every unit in a state, simplified (about 30 m; Maine's long coast about 100 m), only the id (and Maine's
// official per-district PDF links) requested.
export function gmuQueryUrl(source, { offsetDeg = source.simplifyDeg || 0.0003 } = {}) {
  const fields = [source.field, ...Object.values(source.linkFields || {})];
  const params = new URLSearchParams({
    where: source.where || "1=1",
    outFields: fields.join(","),
    returnGeometry: "true",
    outSR: "4326",
    geometryPrecision: "5",
    maxAllowableOffset: String(offsetDeg),
    f: "geojson"
  });
  return `${source.url}/query?${params.toString()}`;
}

function unitId(value) {
  return String(value ?? "").trim().toUpperCase();
}

// GeoJSON from the agency -> { state, units: [{ id, polygons, links }] }. Parts of a unit that
// arrive as separate rows are merged under one id.
export function unitsFromGeoJson(source, json) {
  const byId = new Map();
  for (const feature of json?.features || []) {
    const props = feature?.properties || {};
    const id = unitId(props[source.field]);
    if (!id) continue;
    const polygons = polygonsFromGeometry(feature.geometry);
    if (!polygons.length) continue;
    const unit = byId.get(id) || { id, polygons: [], links: {} };
    unit.polygons.push(...polygons);
    for (const [kind, field] of Object.entries(source.linkFields || {})) {
      const url = String(props[field] || "");
      if (/^https:\/\/www\.maine\.gov\//.test(url)) unit.links[kind] = url; // only the agency's own links
    }
    byId.set(id, unit);
  }
  const units = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  return units.map((u) => ({ ...u, label: labelSpot(u.polygons) }));
}

export async function downloadUnits(source, { fetchImpl = globalThis.fetch, now = Date.now(), timeoutMs = 45000 } = {}) {
  if (!source) return { ok: false, error: "No unit source for that state." };
  if (typeof fetchImpl !== "function") return { ok: false, error: "no network" };
  try {
    const res = await withTimeout(fetchImpl, gmuQueryUrl(source), timeoutMs);
    if (!res || !res.ok) return { ok: false, error: `${source.agency} answered ${res?.status || "nothing"}` };
    const json = await res.json();
    if (json?.error) return { ok: false, error: `${source.agency} refused the request` };
    const units = unitsFromGeoJson(source, json);
    if (!units.length) return { ok: false, error: `${source.agency} sent no units` };
    return { ok: true, pack: { v: 1, state: source.state, fetchedAt: now, sourceUrl: source.url, units } };
  } catch (error) {
    return { ok: false, error: /abort/i.test(String(error?.name || error)) ? `${source.agency} took too long` : "no connection" };
  }
}

export function packDate(pack) {
  return pack?.builtAt || dateText(pack?.fetchedAt);
}

// Which unit holds a point, across the packs on this phone.
export function unitAt(packs, point) {
  if (!validPoint(point)) return null;
  for (const pack of packs || []) {
    for (const unit of pack?.units || []) {
      if (inPolygons(point.longitude, point.latitude, unit.polygons)) {
        return unitCard(pack, unit);
      }
    }
  }
  return null;
}

export function unitCard(pack, unit) {
  const source = gmuSource(pack.state);
  if (!source) return null;
  return {
    state: source.state,
    stateName: source.name,
    id: unit.id,
    title: `${source.name} ${source.short} ${unit.id}`,
    unitWord: source.unitWord,
    agency: source.agency,
    boundary: `Boundary: ${source.agency}, ${packDate(pack)}${pack.builtAt ? " (built into Yehsa)" : " (downloaded to this phone)"}.`,
    regs: source.regs,
    links: unit.links || {},
    notice: REGS_NOTICE,
    boundaryNotice: BOUNDARY_NOTICE
  };
}

// Unit outlines and labels for the map.
export function gmuGeoJson(packs) {
  const lines = [];
  const labels = [];
  for (const pack of packs || []) {
    const source = gmuSource(pack?.state);
    if (!source) continue;
    for (const unit of pack.units || []) {
      lines.push(...ringLineFeatures(unit.polygons, { state: source.state, id: unit.id }));
      if (unit.label) labels.push({ type: "Feature", properties: { label: `${source.short} ${unit.id}` }, geometry: { type: "Point", coordinates: [unit.label.longitude, unit.label.latitude] } });
    }
  }
  return { lines: { type: "FeatureCollection", features: lines }, labels: { type: "FeatureCollection", features: labels } };
}

// One line per state for the layer sheet.
export function gmuCoverageList(have = new Set()) {
  return [
    ...GMU_SOURCES.map((s) => ({
      state: s.state,
      name: s.name,
      mode: s.mode,
      ready: s.mode === "bundled" || have.has(s.state),
      text: `${s.name}: ${s.unitWord}s from ${s.agency}. ${s.mode === "bundled" ? "Built in, works offline." : have.has(s.state) ? "Downloaded to this phone." : "Tap Download to get them from the agency (about 100 to 400 KB), then they work offline."} Regulations: ${s.regs.title} (${s.regs.url}), link checked ${s.regs.checked}. Terms: ${s.terms}`
    })),
    ...GMU_GAPS.map((g) => ({ state: g.state, name: g.name, mode: "none", ready: false, text: `${g.name}: ${g.note}` }))
  ].sort((a, b) => a.name.localeCompare(b.name));
}
