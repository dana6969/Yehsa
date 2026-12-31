// The integrated-answer benchmark, shared by the box script (eval/integrated/bench_box.mjs) and
// the phone screen (src/phone/BenchScreen.js), so both measure the same steps the same way.
// Nothing here is simulated: every number is a clock reading around a real call the caller passes.
//
// io: {
//   now()                         -> ms (performance.now)
//   memory()                      -> { rssBytes, availBytes?, totalBytes? } | null
//   core(question)                -> Ask's core result (field note / scripture / document answer)
//   ground(question, core)        -> composeGrounded result (passages added in the same message)
//   fuse?(question, composed)     -> { text, promptMs, firstTokenMs, totalMs, tokens, checked } (optional model)
//   network?()                    -> number of network requests attempted so far (must stay 0)
// }
export const BENCH_VERSION = "ib1";

function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function pct(list, p) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

export function coreCorrect(item, core) {
  if (!core?.answered || !core?.text) return false;
  const label = [core.symbol, core.kind, core.source, core.title, ...(core.hits || []).map((h) => h?.title), core.text.slice(0, 200)].filter(Boolean).join(" ");
  return item.core.test(label);
}

export function judgeQuotes(item, grounded) {
  const quotes = grounded?.quotes || [];
  let onTopic = 0;
  let wrong = 0;
  for (const q of quotes) {
    const bookOk = !item.book || item.book.test(q.title);
    if (bookOk && item.onTopic.test(q.text)) onTopic += 1;
    else wrong += 1;
  }
  return { added: quotes.length, onTopic, wrong };
}

/** Run the fixed set once. onRow(row) after each question (for live progress on the phone). */
export async function runBench(questions, io, { onRow = null, fuse = false } = {}) {
  const rows = [];
  const startMem = io.memory?.() || null;
  let peak = startMem?.rssBytes || 0;
  const net0 = io.network?.() || 0;
  const t0 = io.now();
  for (const item of questions) {
    const a = io.now();
    const core = await io.core(item.q);
    const b = io.now();
    const grounded = await io.ground(item.q, core);
    const c = io.now();
    let fused = null;
    if (fuse && io.fuse && grounded?.text) fused = await io.fuse(item.q, grounded);
    const mem = io.memory?.() || null;
    if (mem?.rssBytes > peak) peak = mem.rssBytes;
    const judged = judgeQuotes(item, grounded);
    const row = {
      id: item.id,
      q: item.q,
      firstMs: r1(b - a),
      fullMs: r1(c - a),
      groundMs: r1(c - b),
      coreOk: coreCorrect(item, core),
      coreKind: core?.kind || null,
      ...judged,
      verified: (grounded?.quotes || []).filter((x) => x.verified).length,
      reason: grounded?.reason || null,
      quotes: (grounded?.quotes || []).map((x) => `${x.title}, ${x.where}: ${x.text.slice(0, 120)}`),
      fused: fused ? { ...fused, text: String(fused.text || "").slice(0, 300) } : null,
      rssMB: mem?.rssBytes ? Math.round(mem.rssBytes / 1048576) : null
    };
    rows.push(row);
    onRow?.(row, rows.length, questions.length);
  }
  const total = io.now() - t0;
  const first = rows.map((r) => r.firstMs);
  const full = rows.map((r) => r.fullMs);
  const warm = rows.slice(1);
  const added = rows.reduce((s, r) => s + r.added, 0);
  const onTopic = rows.reduce((s, r) => s + r.onTopic, 0);
  const fusedRows = rows.filter((r) => r.fused);
  return {
    version: BENCH_VERSION,
    questions: rows.length,
    coldFirstMs: rows[0]?.firstMs ?? null,
    coldFullMs: rows[0]?.fullMs ?? null,
    warmFirstMedianMs: r1(median(warm.map((r) => r.firstMs))),
    warmFirstP90Ms: r1(pct(warm.map((r) => r.firstMs), 90)),
    warmFullMedianMs: r1(median(warm.map((r) => r.fullMs))),
    warmFullP90Ms: r1(pct(warm.map((r) => r.fullMs), 90)),
    maxFullMs: r1(Math.max(...full)),
    under2s: full.filter((ms) => ms <= 2000).length,
    firstUnder2s: first.filter((ms) => ms <= 2000).length,
    coreCorrect: rows.filter((r) => r.coreOk).length,
    withLibraryPassage: rows.filter((r) => r.added > 0).length,
    passagesAdded: added,
    passagesOnTopic: onTopic,
    passagesWrong: added - onTopic,
    passagesVerified: rows.reduce((s, r) => s + r.verified, 0),
    fusion: fusedRows.length ? {
      runs: fusedRows.length,
      firstTokenMedianMs: r1(median(fusedRows.map((r) => r.fused.firstTokenMs).filter((x) => x != null))),
      totalMedianMs: r1(median(fusedRows.map((r) => r.fused.totalMs))),
      totalP90Ms: r1(pct(fusedRows.map((r) => r.fused.totalMs), 90)),
      promptMedianMs: r1(median(fusedRows.map((r) => r.fused.promptMs).filter((x) => x != null))),
      keptGrounded: fusedRows.filter((r) => r.fused.checked?.kept > 0).length,
      droppedSentences: fusedRows.reduce((s, r) => s + (r.fused.checked?.dropped || 0), 0)
    } : null,
    totalMs: r1(total),
    startRssMB: startMem?.rssBytes ? Math.round(startMem.rssBytes / 1048576) : null,
    peakRssMB: peak ? Math.round(peak / 1048576) : null,
    availMB: startMem?.availBytes ? Math.round(startMem.availBytes / 1048576) : null,
    totalRamMB: startMem?.totalBytes ? Math.round(startMem.totalBytes / 1048576) : null,
    networkRequests: (io.network?.() || 0) - net0,
    rows
  };
}
