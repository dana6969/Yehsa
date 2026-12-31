// Send hunt pins and a blood trail to your hunting party (Jeff's hunting item 6, pins and tracks).
// Nothing is sent unless you tap Send and pick people; only verified contacts can be picked, and
// the message goes end to end through the same sealed People channel as party location. The text
// is a small versioned block another Yehsa phone can read back into pins; a person can also read
// it as plain text. No live location is in it. Pure functions.

import { haversineKm } from "../landscape_math.js";
import { KINDS } from "./marks.js";
import { validPoint } from "./hunt_geo.js";

export const PREFIX = "Yehsa hunt pins v1";
export const MAX_SHARE_MARKS = 30;
export const MAX_TRACK_POINTS = 60;
export const MAX_CHARS = 2900; // the People channel takes up to 3000 characters
export const PARTY_MARK_DAYS = 14; // received pins older than this are not drawn

const KIND_IDS = new Set(KINDS.map((k) => k.id));
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const name = (t) => String(t ?? "").replace(/[|\n\r]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);

// Keep every Nth point and the ends so a long trail still fits.
export function thinTrack(points, max = MAX_TRACK_POINTS) {
  const pts = (points || []).filter(validPoint);
  if (pts.length <= max) return pts;
  const out = [];
  const step = (pts.length - 1) / (max - 1);
  for (let i = 0; i < max; i += 1) out.push(pts[Math.round(i * step)]);
  return out;
}

/**
 * The message text. marks: [{ kind, name, latitude, longitude }]. track: optional
 * { name, points: [{ latitude, longitude }] } (a blood trail). Returns { ok, text, count } or a reason.
 */
export function encodeShare({ marks = [], track = null, now = Date.now() } = {}) {
  const picked = marks.filter((m) => KIND_IDS.has(m.kind) && validPoint(m)).slice(0, MAX_SHARE_MARKS);
  const pts = track ? thinTrack(track.points) : [];
  if (!picked.length && pts.length < 2) return { ok: false, reason: "Pick at least one mark or a trail to send." };
  const lines = [`${PREFIX} ${new Date(now).toISOString().slice(0, 16)}Z`];
  for (const m of picked) lines.push(`M|${m.kind}|${r5(m.latitude)}|${r5(m.longitude)}|${name(m.name)}`);
  if (pts.length >= 2) lines.push(`T|${name(track.name) || "Trail"}|${pts.map((p) => `${r5(p.latitude)},${r5(p.longitude)}`).join(";")}`);
  let text = lines.join("\n");
  while (text.length > MAX_CHARS && lines.length > 2) {
    lines.splice(lines.length - (pts.length >= 2 ? 2 : 1), 1);
    text = lines.join("\n");
  }
  if (text.length > MAX_CHARS) return { ok: false, reason: "That is too much to send at once. Pick fewer marks." };
  return { ok: true, text, count: lines.filter((l) => l.startsWith("M|")).length, track: lines.some((l) => l.startsWith("T|")) };
}

// Reads a received message. Anything that is not exactly this format gives null; bad rows are skipped.
export function decodeShare(text) {
  const raw = String(text || "");
  if (!raw.startsWith(PREFIX)) return null;
  const marks = [];
  let track = null;
  for (const line of raw.split("\n").slice(1)) {
    const parts = line.split("|");
    if (parts[0] === "M" && parts.length >= 5) {
      const point = { latitude: Number(parts[2]), longitude: Number(parts[3]) };
      if (!KIND_IDS.has(parts[1]) || !validPoint(point)) continue;
      marks.push({ kind: parts[1], ...point, name: name(parts.slice(4).join(" ")) || parts[1] });
    } else if (parts[0] === "T" && parts.length >= 3 && !track) {
      const points = parts[2].split(";").map((pair) => {
        const [lat, lon] = pair.split(",").map(Number);
        return { latitude: lat, longitude: lon };
      }).filter(validPoint).slice(0, MAX_TRACK_POINTS);
      if (points.length >= 2) track = { name: name(parts[1]) || "Trail", points };
    }
    if (marks.length >= MAX_SHARE_MARKS) break;
  }
  if (!marks.length && !track) return null;
  return { marks, track };
}

/**
 * Pins received from verified People contacts, newest first, for the Hunt map. contacts: the
 * People channel's contacts ({ id, name, verified, messages: [{ id, mine, text, ts }] }).
 * Only messages they sent (not yours), only from verified contacts, only recent ones.
 */
export function partyPins(contacts, { now = Date.now(), days = PARTY_MARK_DAYS } = {}) {
  const marks = [];
  const tracks = [];
  for (const contact of contacts || []) {
    if (!contact?.verified) continue;
    for (const message of contact.messages || []) {
      if (message?.mine || !Number.isFinite(message?.ts) || now - message.ts > days * 86400000) continue;
      const got = decodeShare(message.text);
      if (!got) continue;
      got.marks.forEach((m, i) => marks.push({ ...m, id: `party-${message.id}-${i}`, from: contact.name, at: message.ts, fromParty: true }));
      if (got.track) tracks.push({ ...got.track, id: `party-${message.id}-t`, from: contact.name, at: message.ts });
    }
  }
  marks.sort((a, b) => b.at - a.at);
  tracks.sort((a, b) => b.at - a.at);
  return { marks, tracks };
}

export function trackLengthText(points) {
  let km = 0;
  for (let i = 1; i < (points || []).length; i += 1) km += haversineKm(points[i - 1], points[i]);
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(2)} km`;
}
