// Nearby (phone-to-phone Bluetooth) is Android only. The browser preview and other platforms get
// an honest "not available"; nothing pretends to send.
export function nearbySupported() {
  return false;
}
export async function startNearbyRadio() {
  return { ok: false, reason: "Nearby needs the Android app. It is not in this preview." };
}
export async function stopNearbyRadio() {
  return true;
}
export async function sendNearbyFrames() {
  return { peers: 0, delivered: 0, reason: "unsupported" };
}
export function onNearbyFrame() {
  return () => {};
}
