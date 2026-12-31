const callable = () => null;
const api = new Proxy(callable, {
  get(target, prop) {
    if (prop === "then") return undefined;
    if (prop === "remove") return () => {};
    return api;
  },
  apply() { return null; }
});

const files = globalThis.__yehsaFs || (globalThis.__yehsaFs = new Map());

export const Asset = { fromModule: () => ({ downloadAsync: async () => {}, localUri: "", uri: "" }) };
export const documentDirectory = "file:///tmp/yehsa/";
export const cacheDirectory = "file:///tmp/yehsa/";
export const EncodingType = { UTF8: "utf8" };
export async function readAsStringAsync(uri) { return files.has(uri) ? files.get(uri) : ""; }
export async function writeAsStringAsync(uri, text) { files.set(uri, String(text ?? "")); }
export async function getInfoAsync(uri) { return { exists: files.has(uri) }; }
export async function makeDirectoryAsync() {}
export async function deleteAsync(uri) { files.delete(uri); }
export async function getItemAsync() { return null; }
export async function setItemAsync() {}
export async function deleteItemAsync() {}
export async function isAvailableAsync() { return globalThis.__yehsaShareAvailable !== false; }
export async function shareAsync(uri, opts) {
  globalThis.__yehsaShareFile = { uri, opts, body: files.get(uri) || "" };
}
export async function getStringAsync() { return globalThis.__yehsaClipboard || ""; }
export async function setStringAsync(value) { globalThis.__yehsaClipboard = String(value ?? ""); }
export function useCameraPermissions() { return [{ granted: false }, async () => ({ granted: false })]; }
export const CameraView = () => null;
export const Barometer = api;
export const Accelerometer = api;
export const Magnetometer = api;
export const StatusBar = () => null;
export async function getBatteryLevelAsync() { return 1; }
export async function getBatteryStateAsync() { return 0; }
export function addBatteryStateListener() { return { remove() {} }; }
export const BatteryState = { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 };
export function getRandomBytes(length) { return new Uint8Array(length); }
export function createAudioPlayer() { return { play() {}, pause() {}, remove() {} }; }
export async function setAudioModeAsync() {}
export function speak() {}
export function stop() {}
export async function getDocumentAsync() {
  return globalThis.__yehsaPick || { canceled: true, assets: [] };
}
export const openDatabaseSync = () => api;
export default api;
