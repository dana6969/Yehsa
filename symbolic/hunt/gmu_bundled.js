// The hunting-unit boundaries that ship in the app, loaded only when the unit layer or a unit
// lookup first needs them (they are not read at startup or on the Ask path).
let cached = null;

export async function bundledGmuPacks() {
  if (cached) return cached;
  const [me, pa] = await Promise.all([import("./gmu_data/ME.js"), import("./gmu_data/PA.js")]);
  cached = [me.default, pa.default];
  return cached;
}
