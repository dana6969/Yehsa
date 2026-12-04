// Small geometry helpers shared by the public-land and hunting-unit layers: point in polygon,
// clipping a polygon to a box, map cells, and turning ArcGIS GeoJSON into compact rings.
// Pure JavaScript, no map code.

export const round5 = (n) => Math.round(n * 1e5) / 1e5;

export function validPoint(p) {
  return Boolean(p) && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180;
}

// flat ring [lon, lat, lon, lat, ...]. Even-odd ray test.
export function inRing(lon, lat, flat) {
  let inside = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i];
    const yi = flat[i + 1];
    const xj = flat[j];
    const yj = flat[j + 1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// polygons: [[outerFlat, holeFlat, ...], ...]. Even-odd over every ring, so holes work.
export function inPolygons(lon, lat, polygons) {
  let inside = false;
  for (const poly of polygons || []) {
    for (const ring of poly || []) if (inRing(lon, lat, ring)) inside = !inside;
  }
  return inside;
}

export function ringBox(flat) {
  let west = Infinity; let east = -Infinity; let south = Infinity; let north = -Infinity;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    if (flat[i] < west) west = flat[i];
    if (flat[i] > east) east = flat[i];
    if (flat[i + 1] < south) south = flat[i + 1];
    if (flat[i + 1] > north) north = flat[i + 1];
  }
  return { west, east, south, north };
}

export function boxesOverlap(a, b) {
  return a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;
}

export function inBox(lon, lat, box) {
  return lon >= box.west && lon <= box.east && lat >= box.south && lat <= box.north;
}

// Sutherland-Hodgman clip of one ring to an axis-aligned box. Returns a closed flat ring or null.
export function clipRing(flat, box) {
  let pts = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  const edges = [
    (p) => p[0] >= box.west, (p) => p[0] <= box.east, (p) => p[1] >= box.south, (p) => p[1] <= box.north
  ];
  const cut = [
    (a, b) => { const t = (box.west - a[0]) / (b[0] - a[0]); return [box.west, a[1] + t * (b[1] - a[1])]; },
    (a, b) => { const t = (box.east - a[0]) / (b[0] - a[0]); return [box.east, a[1] + t * (b[1] - a[1])]; },
    (a, b) => { const t = (box.south - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), box.south]; },
    (a, b) => { const t = (box.north - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), box.north]; }
  ];
  for (let e = 0; e < 4 && pts.length; e += 1) {
    const inside = edges[e];
    const out = [];
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i];
      const prev = pts[(i + pts.length - 1) % pts.length];
      const cin = inside(cur);
      const pin = inside(prev);
      if (cin) {
        if (!pin) out.push(cut[e](prev, cur));
        out.push(cur);
      } else if (pin) {
        out.push(cut[e](prev, cur));
      }
    }
    pts = out;
  }
  if (pts.length < 3) return null;
  const flatOut = [];
  for (const p of pts) flatOut.push(round5(p[0]), round5(p[1]));
  flatOut.push(flatOut[0], flatOut[1]);
  return flatOut;
}

// GeoJSON Polygon / MultiPolygon geometry -> [[outerFlat, holeFlat...], ...], rounded to ~1 m.
export function polygonsFromGeometry(g) {
  const polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
  const out = [];
  for (const poly of polys) {
    const rings = [];
    for (const ring of poly || []) {
      if (!Array.isArray(ring) || ring.length < 4) continue;
      const flat = [];
      for (const pt of ring) {
        if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) flat.push(round5(pt[0]), round5(pt[1]));
      }
      if (flat.length >= 8) rings.push(flat);
    }
    if (rings.length) out.push(rings);
  }
  return out;
}

export function clipPolygons(polygons, box) {
  const out = [];
  for (const poly of polygons || []) {
    const [outer, ...holes] = poly;
    if (!outer || !boxesOverlap(ringBox(outer), box)) continue;
    const clipped = clipRing(outer, box);
    if (!clipped) continue;
    const keptHoles = holes.map((h) => (boxesOverlap(ringBox(h), box) ? clipRing(h, box) : null)).filter(Boolean);
    out.push([clipped, ...keptHoles]);
  }
  return out;
}

function flatToCoords(flat) {
  const coords = [];
  for (let i = 0; i + 1 < flat.length; i += 2) coords.push([flat[i], flat[i + 1]]);
  return coords;
}

export function polygonFeature(polygons, properties = {}) {
  return {
    type: "Feature",
    properties,
    geometry: { type: "MultiPolygon", coordinates: polygons.map((poly) => poly.map(flatToCoords)) }
  };
}

export function ringLineFeatures(polygons, properties = {}) {
  const out = [];
  for (const poly of polygons || []) for (const ring of poly) out.push({ type: "Feature", properties, geometry: { type: "LineString", coordinates: flatToCoords(ring) } });
  return out;
}

// Area-weighted-free label spot: the middle of the largest outer ring's box, nudged inside by
// scanning a few points. Good enough for a unit label.
export function labelSpot(polygons) {
  let best = null;
  let bestArea = -1;
  for (const poly of polygons || []) {
    const b = ringBox(poly[0]);
    const area = (b.east - b.west) * (b.north - b.south);
    if (area > bestArea) { bestArea = area; best = { poly, b }; }
  }
  if (!best) return null;
  const { b } = best;
  const midLat = (b.south + b.north) / 2;
  for (let k = 0; k <= 20; k += 1) {
    const lon = b.west + ((b.east - b.west) * (k + 0.5)) / 21;
    const order = [lon, b.west + (b.east - b.west) / 2];
    for (const x of order) if (inPolygons(x, midLat, [best.poly])) return { longitude: round5(x), latitude: round5(midLat) };
  }
  return { longitude: round5((b.west + b.east) / 2), latitude: round5(midLat) };
}

// ------------------------------------------------------------------ map cells (slippy tiles)

export function lonToX(lon, z) {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

export function latToY(lat, z) {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

export function cellBox(z, x, y) {
  const n = 2 ** z;
  const lat = (t) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) * 180) / Math.PI;
  return { west: (x / n) * 360 - 180, east: ((x + 1) / n) * 360 - 180, north: lat(y), south: lat(y + 1) };
}

export function cellsCovering(box, z, max = 6) {
  const x0 = lonToX(box.west, z);
  const x1 = lonToX(box.east, z);
  const y0 = latToY(box.north, z);
  const y1 = latToY(box.south, z);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const cells = [];
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) cells.push({ z, x, y, box: cellBox(z, x, y), d: (x - cx) ** 2 + (y - cy) ** 2 });
  cells.sort((a, b) => a.d - b.d);
  return cells.slice(0, max);
}

export function dateText(ms) {
  if (!Number.isFinite(ms)) return "unknown date";
  return new Date(ms).toISOString().slice(0, 10);
}

export function withTimeout(fetchImpl, url, timeoutMs) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  return Promise.resolve(fetchImpl(url, { headers: { Accept: "application/geo+json, application/json" }, signal: controller?.signal }))
    .finally(() => timer && clearTimeout(timer));
}
