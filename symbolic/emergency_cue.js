// The emergency cue shared by the core answer gate and the phone-side reasoning planner. No imports,
// so it bundles for Hermes (answer_gate.js pulls in the node-only knowledge index).
export function isEmergency(raw) {
  return /\b(nosebleed|choking|can'?t breathe|cannot breathe|not breathing|cpr|anaphyla|epinephrine|seizure|heart attack|chest pressure|shock|chemical.{0,12}eye|unresponsive|severe bleeding|tourniquet)\b/i.test(String(raw || ""));
}
