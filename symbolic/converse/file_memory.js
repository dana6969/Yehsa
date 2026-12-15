// Node-only persistence for conversational memory. The phone bundle must not
// import this file: Metro cannot resolve node:fs. The app stores the same
// JSON with AsyncStorage (yehsa.converse.v1 in YehsaApp.js).

import fs from "node:fs";
import path from "node:path";

export function fileMemory(dir) {
  const file = path.join(dir, "converse.json");
  return {
    load() {
      try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
      } catch {
        return null;
      }
    },
    save(data) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
    }
  };
}
