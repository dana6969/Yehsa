// Split the third-party notice into sections without dropping any of its text.

const BUCKETS = [
  ["proprietary", /proprietary|license is a draft|ownership|dana/i],
  ["maps", /map|geographic|osm|parcel|terrain|nlcd/i],
  ["photos", /photograph/i],
  ["models", /machine-learning|model/i],
  ["dependencies", /open-source|npm|service/i],
  ["knowledge", /text|reference|scripture|mesh|dictionary/i]
];

export function licenseSections(text) {
  const raw = String(text || "");
  const parts = raw.split(/\n(?=## )/);
  const intro = parts[0] || "";
  const sections = parts.slice(1).map((part) => {
    const title = (part.match(/^##\s+(.+)$/m) || ["", "Notices"])[1];
    const bucket = BUCKETS.find(([, re]) => re.test(title))?.[0] || "knowledge";
    return { bucket, title, body: part.trim() };
  });
  if (intro.trim()) sections.unshift({ bucket: "proprietary", title: "Ownership", body: intro.trim() });
  return sections;
}
