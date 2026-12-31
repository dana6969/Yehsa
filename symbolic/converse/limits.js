// Bounds for conversational reasoning. Callers may override any field.
// Nothing here is on the getMappedAction hot path.

export const DEFAULT_LIMITS = Object.freeze({
  depth: 4,
  hops: 4,
  passes: 2,
  timeMs: 40,
  maxTurns: 24,
  maxArchive: 200,
  maxRecords: 400,
  maxEdges: 800,
  maxCandidates: 8,
  inductiveMin: 3,
  retrieveK: 4
});

export function limitsOf(extra) {
  return { ...DEFAULT_LIMITS, ...(extra || {}) };
}
