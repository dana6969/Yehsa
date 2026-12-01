// Reasoning cases for the AI speed test (About > AI speed test on the phone, and
// eval/reasoning/bench_box.mjs on the box). Two groups, timed the same way:
//   ordinary  questions the core answers alone (no reasoning) - target under 100 ms where feasible
//   complex   questions routed to the native reasoning layer  - target under 2 s on the phone
// Every number is a clock reading around a real call the caller passes. Fixed questions, written for
// the speed test; the reasoner has no rule that mentions any of them.
export const REASON_BENCH_VERSION = "rb1";

export const REASON_BENCH = [
  { id: "o1", group: "ordinary", q: "How do I purify water in the wild?" },
  { id: "o2", group: "ordinary", q: "John 3:16" },
  { id: "o3", group: "ordinary", q: "How do I build a shelter in the snow?" },
  { id: "o4", group: "ordinary", q: "What does the Tao Te Ching say about water?" },
  { id: "o5", group: "ordinary", q: "Tao Te Ching chapter 8" },
  { id: "o6", group: "ordinary", q: "How do I signal for rescue?" },
  { id: "c1", group: "complex", q: "Do the Bhagavad Gita and the Dhammapada agree about controlling the mind?", sources: 2 },
  { id: "c2", group: "complex", q: "Compare what the Tao Te Ching and the Bible say about pride, and how does each say to avoid it?", sources: 2 },
  { id: "c3", group: "complex", q: "How is patience related to strength across my books?", sources: 0 },
  { id: "c4", group: "complex", q: "Is there a contradiction in the Dhammapada about pleasure?", sources: 1 },
  { id: "c5", group: "complex", q: "Compare Psalms 23:1 and the Tao Te Ching on want", sources: 2 },
  { id: "c6", group: "complex", q: "What do the Kybalion and the Hermetica say about the mind, and do they agree?", sources: 2 },
  { id: "c7", group: "complex", q: "What is the relationship between truth and freedom in the Bible?", sources: 1 },
  { id: "c8", group: "complex", q: "Do the Constitution and the Great War book agree about war powers?", sources: 2 }
];

function pct(list, p) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * io: { now(), core(q) -> core result, reason(q) -> { route, result, meaning } | null, routeKind?(q) }
 * Ordinary rows time io.core; complex rows time io.reason (plan + evidence + vectors + compose).
 */
export async function runReasonBench(io, { questions = REASON_BENCH, onRow = null, passes = 2 } = {}) {
  // Pass 1 is cold (models and indexes load on first use); pass 2 is the same set again, warm.
  const all = [];
  for (let pass = 1; pass <= passes; pass += 1) {
    const rows = [];
    // eslint-disable-next-line no-await-in-loop
    await runPass(io, questions, rows, pass, onRow);
    all.push(...rows);
  }
  const cold = all.filter((r) => r.pass === 1);
  const warm = all.filter((r) => r.pass === passes);
  return { version: REASON_BENCH_VERSION, passes, cold: summarize(cold), warm: summarize(warm), rows: all };
}

async function runPass(io, questions, rows, pass, onRow) {
  for (const item of questions) {
    const a = io.now();
    const got = item.group === "ordinary" ? { core: await io.core(item.q) } : { reason: await io.reason(item.q) };
    const ms = io.now() - a;
    const res = got.reason?.result || null;
    const row = {
      pass,
      id: item.id,
      group: item.group,
      q: item.q,
      ms: r1(ms),
      route: item.group === "ordinary" ? (io.routeKind ? io.routeKind(item.q) : null) : (got.reason?.route || null),
      answered: item.group === "ordinary" ? Boolean(got.core?.answered) : Boolean(res?.answered),
      quotes: res?.passages?.length || 0,
      sources: res ? new Set(res.citations.map((c) => c.sourceId)).size : 0,
      analysis: res?.reasoning?.analysis?.length || 0,
      dropped: res?.reasoning?.dropped || 0,
      confidence: res?.reasoning?.confidence?.level || null,
      meaning: got.reason ? Boolean(got.reason.meaning) : null
    };
    rows.push(row);
    onRow?.(row, rows.length, questions.length);
  }
}

function summarize(rows) {
  const summary = (group) => {
    const list = rows.filter((r) => r.group === group).map((r) => r.ms);
    return { n: list.length, firstMs: list[0] ?? null, p50Ms: r1(pct(list, 50)), p90Ms: r1(pct(list, 90)), maxMs: r1(Math.max(...list)) };
  };
  const complex = rows.filter((r) => r.group === "complex");
  return {
    ordinary: { ...summary("ordinary"), under100: rows.filter((r) => r.group === "ordinary" && r.ms <= 100).length },
    complex: {
      ...summary("complex"),
      under2s: complex.filter((r) => r.ms <= 2000).length,
      answered: complex.filter((r) => r.answered).length,
      withAnalysis: complex.filter((r) => r.analysis > 0).length,
      dropped: complex.reduce((s, r) => s + r.dropped, 0)
    }
  };
}

export function reasonBenchText(r) {
  if (!r?.cold) return "";
  const line = (label, x) => [
    `Reasoning ${label}: ordinary ${x.ordinary.n} p50 ${x.ordinary.p50Ms} ms, p90 ${x.ordinary.p90Ms} ms, under 100 ms ${x.ordinary.under100}/${x.ordinary.n}`,
    `Reasoning ${label}: complex ${x.complex.n} p50 ${x.complex.p50Ms} ms, p90 ${x.complex.p90Ms} ms, max ${x.complex.maxMs} ms, under 2 s ${x.complex.under2s}/${x.complex.n}, answered ${x.complex.answered}, with analysis ${x.complex.withAnalysis}, ungrounded sentences dropped ${x.complex.dropped}`
  ];
  return [`Reasoning cases ${r.version}, ${r.passes} passes (first cold, last warm)`, ...line("cold", r.cold), ...line("warm", r.warm)].join("\n");
}
