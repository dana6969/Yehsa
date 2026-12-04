// Two phones. These are the paths where a relay accepted a message and the other phone
// still had nothing to read: a sender clock more than 10 minutes ahead, and a message
// that waited longer than the old 36-hour lookup window.
import assert from "node:assert/strict";
import test from "node:test";
import { generateIdentity, publicCard } from "./symbolic/peer_chat.js";
import { createChannel, emptyOnlineState } from "./symbolic/online/channel.js";
import { createRelayPool } from "./symbolic/online/nostr.js";
import { createFakeRelayNetwork, tick } from "./test_support_fake_relay.mjs";
import { diagnosticLeak } from "./symbolic/online/diagnostics.js";
import { deliveryState } from "./symbolic/online/pairing.js";

const RELAYS = ["wss://relay-one.example.org", "wss://relay-two.example.org"];

function phone(net, name, clock, identity = generateIdentity(), initial) {
  const store = { saved: null };
  let channel;
  const pool = createRelayPool({
    relays: RELAYS,
    WebSocketImpl: net.FakeSocket,
    onEvent: (event) => channel.onEvent(event),
    setTimer: (fn) => setTimeout(fn, 1e9).unref(),
    clearTimer: clearTimeout
  });
  channel = createChannel({
    me: identity,
    state: initial || { ...emptyOnlineState(), relays: RELAYS },
    persist: async (state) => { store.saved = JSON.stringify(state); },
    pool,
    now: () => clock.t
  });
  return { name, identity, channel, pool, store, card: publicCard(identity), clock };
}

async function pair(a, b) {
  const one = await a.channel.addContact({ name: b.name, card: b.card });
  const two = await b.channel.addContact({ name: a.name, card: a.card });
  assert.equal(one.ok && two.ok, true);
  return { aId: one.contact.id, bId: two.contact.id };
}

async function connect(p) {
  await p.channel.setEnabled(true);
  p.pool.connect();
  await tick();
  p.channel.refreshSubscriptions();
  await tick();
}

test("a sender clock 15 minutes ahead is still readable, and delivered only after the ack", async () => {
  const net = createFakeRelayNetwork();
  const maine = { t: 1_800_000_000_000 };
  const florida = { t: 1_800_000_000_000 };
  const a = phone(net, "Maine", maine);
  const b = phone(net, "Florida", florida);
  const { aId, bId } = await pair(a, b);
  await connect(a);
  await connect(b);
  maine.t += 15 * 60 * 1000;
  const secret = "north stand secret phrase";
  const sent = await a.channel.send(aId, secret);
  assert.equal(sent.status, "sent");
  assert.notEqual(sent.status, "delivered");
  const outgoing = a.channel.state().contacts[aId].messages[0];
  assert.equal(outgoing.status, "sent");
  await tick();
  const got = b.channel.state().contacts[bId].messages;
  assert.equal(got.length, 1);
  assert.equal(got[0].text, secret);
  assert.equal(got[0].mine, false);
  await tick();
  assert.equal(a.channel.state().contacts[aId].messages[0].status, "delivered");
  const leaked = diagnosticLeak(b.channel.diagnostics(), [secret, a.identity.boxSecret, b.identity.boxSecret, "Maine"]);
  assert.deepEqual(leaked, []);
  const stages = b.channel.diagnostics().map((row) => row.stage);
  for (const stage of ["received", "decrypted", "stored", "conversation", "acked"]) {
    assert.ok(stages.includes(stage), stage);
  }
  assert.ok(b.channel.diagnostics().some((row) => row.outcome === "clock-skew"));
});

test("a message that sat for two days is opened on catch-up instead of being marked seen", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const a = phone(net, "Maine", clock);
  const b = phone(net, "Florida", clock);
  const { aId, bId } = await pair(a, b);
  await connect(a);
  const sent = await a.channel.send(aId, "sent while Florida was off");
  assert.equal(sent.ok, true);
  assert.equal(a.channel.state().contacts[aId].messages[0].status, "sent");
  clock.t += 48 * 3600 * 1000;
  a.channel.refreshSubscriptions();
  await connect(b);
  await tick();
  await tick();
  await tick();
  const got = b.channel.state().contacts[bId].messages;
  assert.equal(got.length, 1);
  assert.equal(got[0].text, "sent while Florida was off");
  assert.equal(a.channel.state().contacts[aId].messages[0].status, "delivered");
});

test("read is a separate receipt and never stands in for delivered", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const a = phone(net, "Maine", clock);
  const b = phone(net, "Florida", clock);
  const { aId, bId } = await pair(a, b);
  await connect(a);
  await connect(b);
  await a.channel.send(aId, "can you see this");
  await tick();
  await tick();
  assert.equal(a.channel.state().contacts[aId].messages[0].status, "delivered");
  assert.notEqual(deliveryState(a.channel.state().contacts[aId].messages[0]).key, "read");
  const id = b.channel.state().contacts[bId].messages[0].id;
  await b.channel.markRead(bId, [id]);
  await tick();
  await tick();
  assert.equal(a.channel.state().contacts[aId].messages[0].status, "read");
  assert.equal(deliveryState({ status: "read" }).key, "read");
  assert.match(deliveryState({ status: "held" }).label, /Queued/);
  assert.match(deliveryState({ status: "held" }).label, /Held/);
});

test("a failed decrypt is recorded and does not mark the message delivered", async () => {
  const net = createFakeRelayNetwork();
  const clock = { t: 1_800_000_000_000 };
  const a = phone(net, "Maine", clock);
  const b = phone(net, "Florida", clock);
  const { aId, bId } = await pair(a, b);
  await connect(a);
  await connect(b);
  await a.channel.send(aId, "first");
  await tick();
  const real = net.relay(RELAYS[0]).events.at(-1);
  const bytes = Uint8Array.from(Buffer.from(real.content, "base64"));
  bytes[bytes.length - 3] ^= 1;
  const { wrapPacket, tagOf } = await import("./symbolic/online/nostr.js");
  const forged = wrapPacket(bytes, tagOf(real), clock.t / 1000);
  const result = await b.channel.onEvent(forged);
  assert.equal(result.ok, false);
  assert.equal(b.channel.state().contacts[bId].messages.length, 1);
  assert.ok(b.channel.diagnostics().some((row) => row.stage === "decrypted" && row.outcome === "refused"));
  assert.equal(a.channel.state().contacts[aId].messages[0].status === "read", false);
});
