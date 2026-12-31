// The online channel on the phone. Its keys are the phone's one identity (src/phone/identity.js,
// the shared key module), the same keys Hunt party and People pairing use. This file never makes
// keys of its own. The safety number (symbolic/online/safety.js, v2) covers both public keys of both
// people, and it is the same number People, Hunt party and Online show for the same pair.
// Channel state (contacts, ratchet sessions, held messages) lives in its own sealed store, separate from the identity and from web notes.
//
// R15: two carriers for the same sealed events. Online (public relays) and Nearby (Bluetooth LE,
// modules/yehsa-ble-peer). Both are off until the person turns them on in People.

import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createChannel, emptyOnlineState } from "../../symbolic/online/channel.js";
import { createRelayPool } from "../../symbolic/online/nostr.js";
import { createReassembler, createRoutedPool } from "../../symbolic/online/nearby.js";
import { explain, getOrCreateIdentity } from "./identity.js";
import { onlineVault } from "./sealed_stores.js";
import { nearbySupported, onNearbyFrame, sendNearbyFrames, startNearbyRadio, stopNearbyRadio } from "./ble_peer";

const NEARBY_KEY = "yehsa.people.nearby.v1";
const nearby = { on: false, running: false, reason: null, last: null };

let started = null;

/**
 * Returns { ok: true, channel, pool } or { ok: false, problem } where problem is the
 * friendly { title, body, canRetry, canReplace } from the key module. A failure is not cached.
 */
export function startOnline({ WebSocketImpl = globalThis.WebSocket, onChange, onStatus } = {}) {
  if (started) return started;
  const attempt = (async () => {
    const got = await getOrCreateIdentity();
    if (got.state !== "ready") return { ok: false, problem: explain(got) };
    const opened = await onlineVault.open();
    if (opened.status === "foreign") {
      return { ok: false, problem: { title: "Online messages from another phone cannot be opened here.", body: "Start fresh to use Online on this phone.", canRetry: false, canReplace: true } };
    }
    const state = opened.status === "ok" ? opened.value : emptyOnlineState();
    let channel;
    const relay = createRelayPool({ relays: state.relays, WebSocketImpl, onEvent: (event) => channel?.onEvent(event), onStatus });
    const pool = createRoutedPool({
      relay,
      nearby: {
        isOn: () => nearby.on && nearby.running,
        send: async (frames, scanMs) => {
          const result = await sendNearbyFrames(frames, scanMs);
          nearby.last = result;
          emit({ nearby: { ...nearby } });
          return result;
        }
      }
    });
    channel = createChannel({ me: got.identity, state, persist: (next) => onlineVault.save(next), pool, callbacks: { onChange } });
    return { ok: true, channel, pool, relay };
  })();
  started = attempt.then((result) => {
    if (!result.ok) started = null;
    return result;
  }, (err) => {
    started = null;
    return { ok: false, problem: { title: "I couldn't start Online.", body: String(err?.message || "").slice(0, 80), canRetry: true, canReplace: false } };
  });
  return started;
}

export function stopOnline() {
  onlineGeneration++;
  starting = null;
  started?.then((result) => result.ok && result.relay.close?.());
  started = null;
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
}

// ---- One shared link for People, Hunt party and the party ticker. ----
// Starting it opens the sealed store and the shared key. No socket and no radio open while
// Online and Nearby are off.

const listeners = new Set();
let snapshot = { ready: false, problem: null, channel: null, state: null, link: { open: 0, total: 0, connected: false }, everConnected: false, nearby: { ...nearby, supported: nearbySupported() } };
let starting = null;
let onlineGeneration = 0;
let heartbeat = null;
let unlistenFrames = null;
const reassembler = createReassembler();

function emit(patch) {
  snapshot = { ...snapshot, ...patch };
  if (patch.nearby) snapshot.nearby = { ...patch.nearby, supported: nearbySupported() };
  for (const fn of listeners) fn(snapshot);
}

export function onlineSnapshot() {
  return snapshot;
}

function listenNearby() {
  if (unlistenFrames) return;
  unlistenFrames = onNearbyFrame((peer, text) => {
    const event = reassembler.push(peer, text);
    if (event && snapshot.channel) snapshot.channel.onEvent(event).catch(() => {});
  });
}

/** Opens the shared link once. Reconnects and flushes held messages when Online or Nearby was left on. */
export function ensureOnline() {
  if (snapshot.ready) return Promise.resolve(snapshot);
  if (starting) return starting;
  const generation = onlineGeneration;
  starting = startOnline({
    onChange: (state) => { if (generation === onlineGeneration) emit({ state: { ...state } }); },
    onStatus: (link) => {
      if (generation !== onlineGeneration) return;
      const wasUp = snapshot.link.connected;
      emit({ link, everConnected: snapshot.everConnected || link.connected });
      if (link.connected && !wasUp && snapshot.channel) {
        snapshot.channel.refreshSubscriptions();
        snapshot.channel.flush().catch(() => {});
      }
    }
  }).then(async (result) => {
    if (generation !== onlineGeneration) return snapshot;
    starting = null;
    if (!result.ok) {
      emit({ ready: false, problem: result.problem });
      return snapshot;
    }
    const { channel, relay, pool } = result;
    emit({ ready: true, problem: null, channel, pool, relay, state: { ...channel.state() }, link: relay.status() });
    if (channel.state().enabled) {
      relay.connect();
      channel.refreshSubscriptions();
    }
    const nearbyWasOn = (await AsyncStorage.getItem(NEARBY_KEY).catch(() => null)) === "1";
    if (generation !== onlineGeneration) return snapshot;
    if (nearbyWasOn) await setNearbyEnabled(true);
    if (generation !== onlineGeneration) return snapshot;
    channel.sweepExpired().catch(() => {});
    if (!heartbeat) {
      heartbeat = setInterval(() => {
        const ch = snapshot.channel;
        if (!ch) return;
        // Disappearing messages are deleted on time even if nothing else happens.
        ch.sweepExpired().catch(() => {});
        // While connected, remember when we were last listening, so the next start catches up from there.
        if (snapshot.link.connected) {
          ch.noteOnline().catch(() => {});
          // Tags rotate every 12 hours. A socket that stays up has to ask for the new ones,
          // or a reply (including the delivery ack) never arrives and the message stays Sent.
          ch.refreshSubscriptions();
        }
        // Nearby has no "connected" signal: retry held messages while it is on.
        if (nearby.on && nearby.running && (ch.state().outbox || []).length) ch.flush().catch(() => {});
      }, 30 * 1000);
    }
    return snapshot;
  });
  return starting;
}

/** Turn Online on or off. Off closes every relay socket at once. */
export async function setOnlineEnabled(on) {
  const snap = await ensureOnline();
  if (!snap.channel) return { ok: false, reason: snap.problem?.title || "Online could not start." };
  await snap.channel.setEnabled(on === true);
  if (on === true) {
    snap.relay?.connect?.();
    snap.channel.refreshSubscriptions();
  } else {
    emit({ link: { ...snapshot.link, open: 0, connected: false } });
  }
  emit({ state: { ...snap.channel.state() } });
  return { ok: true };
}

/** Turn Nearby (Bluetooth phone to phone) on or off. Off stops advertising and closes the service. */
export async function setNearbyEnabled(on) {
  if (on !== true) {
    nearby.on = false;
    nearby.running = false;
    nearby.reason = null;
    await stopNearbyRadio();
    await AsyncStorage.setItem(NEARBY_KEY, "0").catch(() => {});
    emit({ nearby: { ...nearby } });
    return { ok: true };
  }
  listenNearby();
  nearby.on = true;
  const result = await startNearbyRadio();
  nearby.running = result.ok === true;
  nearby.reason = result.ok ? null : result.reason;
  await AsyncStorage.setItem(NEARBY_KEY, "1").catch(() => {});
  emit({ nearby: { ...nearby } });
  if (nearby.running) snapshot.channel?.flush().catch(() => {});
  return { ok: nearby.running, reason: nearby.reason };
}

export function useOnline() {
  const [snap, setSnap] = useState(snapshot);
  useEffect(() => {
    listeners.add(setSnap);
    ensureOnline().then(() => setSnap(snapshot));
    return () => listeners.delete(setSnap);
  }, []);
  return snap;
}

/** After a new identity is approved: drop the link made with the old key and open a fresh one. */
export function restartOnline() {
  stopOnline();
  snapshot = { ...snapshot, ready: false, problem: null, channel: null, state: null, link: { open: 0, total: 0, connected: false }, everConnected: false };
  starting = null;
  return ensureOnline();
}

/** Drop sealed Online state left by a throwaway first-launch identity, then reopen. */
export async function restartOnlineAfterIdentityChange({ clear = true } = {}) {
  if (clear) {
    try { await onlineVault.clear(); } catch { /* already empty */ }
  }
  return restartOnline();
}

/** Stop the in-memory Online transport and reopen it from the sealed store already on disk. */
export function reloadOnlineFromVault() {
  return restartOnlineAfterIdentityChange({ clear: false });
}
