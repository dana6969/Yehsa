// Web: the bundled books are read on the phone only (book_assets.native.js). Tests pass their
// own reader to the library source.
export const bookAssetsAvailable = false;

let readerOverride = null;

/** Tests supply a reader for the real .ybk files. The phone build does not set this. */
export function setBookAssetReader(fn) {
  readerOverride = typeof fn === "function" ? fn : null;
}

export async function readBookAsset(file) {
  if (readerOverride) return readerOverride(file);
  return null;
}
