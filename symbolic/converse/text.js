// Small text helpers for the conversational layer. No I/O.

const STOP = new Set("a an the of to for and or in on at by from with as is are was were be been being it this that those these them they he she we you i my your our their what which who whom whose why how when where other one ones discussed about into onto than then just not no yes do does did can could would should will may might have has had if so than very also please yehsa".split(" "));

export function tokens(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9'\s-]+/g, " ").split(/\s+/).filter(Boolean);
}

export function contentTokens(text) {
  return tokens(text).filter((word) => word.length > 2 && !STOP.has(word));
}

export function normId(text) {
  return contentTokens(text).join(" ") || tokens(text).slice(0, 6).join(" ");
}

export function stem(word) {
  const s = String(word || "").toLowerCase().trim();
  if (s.length > 3 && s.endsWith("s") && !s.endsWith("ss")) return s.slice(0, -1);
  return s;
}

export function sameStem(a, b) {
  const left = stem(a);
  const right = stem(b);
  return Boolean(left) && left === right;
}

export function overlap(a, b) {
  const left = new Set(contentTokens(a));
  const right = new Set(contentTokens(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / Math.sqrt(left.size * right.size);
}

export function cosine(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return null;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return null;
  return dot / Math.sqrt(na * nb);
}

export function clip(text, n = 180) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= n) return flat;
  return `${flat.slice(0, n - 1).trim()}…`;
}

export function titleCase(name) {
  return String(name || "").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}
