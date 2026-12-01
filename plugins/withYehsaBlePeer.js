// Expo config plugin for Nearby (modules/yehsa-ble-peer): phone-to-phone Bluetooth LE.
// Adds BLUETOOTH_ADVERTISE and marks BLUETOOTH_SCAN "neverForLocation" on Android 12+, because
// Yehsa scans only for its own service and never derives a location from a scan.
// Nothing here turns a radio on: Nearby stays off until the person enables it in People.
// This file is not in the app bundle.

function configPlugins() {
  return require("expo/config-plugins");
}

const NEEDED = ["android.permission.BLUETOOTH_ADVERTISE", "android.permission.BLUETOOTH_CONNECT", "android.permission.BLUETOOTH_SCAN"];

function permissionName(item) {
  return item?.$?.["android:name"] || "";
}

function applyBlePeerManifest(manifest) {
  const root = manifest.manifest;
  root.$ = root.$ || {};
  if (!root.$["xmlns:tools"]) root.$["xmlns:tools"] = "http://schemas.android.com/tools";
  if (!Array.isArray(root["uses-permission"])) root["uses-permission"] = [];
  const list = root["uses-permission"];
  for (const name of NEEDED) {
    if (!list.some((item) => permissionName(item) === name)) list.push({ $: { "android:name": name } });
  }
  const scan = list.find((item) => permissionName(item) === "android.permission.BLUETOOTH_SCAN");
  scan.$["android:usesPermissionFlags"] = "neverForLocation";
  scan.$["tools:targetApi"] = "s";
  return manifest;
}

function withYehsaBlePeer(config) {
  return configPlugins().withAndroidManifest(config, (next) => {
    next.modResults = applyBlePeerManifest(next.modResults);
    return next;
  });
}

module.exports = withYehsaBlePeer;
module.exports.applyBlePeerManifest = applyBlePeerManifest;
