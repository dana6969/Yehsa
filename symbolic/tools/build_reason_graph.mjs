// Builds the native reasoner's index-time data (symbolic/reason/graph_data.js) from the bundled
// library and the bundled dictionary. Deterministic: same inputs, same file.
//
//   node symbolic/tools/build_reason_graph.mjs
//
// 1. Concept graph. Units: every spiritual-index verse, and every sentence of the plain books, the
//    two Army manuals and the field notes. Nodes: content stems used in >= 3 units. Edges: sentence
//    co-occurrence scored by positive PMI (>= 3 shared units), top neighbours per node. Each node
//    records the domains it appears in (philosophy / scripture / field / history / law).
// 2. Typed cause edges: "from X comes Y", "X leads to Y", "Y because X", ... read by claims.js, with
//    a pointer to one unit that says it (re-read and verified at question time before any quote).
// 3. Opposites and synonyms from the bundled Webster/dictionary glosses ("want of courage", "freedom
//    from pride", "Not righteous", "Syn. -- ...") and negating morphology (un-, in-, dis-, -less/-ful),
//    kept only when both words are in the library's vocabulary.
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { loadNodeLibrary } from "../reason/node_library.mjs";
import { bookSource, notesSource } from "../reason/sources.js";
import { contentStems, readClaim } from "../reason/claims.js";
import { unitSpans } from "../reason/sentences.js";
import { stem } from "../reasoning/bm25.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "symbolic/reason/graph_data.js");
const DOMAIN_BIT = { philosophy: 1, scripture: 2, "field manual": 4, "field notes": 4, history: 8, law: 16 };
const MAX_STEMS = 28;
const NEIGHBOURS = 8;

const t0 = Date.now();
const lib = loadNodeLibrary();
const units = [];
for (const s of lib.verses.values()) {
  for (const c of s.chunks) {
    for (const sp of unitSpans(c, { verse: true })) units.push({ dom: DOMAIN_BIT[s.domain] || 1, ptr: `${c.id}@${sp.start}`, raw: sp.raw });
  }
}
const plain = [];
for (const [id, book] of lib.books) if (!lib.verses.has(id)) plain.push(bookSource(book));
plain.push(notesSource(lib.notes));
for (const s of plain.filter(Boolean)) {
  s.chunks.forEach((c, ci) => {
    for (const sp of unitSpans(c)) units.push({ dom: DOMAIN_BIT[s.domain] || 1, ptr: `${s.id}#${ci}@${sp.start}`, raw: sp.raw });
  });
}

const df = new Map();
const dom = new Map();
for (const u of units) {
  u.stems = [...new Set(contentStems(u.raw))].filter((x) => x.length >= 3 && !/^\d/.test(x)).slice(0, MAX_STEMS);
  for (const x of u.stems) {
    df.set(x, (df.get(x) || 0) + 1);
    dom.set(x, (dom.get(x) || 0) | u.dom);
  }
}
const vocab = new Set([...df.entries()].filter(([, n]) => n >= 3).map(([x]) => x));
const N = units.length;
const pairs = new Map();
for (const u of units) {
  const st = u.stems.filter((x) => vocab.has(x)).sort();
  for (let i = 0; i < st.length; i += 1) {
    for (let j = i + 1; j < st.length; j += 1) {
      const k = `${st[i]} ${st[j]}`;
      pairs.set(k, (pairs.get(k) || 0) + 1);
    }
  }
}
const nbr = new Map();
for (const [k, c] of pairs) {
  if (c < 3) continue;
  const [a, b] = k.split(" ");
  const pmi = Math.log((c * N) / (df.get(a) * df.get(b)));
  if (pmi <= 1) continue;
  const score = pmi * Math.min(1, Math.log2(1 + c) / 4);
  for (const [x, y] of [[a, b], [b, a]]) {
    if (!nbr.has(x)) nbr.set(x, []);
    nbr.get(x).push([y, score]);
  }
}
const nodes = {};
for (const x of [...vocab].sort()) {
  const list = (nbr.get(x) || []).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1)).slice(0, NEIGHBOURS);
  nodes[x] = [df.get(x), dom.get(x), list.map(([y, s]) => `${y}:${Math.round(s * 100) / 100}`).join(" ")];
}

// Typed cause edges.
const causeCount = new Map();
for (const u of units) {
  const cl = readClaim(u.raw);
  if (!cl.cause) continue;
  const cs = contentStems(cl.cause.cause).filter((x) => vocab.has(x)).slice(-2);
  const es = contentStems(cl.cause.effect).filter((x) => vocab.has(x)).slice(0, 2);
  for (const c of cs) for (const e of es) {
    if (c === e) continue;
    const k = `${c} ${e}`;
    const got = causeCount.get(k) || { n: 0, ptr: u.ptr };
    got.n += 1;
    causeCount.set(k, got);
  }
}
const cause = [...causeCount.entries()].filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).slice(0, 6000)
  .map(([k, v]) => { const [c, e] = k.split(" "); return [c, e, v.n, v.ptr]; });

// Opposites and synonyms from the dictionary.
const dict = { ...JSON.parse(fs.readFileSync(path.join(ROOT, "symbolic_memory/webster_raw.json"), "utf8")) };
const opp = new Map();
const syn = new Map();
const addPair = (map, a, b) => {
  if (!a || !b || a === b || !vocab.has(a) || !vocab.has(b)) return;
  const k = a < b ? `${a} ${b}` : `${b} ${a}`;
  map.set(k, true);
};
const OPP_GLOSS = /(?:^|[;.]\s*|\d\.\s*)(?:the\s+)?(?:want|lack|absence|privation|deficiency|destitution|negation|opposite|reverse|contrary|freedom from|exemption from)\s+(?:of\s+)?([a-z]{3,})\b/gi;
// "Not righteous; evil; wicked" (one word, then a stop): the headword is that word's opposite.
const NOT_GLOSS = /(?:^|\d\.\s*)Not\s+([a-z]{3,})\s*[;,.]/g;
for (const [head, glossRaw] of Object.entries(dict)) {
  const h = head.toLowerCase();
  if (!/^[a-z]{3,}$/.test(h)) continue;
  const hs = stem(h);
  if (!vocab.has(hs)) continue;
  const gloss = String(glossRaw || "").split(/\n\n/).slice(-1)[0].slice(0, 400);
  const first = gloss.split(/\s2\.\s/)[0];
  for (const m of first.matchAll(OPP_GLOSS)) {
    const w = m[1].toLowerCase();
    if (/^(?:the|being|having|any|one|his|their|its|good|proper|due|power|mind|spirit|regard|feeling)$/.test(w)) continue;
    addPair(opp, hs, stem(w));
  }
  for (const m of first.matchAll(NOT_GLOSS)) addPair(opp, hs, stem(m[1].toLowerCase()));
  // "Syn. --" anywhere in the entry (it often comes after the 400 characters read above).
  const synLine = /Syn\.\s*--\s*([^.]{3,240})/.exec(String(glossRaw || ""));
  if (synLine) for (const w of synLine[1].split(/[;,]\s*/)) if (/^[a-z]{3,}$/i.test(w.trim())) addPair(syn, hs, stem(w.trim().toLowerCase()));
  // Word families the dictionary states: "Pride: the quality or state of being proud", "Proud:
  // feeling or manifesting pride". Read from the first sense of each paragraph.
  for (const para of String(glossRaw || "").split(/\n\n/)) {
    const lead = para.replace(/^\s*1\.\s*/, "").slice(0, 120);
    const fam = /^(?:the\s+)?(?:quality|state|condition|act|habit)(?:\s+or\s+(?:quality|state|condition|act|habit))?\s+of\s+being\s+([a-z]{3,})\b/i.exec(lead)
      || /^(?:feeling|having|full of|showing|manifesting|possessing)(?:\s+or\s+(?:feeling|having|showing|manifesting|possessing))?\s+([a-z]{3,})\b/i.exec(lead);
    if (fam && !/^(?:a|an|the|or|in|of|very|much|great|good|some|no)$/i.test(fam[1])) addPair(syn, hs, stem(fam[1].toLowerCase()));
  }
}
for (const x of vocab) {
  const m = /^(un|in|im|il|ir|dis|non)([a-z]{4,})$/.exec(x);
  // Only when the dictionary reads it as a negation of that word ("Not righteous", "want of ...").
  const g = String(dict[x] || dict[`${x}s`] || "").slice(0, 200).toLowerCase();
  if (m && vocab.has(m[2]) && new RegExp(`\\b(?:not|without|want of|lack of|opposite of|contrary to|free from|absence of)\\s+(?:\\w+\\s+){0,2}${m[2].slice(0, Math.max(4, m[2].length - 2))}`).test(g)) addPair(opp, x, m[2]);
  const f = /^([a-z]{3,})less$/.exec(x);
  if (f && vocab.has(`${f[1]}ful`)) addPair(opp, x, `${f[1]}ful`);
}
// A pair cannot be both.
for (const k of opp.keys()) syn.delete(k);

const sha = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "symbolic_memory/spiritual_index.json"))).digest("hex").slice(0, 16);
const data = {
  v: 1,
  meta: { units: N, nodes: Object.keys(nodes).length, cause: cause.length, opposites: opp.size, synonyms: syn.size, spiritualIndexSha: sha, builtBy: "symbolic/tools/build_reason_graph.mjs" },
  domains: DOMAIN_BIT,
  nodes,
  cause,
  opp: [...opp.keys()].sort().join(","),
  syn: [...syn.keys()].sort().join(",")
};
const body = `// Generated by symbolic/tools/build_reason_graph.mjs from the bundled library and dictionary. Do not edit by hand.\nexport default ${JSON.stringify(data)};\n`;
fs.writeFileSync(OUT, body);
console.log(JSON.stringify({ ...data.meta, bytes: body.length, ms: Date.now() - t0 }));
