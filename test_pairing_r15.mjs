// R15 pairing: two phones, each with its own identity from the real key vault, paired through the
// real pairing code, safety number, sealed contacts and Online channel (fake relays, no network).
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createIdentityKeys } from "./symbolic/identity_keys.js";
import { createPeerVault, memoryAdapter } from "./symbolic/peer_vault.js";
import { generateIdentity, keyFingerprint, openDirect, publicCard, qrPayload, sealDirect } from "./symbolic/peer_chat.js";
import { safetyNumber } from "./symbolic/online/safety.js";
import { createChannel, emptyOnlineState } from "./symbolic/online/channel.js";
import { createRelayPool } from "./symbolic/online/nostr.js";
import { codeLines, deliveryState, explainMismatch, linkState, pairingCode, parsePairingCode, reachState, trustState, weakBoxKey } from "./symbolic/online/pairing.js";
import { cardFromText } from "./symbolic/hunt/party.js";
import { b64 } from "./symbolic/online/codec.js";
import { createFakeRelayNetwork, tick } from "./test_support_fake_relay.mjs";

const RELAYS = ["wss://relay-one.example.org", "wss://relay-two.example.org"];

async function realIdentity(device) {
  const keys = createIdentityKeys(createPeerVault(memoryAdapter(new Map(), device)));
  const got = await keys.getOrCreateIdentity();
  assert.equal(got.state, "ready");
  return { keys, identity: got.identity };
}

function phone(net, name, clock, identity, saved = null) {
  const store = { saved };
  let channel;
  const pool = createRelayPool({ relays: RELAYS, WebSocketImpl: net.FakeSocket, onEvent: (e) => channel.onEvent(e), setTimer: (fn) => setTimeout(fn, 1e9).unref(), clearTimer: clearTimeout });
  channel = createChannel({ me: identity, state: saved ? JSON.parse(saved) : { ...emptyOnlineState(), relays: RELAYS }, persist: async (s) => { store.saved = JSON.stringify(s); }, pool, now: () => clock.t });
  return { name, identity, channel, pool, store };
}

async function goOnline(...phones) {
  for (const p of phones) {
    await p.channel.setEnabled(true);
    p.pool.connect();
  }
  await tick();
  for (const p of phones) p.channel.refreshSubscriptions();
  await tick();
}

async function settle(n = 6) {
  for (let i = 0; i < n; i += 1) await tick();
}

test("repro (old People screen): the numbers two phones showed could never match, and no key ever moved", async () => {
  const a = await realIdentity("phone-a");
  const b = await realIdentity("phone-b");
  // Old PeerChat: number = sharedSafetyNumber(me, practice), practice = a key made on the SAME phone.
  const practiceA = generateIdentity();
  const practiceB = generateIdentity();
  const shownOnA = safetyNumber(publicCard(a.identity), publicCard(practiceA));
  const shownOnB = safetyNumber(publicCard(b.identity), publicCard(practiceB));
  // Old "Trust this number": typed === own shown number. A types B's number and vice versa.
  assert.notEqual(shownOnB.replace(/\s+/g, ""), shownOnA.replace(/\s+/g, ""), "A never matches B's number");
  // Settings showed a third scheme (box key only).
  assert.notEqual(keyFingerprint(a.identity.boxPublic), shownOnA);
  // Even if "trusted", A only holds its own practice key: a sealed message to B cannot exist.
  const toPractice = sealDirect(a.identity, publicCard(practiceA), "hi");
  assert.equal(openDirect(b.identity, toPractice).ok, false, "B cannot open what A sealed");
  // And a safety number carries no key: it is refused as a pairing code with the reason.
  const asCode = parsePairingCode(shownOnB);
  assert.equal(asCode.ok, false);
  assert.equal(asCode.kind, "safety-number");
  // The People screen no longer builds any safety number from a practice key. (R15b brought the
  // Practice contact back as a local-only thread; it may seal to the practice key but never shows
  // or checks a safety number against it.)
  const screen = fs.readFileSync("src/phone/PeerChat.js", "utf8");
  assert.doesNotMatch(screen, /[sS]afetyNumber\([^)]*practice/);
  const numbers = screen.match(/sharedSafetyNumber\(/g) || [];
  assert.equal(numbers.length, 1, "one use, for a real contact");
  assert.match(screen, /sharedSafetyNumber\(publicCard\(me\), contact\)/);
});

test("pairing code: public keys only, round trip, typo and cut-off caught, weak key refused, old JSON still reads", async () => {
  const { identity } = await realIdentity("phone-a");
  const code = pairingCode(identity);
  assert.match(code, /^YEHSA1-[A-Za-z0-9_-]{86}-[0-9a-f]{6}$/);
  for (const secret of [identity.boxSecret, identity.signSecret]) {
    assert.equal(code.includes(secret.replace(/=+$/, "").slice(0, 16)), false, "no secret in the code");
  }
  const back = parsePairingCode(` ${codeLines(code).join("\n")} `);
  assert.equal(back.ok, true);
  assert.deepEqual(back.card, publicCard(identity));
  const flipped = code.slice(0, 20) + (code[20] === "A" ? "B" : "A") + code.slice(21);
  assert.equal(parsePairingCode(flipped).kind, "typo");
  assert.equal(parsePairingCode(code.slice(0, 60)).kind, "cut-off");
  assert.equal(parsePairingCode("hello").kind, "not-a-code");
  assert.equal(parsePairingCode("").kind, "empty");
  const legacy = parsePairingCode(qrPayload(identity));
  assert.equal(legacy.ok, true);
  assert.equal(legacy.legacy, true);
  const zero = new Uint8Array(32);
  assert.equal(weakBoxKey(zero), true);
  const weak = parsePairingCode(JSON.stringify({ boxPublic: b64(zero), signPublic: identity.signPublic }));
  assert.equal(weak.kind, "weak-key");
  // Hunt party reads the new code too.
  assert.deepEqual(cardFromText(code), publicCard(identity));
});

test("two phones pair (one scans, one pastes and compares the number), then talk both ways over Online", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(net, "Dana", clock, (await realIdentity("phone-a")).identity);
  const B = phone(net, "Sam", clock, (await realIdentity("phone-b")).identity);
  // B scans A's QR in person: verified by scan.
  const onB = await B.channel.addContact({ name: "Dana", card: parsePairingCode(pairingCode(A.identity)).card, scanned: true });
  assert.equal(onB.ok, true);
  assert.equal(onB.contact.verified, true);
  // A pastes B's code: not verified until the numbers are compared.
  const onA = await A.channel.addContact({ name: "Sam", card: parsePairingCode(pairingCode(B.identity)).card });
  assert.equal(onA.contact.verified, false);
  assert.equal(onA.contact.safety, onB.contact.safety, "the same number on both phones");
  const wrong = await A.channel.verify(onA.contact.id, safetyNumber(publicCard(A.identity), publicCard(A.identity)));
  assert.equal(wrong.ok, false);
  assert.match(explainMismatch(safetyNumber(publicCard(A.identity), publicCard(A.identity)), { mine: publicCard(A.identity), theirs: onA.contact, pairNumber: onA.contact.safety }), /your own key fingerprint/);
  assert.match(explainMismatch(keyFingerprint(A.identity.boxPublic), { mine: publicCard(A.identity), theirs: onA.contact, pairNumber: onA.contact.safety }), /your own key fingerprint/);
  assert.equal((await A.channel.verify(onA.contact.id, onB.contact.safety)).ok, true);
  assert.equal(trustState(A.channel.state().contacts[onA.contact.id]).key, "verified");
  // Online is off by default: nothing leaves.
  const off = await A.channel.send(onA.contact.id, "hello");
  assert.equal(off.ok, false);
  assert.equal(net.relay(RELAYS[0]).seenByRelay.length, 0);
  await goOnline(A, B);
  const sent = await A.channel.send(onA.contact.id, "Meet at the north stand at 5:30");
  assert.equal(sent.ok, true);
  await settle();
  const bThread = B.channel.state().contacts[onB.contact.id].messages;
  assert.equal(bThread.at(-1).text, "Meet at the north stand at 5:30");
  assert.equal(A.channel.state().contacts[onA.contact.id].messages.at(-1).status, "delivered");
  assert.equal(deliveryState(A.channel.state().contacts[onA.contact.id].messages.at(-1)).label, "Delivered");
  const reply = await B.channel.send(onB.contact.id, "Copy, on my way");
  assert.equal(reply.ok, true);
  await settle();
  assert.equal(A.channel.state().contacts[onA.contact.id].messages.at(-1).text, "Copy, on my way");
  assert.equal(B.channel.state().contacts[onB.contact.id].messages.at(-1).status, "delivered");
  assert.equal(reachState(A.channel.state().contacts[onA.contact.id]).key, "heard");
  // Link test: answered by the other phone, not stored as a chat message.
  const before = B.channel.state().contacts[onB.contact.id].messages.length;
  const ping = await A.channel.checkLink(onA.contact.id);
  assert.equal(ping.ok, true);
  await settle();
  assert.equal(A.channel.state().contacts[onA.contact.id].lastPing.status, "delivered");
  assert.equal(B.channel.state().contacts[onB.contact.id].messages.length, before);
  // The relays saw no plaintext and no long-term key.
  const seen = JSON.stringify([...net.relays.values()].map((r) => r.seenByRelay));
  for (const secretish of ["north stand", "on my way", A.identity.boxPublic, B.identity.boxPublic, A.identity.signPublic]) assert.equal(seen.includes(secretish), false, secretish);
});

test("a message sent before the other phone added you is still fetched when they do (was lost after ~2 h)", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const A = phone(net, "Dana", clock, (await realIdentity("phone-a")).identity);
  const B = phone(net, "Sam", clock, (await realIdentity("phone-b")).identity);
  const onA = await A.channel.addContact({ name: "Sam", card: publicCard(B.identity) });
  await goOnline(A, B);
  await A.channel.send(onA.contact.id, "Are you there?");
  await settle();
  assert.equal(A.channel.state().contacts[onA.contact.id].messages[0].status, "sent", "a relay took it, B has not opened it");
  clock.t += 3 * 3600 * 1000;
  const onB = await B.channel.addContact({ name: "Dana", card: publicCard(A.identity) });
  await settle();
  assert.equal(B.channel.state().contacts[onB.contact.id].messages[0]?.text, "Are you there?");
  assert.equal(A.channel.state().contacts[onA.contact.id].messages[0].status, "delivered");
});

test("contacts, trust and the ratchet survive a restart of both phones", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const diskA = new Map();
  const diskB = new Map();
  const keysA = createIdentityKeys(createPeerVault(memoryAdapter(diskA, "phone-a")));
  const keysB = createIdentityKeys(createPeerVault(memoryAdapter(diskB, "phone-b")));
  const idA = (await keysA.getOrCreateIdentity()).identity;
  const idB = (await keysB.getOrCreateIdentity()).identity;
  let A = phone(net, "Dana", clock, idA);
  let B = phone(net, "Sam", clock, idB);
  const onA = await A.channel.addContact({ name: "Sam", card: publicCard(idB), scanned: true });
  const onB = await B.channel.addContact({ name: "Dana", card: publicCard(idA), scanned: true });
  await goOnline(A, B);
  await A.channel.send(onA.contact.id, "one");
  await settle();
  A.pool.close();
  B.pool.close();
  // Restart: keys reloaded from the same secure store, channel from the saved sealed state.
  const againA = (await createIdentityKeys(createPeerVault(memoryAdapter(diskA, "phone-a"))).getOrCreateIdentity()).identity;
  const againB = (await createIdentityKeys(createPeerVault(memoryAdapter(diskB, "phone-b"))).getOrCreateIdentity()).identity;
  assert.equal(againA.boxPublic, idA.boxPublic, "same key after restart");
  A = phone(net, "Dana", clock, againA, A.store.saved);
  B = phone(net, "Sam", clock, againB, B.store.saved);
  assert.equal(A.channel.state().contacts[onA.contact.id].verified, true);
  assert.equal(B.channel.state().enabled, true, "Online stays as the person left it");
  await goOnline(A, B);
  await B.channel.send(onB.contact.id, "two");
  await settle();
  assert.equal(A.channel.state().contacts[onA.contact.id].messages.at(-1).text, "two");
});

test("a new key on this phone keeps contacts but makes each one re-verify; nothing is deleted", async () => {
  const clock = { t: 1_800_000_000_000 };
  const net = createFakeRelayNetwork();
  const first = generateIdentity();
  const them = generateIdentity();
  const A = phone(net, "Dana", clock, first);
  const added = await A.channel.addContact({ name: "Sam", card: publicCard(them), scanned: true });
  const second = generateIdentity();
  const after = phone(net, "Dana", clock, second, A.store.saved);
  const contact = after.channel.state().contacts[added.contact.id];
  assert.ok(contact, "contact kept");
  assert.equal(contact.verified, false);
  assert.equal(contact.safety, safetyNumber(publicCard(second), publicCard(them)));
  assert.deepEqual(contact.sessions, []);
});

test("states shown in People have words and a next step", () => {
  assert.equal(linkState({ enabled: false }).key, "off");
  assert.match(linkState({ enabled: true, connected: false, total: 3 }).next, /internet/);
  assert.match(linkState({ enabled: true, connected: true, open: 2, total: 3 }).label, /2 of 3/);
  assert.match(deliveryState({ status: "sent" }).next, /Online on/);
  assert.match(deliveryState({ status: "held" }).label, /Held/);
  assert.match(trustState({ keyChanged: true }).next, /Compare/);
  assert.match(reachState({}).next, /added you too/);
});
