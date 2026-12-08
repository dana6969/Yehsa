// Score the conversational development suite and print latency, memory, and CPU.
//   node eval/converse/run_dev.mjs
import os from "node:os";
import { runDevConversations } from "./dev_suite.mjs";

const cpu0 = process.cpuUsage();
const t0 = process.hrtime.bigint();
const cases = runDevConversations();
const elapsed = Number(process.hrtime.bigint() - t0) / 1e6;
const cpu = process.cpuUsage(cpu0);
const by = {};
for (const item of cases) {
  if (!by[item.category]) by[item.category] = { n: 0, pass: 0 };
  by[item.category].n += 1;
  if (item.pass) by[item.category].pass += 1;
  else console.log(`FAIL ${item.category} ${item.id}: ${item.why}`);
}
const mem = process.memoryUsage();
const status = os.platform() === "linux" ? null : null;
console.log(JSON.stringify({
  cases: cases.length,
  pass: cases.filter((item) => item.pass).length,
  fail: cases.filter((item) => !item.pass).length,
  by,
  elapsedMs: Math.round(elapsed),
  cpuMsPerCase: Math.round((cpu.user + cpu.system) / 1000 / cases.length),
  heapUsed: mem.heapUsed,
  rss: mem.rss,
  host: status
}, null, 2));
if (cases.some((item) => !item.pass)) process.exit(1);
