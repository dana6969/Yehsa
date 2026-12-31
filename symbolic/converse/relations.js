// Relational layer beside the existing indexes.
// Verified edges come from a source with provenance. Inferred edges record the
// rule and the edges they came from. A cause chain is reported as a path; it is
// not stored as a new verified CAUSES link.

import { limitsOf } from "./limits.js";
import { normId, sameStem, titleCase } from "./text.js";

export const RELATIONS = Object.freeze([
  "IS_A", "PART_OF", "CAUSES", "REQUIRES", "CONTRADICTS", "SUPPORTS",
  "PRECEDES", "IMPLIES", "RESEMBLES", "DIFFERS_FROM", "DEPENDS_ON"
]);

const TRANSITIVE = new Set(["IS_A", "PART_OF", "DEPENDS_ON", "PRECEDES"]);
const SYMMETRIC = new Set(["CONTRADICTS", "RESEMBLES", "DIFFERS_FROM"]);

export function emptyRelations() {
  return { nodes: [], edges: [] };
}

export function nodeId(name) {
  return normId(name);
}

export function addNode(graph, name) {
  const id = nodeId(name);
  if (!id) return null;
  let node = graph.nodes.find((item) => item.id === id);
  if (!node) {
    node = { id, name: String(name).trim() };
    graph.nodes.push(node);
  }
  return node;
}

export function addEdge(graph, input, limits = limitsOf()) {
  const rel = String(input?.rel || "").toUpperCase();
  if (!RELATIONS.includes(rel)) return { ok: false, reason: `unknown relation ${rel}` };
  const from = addNode(graph, input.from);
  const to = addNode(graph, input.to);
  if (!from || !to) return { ok: false, reason: "missing endpoint" };
  if (graph.edges.length >= limits.maxEdges) return { ok: false, reason: "edge limit" };
  const edge = {
    id: input.id || `e-${graph.edges.length + 1}`,
    from: from.id,
    to: to.id,
    rel,
    status: input.status || "unresolved",
    confidence: Number.isFinite(input.confidence) ? input.confidence : input.status === "verified" ? 0.9 : 0.4,
    provenance: input.provenance || null,
    evidence: input.evidence || [],
    inferredBy: input.inferredBy || null,
    validFrom: input.validFrom || null,
    validUntil: input.validUntil || null,
    at: input.at || new Date().toISOString()
  };
  if (edge.status === "verified" && !edge.provenance) edge.status = "unresolved";
  graph.edges.push(edge);
  if (SYMMETRIC.has(rel)) {
    const back = graph.edges.find((item) => item.from === to.id && item.to === from.id && item.rel === rel);
    if (!back) {
      graph.edges.push({
        ...edge,
        id: `${edge.id}-sym`,
        from: to.id,
        to: from.id,
        status: "inferred",
        inferredBy: { rule: "symmetric", fromIds: [edge.id] },
        provenance: null
      });
    }
  }
  return { ok: true, edge };
}

export function edgesFrom(graph, id, rel) {
  return graph.edges.filter((edge) => edge.from === id && (!rel || edge.rel === rel) && !expired(edge));
}

function expired(edge, now = Date.now()) {
  if (edge.validUntil && Date.parse(edge.validUntil) < now) return true;
  if (edge.validFrom && Date.parse(edge.validFrom) > now) return true;
  return false;
}

export function findNode(graph, text) {
  const id = nodeId(text);
  if (!id) return null;
  return graph.nodes.find((node) => node.id === id || sameStem(node.id, id) || node.id.split(" ").includes(id)) || null;
}

/**
 * Walk one relation up to limits.hops. Cycles stop that branch and are reported.
 * Transitive relations may be stored as inferred. CAUSES is never stored across hops.
 */
export function walk(graph, startName, rel, limits = limitsOf()) {
  const start = findNode(graph, startName);
  if (!start) return { paths: [], cycles: [], truncated: false };
  const paths = [];
  const cycles = [];
  const stack = [{ id: start.id, path: [], seen: new Set([start.id]) }];
  const maxSteps = limits.maxSteps || 4096;
  let steps = 0;
  let truncated = false;
  while (stack.length) {
    steps += 1;
    if (steps > maxSteps) {
      truncated = true;
      break;
    }
    const current = stack.pop();
    if (current.path.length >= limits.hops) {
      truncated = true;
      continue;
    }
    for (const edge of edgesFrom(graph, current.id, rel)) {
      if (current.seen.has(edge.to)) {
        cycles.push({ at: edge.to, edge: edge.id, path: current.path.map((item) => item.id) });
        continue;
      }
      const nextPath = [...current.path, edge];
      paths.push(nextPath);
      const seen = new Set(current.seen);
      seen.add(edge.to);
      stack.push({ id: edge.to, path: nextPath, seen });
    }
  }
  if (TRANSITIVE.has(rel)) {
    for (const path of paths) {
      if (path.length < 2) continue;
      const from = path[0].from;
      const to = path[path.length - 1].to;
      const exists = graph.edges.some((edge) => edge.from === from && edge.to === to && edge.rel === rel);
      if (!exists && graph.edges.length < limits.maxEdges) {
        graph.edges.push({
          id: `inf-${from}-${rel}-${to}`,
          from,
          to,
          rel,
          status: "inferred",
          confidence: Math.min(...path.map((edge) => edge.confidence || 0.4)),
          provenance: null,
          evidence: [],
          inferredBy: { rule: "transitive", fromIds: path.map((edge) => edge.id) },
          validFrom: null,
          validUntil: null,
          at: new Date().toISOString()
        });
      }
    }
  }
  return { paths, cycles, truncated, start };
}

export function direct(graph, fromName, rel) {
  const node = findNode(graph, fromName);
  if (!node) return [];
  return edgesFrom(graph, node.id, rel);
}

export function contradicting(graph, names) {
  const ids = names.map((name) => findNode(graph, name)?.id).filter(Boolean);
  return graph.edges.filter((edge) => edge.rel === "CONTRADICTS" && ids.includes(edge.from) && ids.includes(edge.to));
}

export function labelOf(graph, id) {
  return graph.nodes.find((node) => node.id === id)?.name || titleCase(id);
}
