// Collect actual license/notice files from the pinned production dependency tree.
// Byte-for-byte deduplication retains each copyright text and lists every package/version.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const groups = new Map(), missing = [], seen = new Set();
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir || meta.dev) continue;
  const name = dir.split("node_modules/").at(-1), id = name+"@"+(meta.version||"unknown");
  if (!fs.existsSync(dir)) { missing.push({id,license:meta.license||"unknown",reason:"not installed (possibly platform-specific)"}); continue; }
  if (seen.has(id)) continue;
  seen.add(id);
  const files = fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile() && /^(?:licen[cs]e|copying|notice)(?:[._-].*)?$/i.test(f.name)).map(f=>f.name).sort();
  if (!files.length) { missing.push({id,license:meta.license||"unknown",reason:"no top-level copyright/license file found; review manually"}); continue; }
  for(const file of files) {
    const body=fs.readFileSync(path.join(dir,file),"utf8");
    if (!body.trim()) { missing.push({id,license:meta.license||"unknown",reason:"empty "+file});continue; }
    const hash=crypto.createHash("sha256").update(body).digest("hex");
    if (!groups.has(hash)) groups.set(hash,{hash,body,packages:[]});
    groups.get(hash).packages.push({id,file,license:meta.license||"unknown"});
  }
}
const inventory={schema:1,scope:"Installed non-development npm dependency license and notice files; not a native Gradle/data license audit.",groups:[...groups.values()],missing};
fs.writeFileSync("licenses/production-notices.json",JSON.stringify(inventory)+"\n");
console.log(`Collected ${inventory.groups.length} distinct texts for ${new Set(inventory.groups.flatMap(g=>g.packages.map(p=>p.id))).size} package versions; ${missing.length} missing/platform entries require review.`);
