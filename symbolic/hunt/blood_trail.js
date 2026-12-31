// Blood-trail recovery mode (Jeff's hunting item 3). You start at the shot site, drop a point
// each time you find blood (how much, and a short note), and the map draws the trail, the
// distance from the shot, the direction it is heading and how long it has been. When the sign
// runs out you mark Last blood, and Yehsa can lay out a small search pattern around that spot:
// a standard expanding-square search (search-and-rescue practice), not a guess where the animal
// went. Everything stays on this phone (sealed in the hunt store) unless you choose to send it to
// your party. Pure data helpers; no map code.

import { destinationPoint, haversineKm, initialBearingDeg } from "../landscape_math.js";
import { validPoint } from "./hunt_geo.js";

export const AMOUNTS = [
  { id: "heavy", label: "Heavy", glyph: "●" },
  { id: "steady", label: "Steady drops", glyph: "•" },
  { id: "light", label: "Light", glyph: "·" },
  { id: "none", label: "No blood, other sign", glyph: "○" }
];
export const MAX_POINTS = 400;
export const NOTE_MAX = 80;
export const MAX_TRAILS = 20;

export const TEXT = {
  intro: "Start at the shot site. Add a point each time you find blood or sign. The trail stays on this phone.",
  safety: "Tell someone where you are. Watch your footing and your light; do not track into posted land without permission.",
  search: "Search pattern: walk the numbered points from last blood, looking for sign. It is a way to cover ground evenly, not a guess where the animal went.",
  waitNote: "How long to wait before tracking depends on the hit. Read the hunting notes in Ask (search \"blood trailing\"), and follow your state's recovery rules."
};

function clean(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
}

let counter = 0;
function newId(prefix, now) {
  counter += 1;
  return `${prefix}-${now.toString(36)}-${counter.toString(36)}-${Math.floor(Math.random() * 1e5).toString(36)}`;
}

export function emptyTrails() {
  return { active: null, done: [] };
}

export function normalizeTrails(raw) {
  const ok = (t) => t && Array.isArray(t.points) && t.points.every((p) => validPoint(p));
  return {
    active: ok(raw?.active) ? raw.active : null,
    done: Array.isArray(raw?.done) ? raw.done.filter(ok).slice(0, MAX_TRAILS) : []
  };
}

// The shot site is point 0. heading: the way the animal ran, in degrees, if you saw it (optional).
export function startTrail(trails, { latitude, longitude, now = Date.now(), name = "", ranDeg = null } = {}) {
  const at = { latitude, longitude };
  if (!validPoint(at)) return { ok: false, reason: "Need a spot for the shot site. Turn on your location or tap the map.", trails };
  if (trails?.active) return { ok: false, reason: "A trail is already open. Finish it first.", trails };
  const trail = {
    id: newId("bt", now),
    name: clean(name) || "Blood trail",
    startedAt: now,
    ranDeg: Number.isFinite(ranDeg) ? ((ranDeg % 360) + 360) % 360 : null,
    points: [{ id: newId("bp", now), kind: "shot", amount: null, note: "Shot site", latitude, longitude, t: now }],
    lastBloodId: null,
    outcome: null
  };
  return { ok: true, trails: { ...normalizeTrails(trails), active: trail }, trail };
}

export function addPoint(trails, { latitude, longitude, amount = "steady", note = "", now = Date.now() } = {}) {
  const trail = trails?.active;
  if (!trail) return { ok: false, reason: "Start a trail at the shot site first.", trails };
  if (!validPoint({ latitude, longitude })) return { ok: false, reason: "Need a spot. Turn on your location or tap the map.", trails };
  if (trail.points.length >= MAX_POINTS) return { ok: false, reason: `A trail holds up to ${MAX_POINTS} points.`, trails };
  const kind = amount === "none" ? "sign" : "blood";
  const point = { id: newId("bp", now), kind, amount: AMOUNTS.some((a) => a.id === amount) ? amount : "steady", note: clean(note), latitude, longitude, t: now };
  return { ok: true, point, trails: { ...trails, active: { ...trail, points: [...trail.points, point] } } };
}

export function undoPoint(trails) {
  const trail = trails?.active;
  if (!trail || trail.points.length <= 1) return { ok: false, trails };
  const removed = trail.points[trail.points.length - 1];
  const lastBloodId = trail.lastBloodId === removed.id ? null : trail.lastBloodId;
  return { ok: true, removed, trails: { ...trails, active: { ...trail, points: trail.points.slice(0, -1), lastBloodId } } };
}

// Last blood: the newest point with blood, unless you pick one.
export function markLastBlood(trails, pointId = null) {
  const trail = trails?.active;
  if (!trail) return { ok: false, trails };
  const blood = trail.points.filter((p) => p.kind === "blood" || p.kind === "shot");
  const pick = pointId ? trail.points.find((p) => p.id === pointId) : blood[blood.length - 1];
  if (!pick) return { ok: false, reason: "No blood point yet.", trails };
  return { ok: true, point: pick, trails: { ...trails, active: { ...trail, lastBloodId: pick.id } } };
}

export function lastBlood(trail) {
  if (!trail) return null;
  if (trail.lastBloodId) return trail.points.find((p) => p.id === trail.lastBloodId) || null;
  const blood = trail.points.filter((p) => p.kind === "blood" || p.kind === "shot");
  return blood[blood.length - 1] || null;
}

// outcome: "recovered" | "lost" | "stopped". The trail moves to the saved list, newest first.
export function finishTrail(trails, outcome = "stopped", now = Date.now()) {
  const trail = trails?.active;
  if (!trail) return { ok: false, trails };
  const done = { ...trail, outcome: ["recovered", "lost", "stopped"].includes(outcome) ? outcome : "stopped", endedAt: now };
  return { ok: true, trail: done, trails: { active: null, done: [done, ...(trails.done || [])].slice(0, MAX_TRAILS) } };
}

export function deleteTrail(trails, id) {
  return { ...trails, done: (trails?.done || []).filter((t) => t.id !== id) };
}

function lengthM(points) {
  let km = 0;
  for (let i = 1; i < points.length; i += 1) km += haversineKm(points[i - 1], points[i]);
  return km * 1000;
}

const WORDS8 = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const word = (deg) => WORDS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

function metersText(m) {
  if (m < 10) return "under 10 m";
  if (m < 1000) return `${Math.round(m / 5) * 5} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

function elapsedText(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

// What the trail card shows. Facts from your own points only.
export function trailSummary(trail, { now = Date.now(), you = null } = {}) {
  if (!trail?.points?.length) return null;
  const shot = trail.points[0];
  const pts = trail.points;
  const last = pts[pts.length - 1];
  const lb = lastBlood(trail);
  const walked = lengthM(pts);
  const straight = haversineKm(shot, last) * 1000;
  const heading = pts.length >= 2 && haversineKm(pts[pts.length - 2], last) * 1000 >= 3
    ? initialBearingDeg(pts[pts.length - 2], last)
    : (pts.length >= 2 && straight >= 3 ? initialBearingDeg(shot, last) : null);
  const counts = { blood: pts.filter((p) => p.kind === "blood").length, sign: pts.filter((p) => p.kind === "sign").length };
  const lines = [
    `Since the shot: ${elapsedText(now - shot.t)}`,
    `Trail walked: ${metersText(walked)} over ${pts.length - 1} point${pts.length === 2 ? "" : "s"} (${counts.blood} blood, ${counts.sign} other sign)`,
    `From the shot site: ${metersText(straight)}${straight >= 10 ? ` ${word(initialBearingDeg(shot, last))}` : ""}`
  ];
  if (heading !== null) lines.push(`Last stretch heads ${word(heading)} (${Math.round(heading)}°)`);
  if (trail.ranDeg !== null && trail.ranDeg !== undefined) lines.push(`You saw it run ${word(trail.ranDeg)} (${Math.round(trail.ranDeg)}°)`);
  if (lb && lb.id !== shot.id) lines.push(`Last blood: ${metersText(haversineKm(shot, lb) * 1000)} from the shot site`);
  if (you && validPoint(you) && lb) lines.push(`You are ${metersText(haversineKm(you, lb) * 1000)} from last blood`);
  return { walkedM: walked, straightM: straight, headingDeg: heading, counts, lastBlood: lb, lines };
}

/**
 * Expanding-square search points around last blood: legs of `stepM`, 2 x stepM, ... turning 90°
 * each leg, starting along the trail's last heading (or north). Returns numbered points.
 */
export function searchPattern(center, { stepM = 20, legs = 12, startDeg = 0 } = {}) {
  if (!validPoint(center)) return [];
  const out = [];
  let at = { latitude: center.latitude, longitude: center.longitude };
  let bearing = ((startDeg % 360) + 360) % 360;
  for (let leg = 0; leg < legs; leg += 1) {
    const len = stepM * (Math.floor(leg / 2) + 1);
    const next = destinationPoint(at, bearing, len / 1000);
    at = { latitude: next.latitude, longitude: next.longitude };
    out.push({ n: leg + 1, latitude: at.latitude, longitude: at.longitude });
    bearing = (bearing + 90) % 360;
  }
  return out;
}

// GeoJSON for the map: the trail line, its points and the search pattern line.
export function trailGeoJson(trail, { search = null } = {}) {
  const features = [];
  if (trail?.points?.length >= 2) {
    features.push({ type: "Feature", properties: { part: "trail" }, geometry: { type: "LineString", coordinates: trail.points.map((p) => [p.longitude, p.latitude]) } });
  }
  for (const p of trail?.points || []) {
    features.push({ type: "Feature", properties: { part: "point", kind: p.kind, amount: p.amount || "", last: p.id === trail.lastBloodId }, geometry: { type: "Point", coordinates: [p.longitude, p.latitude] } });
  }
  if (search?.length) {
    const lb = lastBlood(trail);
    const coords = [[lb.longitude, lb.latitude], ...search.map((s) => [s.longitude, s.latitude])];
    features.push({ type: "Feature", properties: { part: "search" }, geometry: { type: "LineString", coordinates: coords } });
    for (const s of search) features.push({ type: "Feature", properties: { part: "search-point", n: String(s.n) }, geometry: { type: "Point", coordinates: [s.longitude, s.latitude] } });
  }
  return { type: "FeatureCollection", features };
}
