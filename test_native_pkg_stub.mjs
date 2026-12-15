const callable = () => null;
const api = new Proxy(callable, {
  get(target, prop) {
    if (prop === "then") return undefined;
    if (prop === "remove") return () => {};
    return api;
  },
  apply() { return null; }
});

export const Asset = { fromModule: () => ({ downloadAsync: async () => {}, localUri: "", uri: "" }) };
export const documentDirectory = "file:///tmp/yehsa/";
export const cacheDirectory = "file:///tmp/yehsa/";
export const EncodingType = { UTF8: "utf8" };
export async function readAsStringAsync() { return ""; }
export async function writeAsStringAsync() {}
export async function getInfoAsync() { return { exists: false }; }
export async function makeDirectoryAsync() {}
export async function deleteAsync() {}
export async function getItemAsync() { return null; }
export async function setItemAsync() {}
export async function deleteItemAsync() {}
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
export async function getDocumentAsync() { return { canceled: true, assets: [] }; }
export const openDatabaseSync = () => api;
export default api;
