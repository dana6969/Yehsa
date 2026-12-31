import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { transformSync } from "@babel/core";

const STUBS = {
  "react-native": "./test_rn_stub.mjs",
  "@react-native-async-storage/async-storage": "./test_async_storage_stub.mjs",
  "@expo/vector-icons": "./test_icons_stub.mjs",
  "expo-status-bar": "./test_expo_stub.mjs",
  "react-native-keyboard-controller": "./test_keyboard_stub.mjs",
  "react-native-safe-area-context": "./test_safe_area_stub.mjs"
};

// Metro allows extensionless imports. Node does not. Native packages are swapped for view hosts.
export async function resolve(specifier, context, nextResolve) {
  if (STUBS[specifier] || specifier.startsWith("expo-") || specifier.startsWith("@maplibre/") || specifier === "maplibre-gl" || specifier === "onnxruntime-react-native" || specifier.startsWith("onnxruntime-react-native/") || specifier === "react-native-ble-plx" || specifier === "react-native-tcp-socket" || specifier === "react-native-get-random-values") {
    const file = STUBS[specifier] || "./test_native_pkg_stub.mjs";
    return { url: new URL(file, import.meta.url).href, shortCircuit: true };
  }
  const bare = specifier.startsWith("./") || specifier.startsWith("../");
  if (bare && !/\.(?:js|mjs|cjs|json|ybk|png|webp)$/i.test(specifier)) {
    try {
      return await nextResolve(`${specifier}.js`, context);
    } catch {
      // Fall through to the original specifier so the real error stays visible.
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".css") || url.endsWith(".png") || url.endsWith(".webp")) {
    return { format: "module", source: "export default \"\"\n", shortCircuit: true };
  }
  if (url.endsWith(".json")) {
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    return { format: "module", source: `export default ${source}\n`, shortCircuit: true };
  }
  if (url.includes("/src/phone/") && url.endsWith(".js")) {
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    const transformed = transformSync(source, {
      filename: fileURLToPath(url),
      babelrc: false,
      configFile: false,
      sourceMaps: "inline",
      plugins: [["@babel/plugin-transform-react-jsx", { runtime: "automatic" }]]
    });
    let code = transformed.code.replace(/require\(\s*["'][^"']+\.(?:png|webp|jpe?g)["']\s*\)/g, "\"\"");
    if (/\brequire\s*\(/.test(code)) {
      code = `import { createRequire as __yehsaCreateRequire } from "node:module";
const require = (id) => {
  const spec = String(id);
  if (!spec.startsWith(".") && !spec.startsWith("/")) {
    const empty = new Proxy(function yehsaNative() { return null; }, { get: (_t, key) => (key === "then" ? undefined : empty), apply: () => null });
    return empty;
  }
  return __yehsaCreateRequire(import.meta.url)(id);
};
${code}`;
    }
    return { format: "module", source: code, shortCircuit: true };
  }
  return nextLoad(url, context);
}
