// The key that seals private Hunt data (sightings, family card, party list, stands).
//
// R15 fix. Before, if the secure store could not save the key, it was written to AsyncStorage in
// the clear next to the data it protects, and a secure-store READ error made a brand-new key,
// which could overwrite the real one and leave the saved data unreadable.
//
// Now:
//   - The key lives only in the secure store.
//   - A read error never makes a new key. Sealed data is left as it is and not written over, and
//     the next call tries again.
//   - A key left in AsyncStorage by an older build is still used to open what it sealed (nothing
//     is lost). It is copied into the secure store, read back, and only then removed from
//     AsyncStorage. If the copy fails, it stays where it was and the status says so.
//   - If no key can be saved securely, a new key is NOT written anywhere insecure. Private Hunt
//     data then stays in memory for this session only, and the status says so.
// Pure logic with injected storage, so it is tested without a phone.

import { keyFromText, keyToText, newKey } from "./secure_box.js";

export const KEY_NAME = "yehsa.hunt.key.v1";

export const STATUS_TEXT = {
  ok: "",
  "legacy-insecure": "Your private Hunt data uses an older key that is not in the phone's secure store. It still opens. Yehsa will move it into the secure store when the store is available.",
  "store-error": "The phone's secure store did not answer. Private Hunt data (sightings, family card, party) is not loaded or saved right now. Close and reopen Yehsa; nothing was deleted.",
  "no-secure-store": "This phone (or preview) has no secure store, so private Hunt data is kept for this session only and is not saved."
};

/**
 * secure: { get(name) -> string|null (may throw), set(name, value) (may throw) }
 * plain:  { get(name) -> string|null, remove(name) }   (AsyncStorage; read only for an old key)
 * Returns { key: Uint8Array|null, persist: boolean, status, legacy: Uint8Array|null }.
 * persist false means: do not write sealed data to disk with this key.
 */
export async function resolveHuntKey({ secure, plain, make = newKey }) {
  let stored;
  try {
    stored = await secure.get(KEY_NAME);
  } catch {
    // Never make a new key on a read error: that would orphan everything already sealed.
    return { key: null, persist: false, status: "store-error", legacy: null };
  }
  const securedKey = keyFromText(stored);
  const legacyText = await Promise.resolve(plain.get(KEY_NAME)).catch(() => null);
  const legacyKey = keyFromText(legacyText);

  if (securedKey) {
    if (legacyKey && keyToText(legacyKey) === keyToText(securedKey)) {
      await Promise.resolve(plain.remove(KEY_NAME)).catch(() => {});
      return { key: securedKey, persist: true, status: "ok", legacy: null };
    }
    // A different old key may still be the one some items were sealed with: keep it for opening.
    return { key: securedKey, persist: true, status: "ok", legacy: legacyKey };
  }

  if (legacyKey) {
    // Move the old key into the secure store, check it reads back, then drop the plain copy.
    try {
      await secure.set(KEY_NAME, keyToText(legacyKey));
      const back = keyFromText(await secure.get(KEY_NAME));
      if (back && keyToText(back) === keyToText(legacyKey)) {
        await Promise.resolve(plain.remove(KEY_NAME)).catch(() => {});
        return { key: legacyKey, persist: true, status: "ok", legacy: null };
      }
    } catch {
      // Fall through: keep using it where it is.
    }
    return { key: legacyKey, persist: true, status: "legacy-insecure", legacy: null };
  }

  const fresh = make();
  try {
    await secure.set(KEY_NAME, keyToText(fresh));
    const back = keyFromText(await secure.get(KEY_NAME));
    if (back && keyToText(back) === keyToText(fresh)) return { key: fresh, persist: true, status: "ok", legacy: null };
  } catch {
    // No secure store.
  }
  return { key: fresh, persist: false, status: "no-secure-store", legacy: null };
}
