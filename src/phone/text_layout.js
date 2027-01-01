// Dimensions are density-independent. Keep the user's chosen text size.
export function textLayout(width, fontScale = 1, appScale = 1) {
  const scale = Math.max(1, fontScale * appScale);
  const available = Math.max(0, width - 48);
  const tileColumns = available >= 2 * 132 * scale + 10 ? 2 : 1;
  return {
    tileBasis: tileColumns === 1 ? "100%" : "47%",
    railWidth: Math.min(104, Math.ceil(64 * scale))
  };
}
