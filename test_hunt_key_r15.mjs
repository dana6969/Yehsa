import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { KEY_NAME, resolveHuntKey } from "./symbolic/hunt/hunt_key.js";
import { keyToText, newKey, open, seal } from "./symbolic/hunt/secure_box.js";

function stores({ secureFails = false, secureReadThrows = false } = {}) {
  const secureMap = new Map();
  const plainMap = new Map();
  return {
    secureMap,
    plainMap,
    secure: {
      async get(name) { if (secureReadThrows) throw new Error("keystore locked"); return secureMap.get(name) ?? null; },
      async set(name, value) { if (secureFails) throw new Error("no secure store"); secureMap.set(name, value); }
    },
    plain: { async get(name) { return plainMap.get(name) ?? null; }, async remove(name) { plainMap.delete(name); } }
  };
}

test("a new key goes only to the secure store", async () => {
  const s = stores();
  const got = await resolveHuntKey(s);
  assert.equal(got.status, "ok");
  assert.equal(got.persist, true);
  assert.equal(s.secureMap.get(KEY_NAME), keyToText(got.key));
  assert.equal(s.plainMap.size, 0);
});

test("no secure store: the key is not written anywhere and nothing sealed is persisted", async () => {
  const s = stores({ secureFails: true });
  const got = await resolveHuntKey(s);
  assert.equal(got.status, "no-secure-store");
  assert.equal(got.persist, false);
  assert.equal(s.plainMap.size, 0, "never falls back to AsyncStorage");
});

test("a secure-store read error never makes a new key (old data stays openable)", async () => {
  const s = stores({ secureReadThrows: true });
  const got = await resolveHuntKey(s);
  assert.equal(got.status, "store-error");
  assert.equal(got.key, null);
  assert.equal(s.secureMap.size, 0);
});

test("an old key left in AsyncStorage is moved into the secure store, data still opens, nothing lost", async () => {
  const s = stores();
  const old = newKey();
  s.plainMap.set(KEY_NAME, keyToText(old));
  const sealed = seal({ members: [{ name: "Sam" }] }, old);
  const got = await resolveHuntKey(s);
  assert.equal(got.status, "ok");
  assert.equal(keyToText(got.key), keyToText(old));
  assert.equal(s.secureMap.get(KEY_NAME), keyToText(old));
  assert.equal(s.plainMap.has(KEY_NAME), false, "removed only after the secure copy read back");
  assert.deepEqual(open(sealed, got.key), { members: [{ name: "Sam" }] });
});

test("if the old key cannot be moved it keeps working where it is, and says so", async () => {
  const s = stores({ secureFails: true });
  const old = newKey();
  s.plainMap.set(KEY_NAME, keyToText(old));
  const got = await resolveHuntKey(s);
  assert.equal(got.status, "legacy-insecure");
  assert.equal(keyToText(got.key), keyToText(old));
  assert.equal(s.plainMap.has(KEY_NAME), true, "not deleted");
});

test("a secure key plus a different old key: both kept, the old one only for opening", async () => {
  const s = stores();
  const secureKey = newKey();
  const old = newKey();
  s.secureMap.set(KEY_NAME, keyToText(secureKey));
  s.plainMap.set(KEY_NAME, keyToText(old));
  const got = await resolveHuntKey(s);
  assert.equal(keyToText(got.key), keyToText(secureKey));
  assert.equal(keyToText(got.legacy), keyToText(old));
});

test("hunt_state never writes the key with AsyncStorage", () => {
  const src = fs.readFileSync("src/phone/hunt_state.js", "utf8");
  assert.doesNotMatch(src, /AsyncStorage\.setItem\((KEY_NAME|"yehsa\.hunt\.key|[^,]*key[^,]*,)/i);
  assert.match(src, /resolveHuntKey/);
});
