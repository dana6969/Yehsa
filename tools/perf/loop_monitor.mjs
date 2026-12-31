// Measures how long the JS thread is blocked. A 2 ms interval timer records how late each tick
// fires; a late tick means synchronous work held the thread. Spans over 16 ms are dropped frames
// on a 60 Hz phone. Real clock readings only; nothing here is estimated.
export function startLoopMonitor({ tickMs = 2, frameMs = 16 } = {}) {
  const spans = [];
  let last = performance.now();
  const started = last;
  const handle = setInterval(() => {
    const now = performance.now();
    const late = now - last - tickMs;
    if (late > frameMs) spans.push(late);
    last = now;
  }, tickMs);
  return {
    stop() {
      clearInterval(handle);
      const wall = performance.now() - started;
      const sorted = [...spans].sort((a, b) => a - b);
      const sum = spans.reduce((s, x) => s + x, 0);
      return {
        wallMs: Math.round(wall),
        blockedOver16: spans.length,
        blockedOver50: spans.filter((x) => x > 50).length,
        blockedOver100: spans.filter((x) => x > 100).length,
        maxBlockMs: Math.round(sorted.at(-1) || 0),
        p90BlockMs: Math.round(sorted[Math.floor(sorted.length * 0.9)] || 0),
        blockedTotalMs: Math.round(sum),
        blockedShare: wall > 0 ? Math.round((sum / wall) * 1000) / 1000 : 0
      };
    }
  };
}
