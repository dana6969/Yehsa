// The speed test's optional small-model step. This build has no on-device language model, so the
// "Run with small model" button is hidden. (A benchmark-only build adds bench_fusion.native.js.)
export async function benchFusion() {
  return { ok: false, reason: "This build has no small model. Yehsa's answers here use no language model." };
}
benchFusion.available = false;
