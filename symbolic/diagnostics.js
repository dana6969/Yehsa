// A bounded ring of local Ask diagnostics. The phone also mirrors it to AsyncStorage.
// Nothing here is sent off the device.

const MAX = 40;
const ring = [];

export function logDiagnostic(entry = {}) {
  const error = entry.error;
  ring.push({
    at: entry.at || new Date().toISOString(),
    stage: String(entry.stage || "ask"),
    engine: String(entry.engine || "ask"),
    error: String(error?.message || error || entry.message || "unknown")
  });
  while (ring.length > MAX) ring.shift();
  return ring.at(-1);
}

export function diagnostics() {
  return ring.slice();
}

export function clearDiagnostics() {
  ring.length = 0;
}

export const DIAGNOSTICS_KEY = "yehsa.diagnostics.v1";
export const DIAGNOSTICS_MAX = MAX;
