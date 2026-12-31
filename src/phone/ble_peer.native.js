// Talks to the YehsaBlePeer native module (modules/yehsa-ble-peer): advertise the Yehsa service and
// accept sealed frames while Nearby is on, and write sealed frames to nearby Yehsa phones.
// Nothing here runs until the person turns on Nearby in People.
import { requireOptionalNativeModule } from "expo";

const native = requireOptionalNativeModule("YehsaBlePeer");

export function nearbySupported() {
  try {
    return Boolean(native) && native.state()?.supported === true;
  } catch {
    return false;
  }
}

async function askPermissions() {
  let rn;
  try {
    rn = await import("react-native");
  } catch {
    return { ok: false, reason: "Permissions could not be checked." };
  }
  const { Platform, PermissionsAndroid } = rn;
  if (Platform?.OS !== "android" || !PermissionsAndroid?.requestMultiple) return { ok: true };
  const P = PermissionsAndroid.PERMISSIONS || {};
  const wanted = Number(Platform.Version) >= 31
    ? [P.BLUETOOTH_ADVERTISE, P.BLUETOOTH_CONNECT, P.BLUETOOTH_SCAN].filter(Boolean)
    // Android 11 and older only let an app scan for Bluetooth with location permission.
    // Yehsa does not read a location from the scan.
    : [P.ACCESS_FINE_LOCATION].filter(Boolean);
  if (!wanted.length) return { ok: true };
  const result = await PermissionsAndroid.requestMultiple(wanted);
  const ok = wanted.every((perm) => result?.[perm] === PermissionsAndroid.RESULTS.GRANTED);
  if (ok) return { ok: true };
  const never = wanted.some((perm) => result?.[perm] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
  return {
    ok: false,
    reason: Number(Platform.Version) >= 31
      ? `Yehsa needs "Nearby devices" to find and reach other Yehsa phones.${never ? " Turn it on in Android Settings, Apps, Yehsa, Permissions." : " Allow it when asked."}`
      : `On this Android version, Bluetooth scanning needs the location permission (Yehsa does not read your location from it).${never ? " Turn it on in Android Settings, Apps, Yehsa, Permissions." : " Allow it when asked."}`
  };
}

export async function startNearbyRadio() {
  if (!native) return { ok: false, reason: "This build has no Nearby module. Update Yehsa." };
  const allowed = await askPermissions();
  if (!allowed.ok) return allowed;
  try {
    const result = await native.start();
    return { ok: result?.ok === true, reason: result?.reason || null };
  } catch {
    return { ok: false, reason: "Nearby did not start. Turn Bluetooth off and on, then try again." };
  }
}

export async function stopNearbyRadio() {
  try {
    await native?.stop?.();
  } catch {
    // Already stopped.
  }
  return true;
}

export async function sendNearbyFrames(frames, scanMs) {
  if (!native?.send) return { peers: 0, delivered: 0, reason: "unsupported" };
  try {
    const result = await native.send(frames, Math.round(scanMs));
    return { peers: Number(result?.peers) || 0, delivered: Number(result?.delivered) || 0, reason: result?.reason || null };
  } catch {
    return { peers: 0, delivered: 0, reason: "error" };
  }
}

export function onNearbyFrame(listener) {
  if (!native?.addListener) return () => {};
  const sub = native.addListener("onFrame", (event) => listener(String(event?.peer || ""), String(event?.data || "")));
  return () => sub?.remove?.();
}
