// R15b Nearby: the same sealed Online events between phones over a simulated Bluetooth carrier.
// The radio itself (modules/yehsa-ble-peer) needs two real phones; this drives everything above it.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { generateIdentity, publicCard } from "./symbolic/peer_chat.js";
import { createChannel, emptyOnlineState } from "./symbolic/online/channel.js";
import { createRelayPool, wrapPacket } from "./symbolic/online/nostr.js";
import { createReassembler, createRoutedPool, framesForEvent, nearbyState, FRAME_DATA_CHARS } from "./symbolic/online/nearby.js";
import { deliveryState } from "./symbolic/online/pairing.js";
import { createFakeRelayNetwork, tick } from "./test_support_fake_relay.mjs";

const RELAYS = ["wss://relay-one.example.org"];

// A fake air: a phone with Nearby on hears frames written by phones "in range".
function createAir() {
  const phones = new Set();
  return {
    phones,
    join(p) { phones.add(p); },
    async send(from, frames) {
      const reach = [...phones].filter((p) => p !== from && p.nearbyOn && p.inRange);
      for (const p of reach) for (const f of frames) p.hear(from.name, f);
      return { peers: reach.length, delivered: reach.length, reason: reach.length ? null : "no-peers" };
    }
  };
}

function phone(air, net, name, clock, identity = generateIdentity()) {
  const me = { name, identity, nearbyOn: false, inRange: true, saved: null, frames: [] };
  const reassembler = createReassembler({ now: () => clock.t });
  let channel;
  const relay = createRelayPool({ relays: RELAYS, WebSocketImpl: net.FakeSocket, onEvent: (e) => channel.onEvent(e), setTimer: (fn) => setTimeout(fn, 1e9).unref(), clearTimer: clearTimeout });
  const pool = createRoutedPool({ relay, nearby: { isOn: () => me.nearbyOn, send: (frames) => { me.frames.push(...frames); return air.send(me, frames); } } });
  channel = createChannel({ me: identity, state: { ...emptyOnlineState(), relays: RELAYS }, persist: async (s) => { me.saved = JSON.stringify(s); }, pool, now: () => clock.t });
  me.hear = (peer, text) => {
    const event = reassembler.push(peer, text);
    if (event) channel.onEvent(event);
  };
  me.channel = channel;
  me.pool = pool;
  me.card = publicCard(identity);
  air.join(me);
  return me;
}

async function settle(n = 8) {
  for (let i = 0; i < n; i += 1) await tick();
}

async function pairVerified(a, b) {
  const x = await a.channel.addContact({ name: b.name, card: b.card, scanned: true });
  const y = await b.channel.addContact({ name: a.name, card: a.card, scanned: true });
  return { ab: x.contact.id, ba: y.contact.id };
}

test("frames: an event splits into short frames and comes back exactly; tampering and junk are dropped", () => {
  const event = wrapPacket(new Uint8Array(400).fill(7), "ab".repeat(32), 1_800_000_000);
  const frames = framesForEvent(event);
  assert.ok(frames.length > 1);
  for (const f of frames) assert.ok(Buffer.byteLength(f) <= 512 && f.length <= FRAME_DATA_CHARS + 30);
  const r = createReassembler();
  let out = null;
  for (const f of [...frames].reverse()) out = r.push("peer", f) || out;
  assert.deepEqual(out, event);
  const bad = createReassembler();
  const tampered = frames.map((f, i) => (i === 1 ? f.slice(0, -2) + (f.endsWith("A") ? "BB" : "AA") : f));
  let got = null;
  for (const f of tampered) got = bad.push("peer", f) || got;
  assert.equal(got, null, "a changed frame fails event verification");
  assert.equal(createReassembler().push("p", "Y1 zz 0 1 x"), null);
  assert.equal(createReassembler().push("p", `Y1 ${"a".repeat(16)} 0 999 x`), null);
});

test("Online off, Nearby on: two verified phones talk both ways over Bluetooth only, with acks", async () => {
  const air = createAir();
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(air, net, "Dana", clock);
  const B = phone(air, net, "Sam", clock);
  const { ab, ba } = await pairVerified(A, B);
  const off = await A.channel.send(ab, "x");
  assert.equal(off.ok, false, "nothing to carry it while both are off");
  A.nearbyOn = true;
  B.nearbyOn = true;
  const sent = await A.channel.send(ab, "Over by the creek");
  assert.equal(sent.ok, true);
  await settle();
  assert.equal(B.channel.state().contacts[ba].messages.at(-1).text, "Over by the creek");
  const mine = A.channel.state().contacts[ab].messages.at(-1);
  assert.equal(mine.status, "delivered");
  assert.equal(mine.via, "nearby");
  await B.channel.send(ba, "Copy");
  await settle();
  assert.equal(A.channel.state().contacts[ab].messages.at(-1).text, "Copy");
  assert.equal(net.relay(RELAYS[0]).seenByRelay.length, 0, "no relay was used");
  const air1 = A.frames.join("") + B.frames.join("");
  for (const plain of ["creek", "Copy", A.identity.boxPublic, B.identity.signPublic]) assert.equal(air1.includes(plain), false, plain);
});

test("Nearby carries only for verified contacts; an unverified one stays held with a reason", async () => {
  const air = createAir();
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(air, net, "Dana", clock);
  const B = phone(air, net, "Sam", clock);
  const x = await A.channel.addContact({ name: "Sam", card: B.card });
  await B.channel.addContact({ name: "Dana", card: A.card, scanned: true });
  A.nearbyOn = true;
  B.nearbyOn = true;
  const sent = await A.channel.send(x.contact.id, "hi");
  assert.equal(sent.status, "held");
  assert.equal(A.frames.length, 0, "nothing went on the air");
  assert.match(nearbyState({ on: true, running: true, last: A.pool.lastNearby() }).next, /verified/);
});

test("no phone in range: held, then sent when one comes in range; a bystander phone cannot read it", async () => {
  const air = createAir();
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(air, net, "Dana", clock);
  const B = phone(air, net, "Sam", clock);
  const C = phone(air, net, "Stranger", clock);
  const { ab, ba } = await pairVerified(A, B);
  A.nearbyOn = true;
  B.nearbyOn = true;
  C.nearbyOn = true;
  B.inRange = false;
  C.inRange = false;
  const first = await A.channel.send(ab, "Held one");
  assert.equal(first.status, "held");
  assert.equal(nearbyState({ on: true, running: true, last: A.pool.lastNearby() }).label, "Nearby is on: no Yehsa phone in range");
  B.inRange = true;
  C.inRange = true;
  await A.channel.flush();
  await settle();
  assert.equal(B.channel.state().contacts[ba].messages.at(-1).text, "Held one");
  assert.equal(A.channel.state().contacts[ab].messages.at(-1).status, "delivered");
  assert.equal(Object.keys(C.channel.state().contacts).length, 0);
  assert.equal(JSON.stringify(C.channel.state()).includes("Held one"), false);
});

test("disappearing: the sender's timer rides inside the sealed message and both phones delete on time", async () => {
  const air = createAir();
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(air, net, "Dana", clock);
  const B = phone(air, net, "Sam", clock);
  const { ab, ba } = await pairVerified(A, B);
  A.nearbyOn = true;
  B.nearbyOn = true;
  const bad = await A.channel.send(ab, "x", { expireInMs: 5 });
  assert.equal(bad.ok, false);
  await A.channel.send(ab, "Gone in five", { expireInMs: 5 * 60 * 1000 });
  await A.channel.send(ab, "Keep this");
  await settle();
  const onB = B.channel.state().contacts[ba].messages.find((m) => m.text === "Gone in five");
  assert.equal(onB.expireAt, 1_800_000_000_000 + 5 * 60 * 1000, "B uses the sender's timer");
  clock.t += 5 * 60 * 1000 + 1;
  await A.channel.sweepExpired();
  await B.channel.sweepExpired();
  assert.deepEqual(A.channel.state().contacts[ab].messages.map((m) => m.text), ["Keep this"]);
  assert.deepEqual(B.channel.state().contacts[ba].messages.map((m) => m.text), ["Keep this"]);
  assert.equal(B.saved.includes("Gone in five"), false, "the saved store no longer has it either");
  // A disappearing message that only arrives after its timer is not shown at all.
  B.inRange = false;
  await A.channel.send(ab, "Too late", { expireInMs: 60 * 1000 });
  clock.t += 2 * 60 * 1000;
  B.inRange = true;
  await A.channel.flush();
  await settle();
  assert.equal(B.channel.state().contacts[ba].messages.some((m) => m.text === "Too late"), false);
});

test("practice and nearby labels never claim delivery; plugin and native module stay narrow", async () => {
  assert.equal(deliveryState({ status: "practice" }).label, "Practice: stayed on this phone");
  assert.match(deliveryState({ status: "sent", via: "nearby" }).label, /Sent nearby, not yet delivered/);
  const { applyBlePeerManifest } = await import("./plugins/withYehsaBlePeer.js");
  const manifest = applyBlePeerManifest({ manifest: { $: {}, "uses-permission": [{ $: { "android:name": "android.permission.BLUETOOTH_SCAN" } }] } });
  const perms = manifest.manifest["uses-permission"];
  assert.ok(perms.some((p) => p.$["android:name"] === "android.permission.BLUETOOTH_ADVERTISE"));
  assert.equal(perms.find((p) => p.$["android:name"] === "android.permission.BLUETOOTH_SCAN").$["android:usesPermissionFlags"], "neverForLocation");
  const kt = fs.readFileSync("modules/yehsa-ble-peer/android/src/main/java/com/dana6969/axi0net/blepeer/BlePeerModule.kt", "utf8");
  assert.match(kt, /setIncludeDeviceName\(false\)/, "no device name in the advertisement");
  assert.match(kt, /ScanFilter\.Builder\(\)\.setServiceUuid\(ParcelUuid\(SERVICE\)\)/, "scans only for the Yehsa service");
  assert.doesNotMatch(kt, /readCharacteristic|setCharacteristicNotification|createBond|BluetoothSocket/, "no reading, bonding or classic sockets on other devices");
  const people = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.match(people, /Practice contact/);
  assert.match(people, /status: "practice"/);
  assert.doesNotMatch(people, /status: "delivered"/, "practice is never marked delivered");
  const app = JSON.parse(fs.readFileSync("app.json", "utf8"));
  assert.ok(app.expo.plugins.includes("./plugins/withYehsaBlePeer.js"));
});
