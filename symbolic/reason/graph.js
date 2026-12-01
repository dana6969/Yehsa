// Native reasoning, step 4: the concept graph built at index time from the bundled library
// (symbolic/tools/build_reason_graph.mjs -> graph_data.js). Read-only accessors, parsed lazily on
// first use. Nothing here is quoted: the graph only says which ideas travel together, which are
// opposites (from the dictionary) and which are cause -> effect; the evidence is always re-read
// from the library text before anything is shown.
import data from "./graph_data.js";

let parsed = null;

function load() {
  if (parsed) return parsed;
  const nb = new Map();
  for (const [s, row] of Object.entries(data.nodes || {})) {
    const list = String(row[2] || "").split(" ").filter(Boolean).map((x) => {
      const at = x.lastIndexOf(":");
      return [x.slice(0, at), Number(x.slice(at + 1))];
    });
    nb.set(s, { df: row[0], dom: row[1], list });
  }
  const pairs = (text) => {
    const m = new Map();
    for (const k of String(text || "").split(",").filter(Boolean)) {
      const [a, b] = k.split(" ");
      if (!m.has(a)) m.set(a, new Set());
      if (!m.has(b)) m.set(b, new Set());
      m.get(a).add(b);
      m.get(b).add(a);
    }
    return m;
  };
  const effects = new Map();
  const causes = new Map();
  for (const [c, e, n, ptr] of data.cause || []) {
    if (!effects.has(c)) effects.set(c, []);
    if (!causes.has(e)) causes.set(e, []);
    effects.get(c).push({ stem: e, n, ptr });
    causes.get(e).push({ stem: c, n, ptr });
  }
  parsed = { nb, opp: pairs(data.opp), syn: pairs(data.syn), effects, causes };
  return parsed;
}

export const GRAPH_META = data.meta;
export const DOMAIN_BITS = data.domains || {};

export function known(s) {
  return load().nb.has(s);
}

export function docFreq(s) {
  return load().nb.get(s)?.df || 0;
}

/** Strongest co-occurring ideas for a stem: [[stem, score]], score is PPMI-weighted. */
export function neighbours(s, { min = 2.5, k = 4 } = {}) {
  return (load().nb.get(s)?.list || []).filter(([, w]) => w >= min).slice(0, k);
}

export function synonyms(s) {
  return [...(load().syn.get(s) || [])];
}

export function opposites(s) {
  return [...(load().opp.get(s) || [])];
}

export function areOpposite(a, b) {
  return Boolean(load().opp.get(a)?.has(b));
}

/** Which kinds of book use this idea (bit mask: philosophy 1, scripture 2, field 4, history 8, law 16). */
export function domainMask(s) {
  return load().nb.get(s)?.dom || 0;
}

export function effectsOf(s) {
  return load().effects.get(s) || [];
}

export function causesOf(s) {
  return load().causes.get(s) || [];
}

/** Ideas both stems travel with ("fear" and "wisdom" both with "understanding"), best first. */
export function bridges(a, b, { k = 3 } = {}) {
  const A = new Map(neighbours(a, { min: 1.5, k: 8 }));
  const out = [];
  for (const [x, w] of neighbours(b, { min: 1.5, k: 8 })) if (A.has(x) && x !== a && x !== b) out.push([x, Math.min(w, A.get(x))]);
  return out.sort((p, q) => q[1] - p[1]).slice(0, k);
}
