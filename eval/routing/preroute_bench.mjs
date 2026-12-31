// R17: what the action-first pre-router adds per typed request (node, box CPU).
//   node eval/routing/preroute_bench.mjs [--root /path/to/checkout]
// Times the routing calls the phone makes before the notes: preRoute (if present) + documentIntent,
// over the R11 bench questions plus 50 document commands. No network.
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

const i = process.argv.indexOf("--root");
const ROOT = path.resolve(i > 0 ? process.argv[i + 1] : process.cwd());
const HERE = path.dirname(new URL(import.meta.url).pathname);
const load = async (rel) => (fs.existsSync(path.join(ROOT, rel)) ? import(pathToFileURL(path.join(ROOT, rel)).href) : {});
const { preRoute } = await load("symbolic/intent/action_first.js");
const { documentIntent } = await load("symbolic/docs/doc_find.js");
const { routeIntent } = await load("symbolic/routing/route_intent.js");
const questions = JSON.parse(fs.readFileSync(path.join(HERE, "..", "r11", "bench_questions.json"), "utf8"));
const commands = ["Download Havana Station", "Fetch the Saigon Station chronology", "Download 5 Miles to Moscow", "Download the Weather Underground FBI file", "Download Genesis Flood report", "Download 104-10059-10235", "find the Maine hunting regulations PDF", "navigate to Grand Central Station", "calculate 12 times 7", "open the bible"];
const all = [...questions, ...commands];
const run = () => {
  for (const q of all) {
    if (preRoute) preRoute(q);
    documentIntent(q);
    routeIntent(q);
  }
};
for (let k = 0; k < 20; k += 1) run();
const N = 200;
const t0 = process.hrtime.bigint();
for (let k = 0; k < N; k += 1) run();
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log(JSON.stringify({ root: ROOT, preRoute: Boolean(preRoute), requests: all.length * N, perRequestMs: +(ms / (all.length * N)).toFixed(5), totalMs: +ms.toFixed(1) }));
