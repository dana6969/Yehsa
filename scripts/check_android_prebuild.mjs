// Run after Expo prebuild in an isolated checkout. This does not inspect a signed APK.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.argv[2] || ".");
const read = path => readFileSync(resolve(root, path), "utf8");
const config = JSON.parse(read("app.json")).expo;
const gradle = read("android/app/build.gradle");
assert.equal(gradle.match(/applicationId\s+["']([^"']+)/)?.[1], config.android.package);
assert.equal(gradle.match(/versionName\s+["']([^"']+)/)?.[1], config.version);
assert.equal(gradle.match(/versionCode\s+(\d+)/)?.[1], String(config.android.versionCode));
assert.match(gradle, /ndk\s*\{\s*abiFilters\s+["']arm64-v8a["']\s*\}/);
assert.match(read("android/gradle.properties"), /^reactNativeArchitectures=arm64-v8a$/m);

const manifest = read("android/app/src/main/AndroidManifest.xml");
const app = manifest.match(/<application\b[^>]*>/)?.[0] || "";
assert.match(app, /android:allowBackup="false"/);
assert.match(app, /android:networkSecurityConfig="@xml\/yehsa_network_security"/);
const activity = manifest.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>/)?.[0] || "";
assert.match(activity, /android:windowSoftInputMode="adjustResize"/);
for (const permission of ["ACCESS_FINE_LOCATION", "BLUETOOTH_SCAN", "BLUETOOTH_CONNECT", "BLUETOOTH_ADVERTISE"]) {
  assert.ok(manifest.includes('android:name="android.permission.' + permission + '"'), permission);
}
const policy = read("android/app/src/main/res/xml/yehsa_network_security.xml");
assert.match(policy, /<base-config\s+cleartextTrafficPermitted="false"/);
assert.equal(policy.match(/cleartextTrafficPermitted="true"/g)?.length, 1);
assert.deepEqual([...policy.matchAll(/<domain\b([^>]*)>([^<]+)<\/domain>/g)].map(([, attrs, host]) => {
  assert.match(attrs, /includeSubdomains="false"/);
  return host;
}).sort(), ["127.0.0.1", "localhost"]);

const { dependencies } = JSON.parse(execFileSync(process.execPath, [
  resolve(root, "node_modules/.bin/expo-modules-autolinking"),
  "react-native-config", "--platform", "android", "--json"
], { cwd: root, encoding: "utf8" }));
for (const name of ["@maplibre/maplibre-react-native", "react-native-ble-plx", "llama.rn"]) {
  assert.ok(dependencies[name]?.platforms?.android?.packageInstance, "Missing Android link for " + name);
}
assert.ok(statSync(resolve(dependencies["llama.rn"].root,
  "android/src/main/jniLibs/arm64-v8a/librnllama.so")).size > 0);
console.log("Android prebuild passed for", config.android.package, config.version, "arm64-v8a");
