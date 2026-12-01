// The online channel on the phone. Its keys are the phone's one identity (src/phone/identity.js,
// the shared key module), the same keys Hunt party and People pairing use. This file never makes
// keys of its own. The safety number (symbolic/online/safety.js, v2) covers both public keys of both
// people, and it is the same number People, Hunt party and Online show for the same pair.
// Channel state (contacts, ratchet sessions, held messages) lives in its own sealed store, separate from the identity and from web notes.

import { useEffect, useState } from "react";
import { createChannel, emptyOnlineState } from "../../symbolic/online/channel.js";
import { createRelayPool } from "../../symbolic/online/nostr.js";
import { explain, getOrCreateIdentity } from "./identity.js";
import { onlineVault } from "./sealed_stores.js";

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
    const pool = createRelayPool({ relays: state.relays, WebSocketImpl, onEvent: (event) => channel?.onEvent(event), onStatus });
    channel = createChannel({ me: got.identity, state, persist: (next) => onlineVault.save(next), pool, callbacks: { onChange } });
    return { ok: true, channel, pool };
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
  started?.then((result) => result.ok && result.pool.close?.());
  started = null;
}

// ---- R15: one shared Online link for People, Hunt party and the party ticker. ----
// Online stays off until the person turns it on (state.enabled, saved in the sealed store). Starting
// the link here only opens the sealed store and the shared key; no socket opens while it is off.


const listeners = new Set();
let snapshot = { ready: false, problem: null, channel: null, state: null, link: { open: 0, total: 0, connected: false }, everConnected: false };
let starting = null;
let heartbeat = null;

function emit(patch) {
  snapshot = { ...snapshot, ...patch };
  for (const fn of listeners) fn(snapshot);
}

export function onlineSnapshot() {
  return snapshot;
}

/** Opens the shared link once. Reconnects and flushes held messages when Online was left on. */
export function ensureOnline() {
  if (snapshot.ready) return Promise.resolve(snapshot);
  if (starting) return starting;
  starting = startOnline({
    onChange: (state) => emit({ state: { ...state } }),
    onStatus: (link) => {
      const wasUp = snapshot.link.connected;
      emit({ link, everConnected: snapshot.everConnected || link.connected });
      if (link.connected && !wasUp && snapshot.channel) {
        snapshot.channel.refreshSubscriptions();
        snapshot.channel.flush().catch(() => {});
      }
    }
  }).then((result) => {
    starting = null;
    if (!result.ok) {
      emit({ ready: false, problem: result.problem });
      return snapshot;
    }
    const { channel, pool } = result;
    emit({ ready: true, problem: null, channel, pool, state: { ...channel.state() }, link: pool.status() });
    if (channel.state().enabled) {
      pool.connect();
      channel.refreshSubscriptions();
    }
    if (!heartbeat) {
      // While connected, remember when we were last listening, so the next start catches up from there.
      heartbeat = setInterval(() => {
        if (snapshot.channel && snapshot.link.connected) snapshot.channel.noteOnline().catch(() => {});
      }, 5 * 60 * 1000);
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
    snap.pool?.connect?.();
    snap.channel.refreshSubscriptions();
  } else {
    emit({ link: { ...snapshot.link, open: 0, connected: false } });
  }
  emit({ state: { ...snap.channel.state() } });
  return { ok: true };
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
  snapshot = { ready: false, problem: null, channel: null, state: null, link: { open: 0, total: 0, connected: false }, everConnected: false };
  starting = null;
  ensureOnline();
}
