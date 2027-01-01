// Keep llama.rn JNI classes if a release build turns minify on, and leave the
// optional offline model on CPU. OpenCL/Hexagon stay off: n_gpu_layers is 0.
const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const TAG = "# yehsa: llama.rn";
const RULES = `${TAG}
-keep class com.rnllama.** { *; }
`;

module.exports = function withLlamaRn(config) {
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      if (!current.includes(TAG)) fs.writeFileSync(file, `${current.trimEnd()}\n\n${RULES}`);
      return mod;
    }
  ]);
};
