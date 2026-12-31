// Moonrise and moonset for a place and a local day, worked out on the phone with no signal.
// Low-precision lunar position (the standard truncated series in the Astronomical Almanac style:
// mean longitude, anomaly and argument of latitude with the largest periodic terms), then the
// moon's altitude is sampled every 10 minutes across the local day and each horizon crossing is
// refined. Good to a few minutes, which is what a hunter needs to plan a sit. It is an astronomy
// calculation, not a forecast, and the moon never changes the deer estimate (see deer_estimate.js).
// Checked against U.S. Naval Observatory values in test_hunting_mode.mjs.

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J2000 = 2451545.0;
// Moon altitude at rise/set: parallax (~0.95°) minus refraction (0.57°) minus semidiameter (0.26°).
const MOON_H0 = 0.125 * RAD;

function toDays(ms) {
  return ms / DAY_MS + 2440587.5 - J2000;
}

function obliquity(d) {
  return (23.4393 - 3.563e-7 * d) * RAD;
}

// Geocentric ecliptic longitude, latitude and distance of the moon for d days from J2000.
export function moonEcliptic(d) {
  const L = (218.316 + 13.176396 * d) * RAD; // mean longitude
  const M = (134.963 + 13.064993 * d) * RAD; // mean anomaly
  const F = (93.272 + 13.22935 * d) * RAD; // mean distance from ascending node
  const D = (297.85 + 12.190749 * d) * RAD; // mean elongation from the sun
  const Ms = (357.529 + 0.98560028 * d) * RAD; // sun mean anomaly
  const lon = L
    + RAD * (6.289 * Math.sin(M)
      + 1.274 * Math.sin(2 * D - M)
      + 0.658 * Math.sin(2 * D)
      + 0.214 * Math.sin(2 * M)
      - 0.186 * Math.sin(Ms)
      - 0.114 * Math.sin(2 * F));
  const lat = RAD * (5.128 * Math.sin(F) + 0.28 * Math.sin(M + F) + 0.277 * Math.sin(M - F) + 0.173 * Math.sin(2 * D - F));
  const distKm = 385001 - 20905 * Math.cos(M);
  return { lon, lat, distKm };
}

function equatorial(lon, lat, d) {
  const e = obliquity(d);
  const ra = Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon));
  const dec = Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon));
  return { ra, dec };
}

function siderealRad(d, lonDeg) {
  return (280.16 + 360.9856235 * d) * RAD + lonDeg * RAD;
}

// Altitude of the moon's centre in radians at a UTC instant (ms) for a place.
export function moonAltitude(ms, latDeg, lonDeg) {
  const d = toDays(ms);
  const ecl = moonEcliptic(d);
  const { ra, dec } = equatorial(ecl.lon, ecl.lat, d);
  const H = siderealRad(d, lonDeg) - ra;
  const phi = latDeg * RAD;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
}

function clock(ms, offsetMinutes) {
  const local = new Date(ms + offsetMinutes * 60000);
  const h = local.getUTCHours();
  const m = local.getUTCMinutes();
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function refine(t0, t1, f) {
  let a = t0;
  let b = t1;
  let fa = f(a);
  for (let i = 0; i < 30 && b - a > 15000; i += 1) {
    const mid = (a + b) / 2;
    const fm = f(mid);
    if ((fa <= 0) === (fm <= 0)) { a = mid; fa = fm; } else { b = mid; }
  }
  return Math.round((a + b) / 2);
}

/**
 * Moonrise and moonset during one local calendar day.
 * date "YYYY-MM-DD", lat/lon in degrees, offsetMinutes = local time minus UTC (e.g. -300 for EST).
 * Returns { ok, rise, set, riseText, setText, alwaysUp, alwaysDown } with times as UTC ms.
 * A day can have no rise or no set (the moon rises about 50 minutes later each day).
 */
export function moonTimes({ date, lat, lon, offsetMinutes = 0 }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { ok: false, reason: "Need a place." };
  const [y, m, d] = String(date || "").split("-").map(Number);
  if (!y || !m || !d) return { ok: false, reason: "Need a date." };
  const start = Date.UTC(y, m - 1, d) - offsetMinutes * 60000;
  const end = start + DAY_MS;
  const step = 10 * 60000;
  const f = (t) => moonAltitude(t, lat, lon) - MOON_H0;
  let rise = null;
  let set = null;
  let prev = f(start);
  let anyUp = prev > 0;
  let anyDown = prev <= 0;
  for (let t = start + step; t <= end; t += step) {
    const cur = f(t);
    if (cur > 0) anyUp = true; else anyDown = true;
    if (prev <= 0 && cur > 0 && rise === null) rise = refine(t - step, t, f);
    if (prev > 0 && cur <= 0 && set === null) set = refine(t - step, t, f);
    prev = cur;
  }
  return {
    ok: true,
    rise,
    set,
    riseText: rise === null ? "" : clock(rise, offsetMinutes),
    setText: set === null ? "" : clock(set, offsetMinutes),
    alwaysUp: anyUp && !anyDown,
    alwaysDown: anyDown && !anyUp
  };
}

// The two plain lines the Legal light card shows.
export function moonLines(times) {
  if (!times?.ok) return [];
  if (times.alwaysUp) return ["Moon: up all day"];
  if (times.alwaysDown) return ["Moon: below the horizon all day"];
  return [
    `Moonrise: ${times.riseText || "none today"}`,
    `Moonset: ${times.setText || "none today"}`
  ];
}
