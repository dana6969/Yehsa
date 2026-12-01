// Nearby: carries the SAME sealed Online events between Yehsa phones over Bluetooth LE, with no
// relay and no internet. Pure logic; the radio is injected (src/phone/ble_peer.native.js).
//
// An event is already end to end sealed (double ratchet), tagged with a rotating per-pair tag and
// signed by a throwaway key (symbolic/online/nostr.js). Over Bluetooth it is cut into short text
// frames "Y1 <id> <index> <count> <data>" and written to nearby Yehsa phones. A phone that is not
// the recipient cannot open it or even tell who it is for. Nearby carries messages only for
// contacts this phone has verified. "Accepted" over Bluetooth means a nearby Yehsa phone took
// every frame; "Delivered" still needs the recipient's sealed acknowledgement.

import { verifyEvent } from "./nostr.js";

export const FRAME_DATA_CHARS = 170;
export const MAX_FRAMES = 80;
export const REASSEMBLY_MS = 2 * 60 * 1000;
export const MAX_PENDING = 64;
export const SCAN_MS = 6000;

const FRAME_RE = /^Y1 ([0-9a-f]{16}) (\d{1,3}) (\d{1,3}) (.+)$/s;

/** Cuts one sealed event into Bluetooth frames. Throws if it would be too many frames. */
export function framesForEvent(event) {
  const raw = JSON.stringify(event);
  const id = String(event.id || "").slice(0, 16);
  if (!/^[0-9a-f]{16}$/.test(id)) throw new Error("event has no id");
  const count = Math.ceil(raw.length / FRAME_DATA_CHARS);
  if (count < 1 || count > MAX_FRAMES) throw new Error("event too large for Nearby");
  const frames = [];
  for (let i = 0; i < count; i += 1) frames.push(`Y1 ${id} ${i} ${count} ${raw.slice(i * FRAME_DATA_CHARS, (i + 1) * FRAME_DATA_CHARS)}`);
  return frames;
}

/**
 * Puts frames back together. push(peer, text) returns a verified event once every piece is in,
 * otherwise null. Bad frames, oversize counts, mixed counts and stale partials are dropped.
 */
export function createReassembler({ now = () => Date.now(), maxPending = MAX_PENDING, ttlMs = REASSEMBLY_MS } = {}) {
  const pending = new Map();
  function sweep() {
    const t = now();
    for (const [key, entry] of pending) if (t - entry.at > ttlMs) pending.delete(key);
    while (pending.size > maxPending) pending.delete(pending.keys().next().value);
  }
  return {
    push(peer, text) {
      const match = FRAME_RE.exec(String(text || ""));
      if (!match) return null;
      const [, id, indexText, countText, data] = match;
      const index = Number(indexText);
      const count = Number(countText);
      if (count < 1 || count > MAX_FRAMES || index >= count || data.length > FRAME_DATA_CHARS) return null;
      sweep();
      const key = `${peer || "?"}|${id}`;
      let entry = pending.get(key);
      if (!entry || entry.count !== count) {
        entry = { count, parts: new Map(), at: now() };
        pending.set(key, entry);
      }
      entry.parts.set(index, data);
      if (entry.parts.size < count) return null;
      pending.delete(key);
      let raw = "";
      for (let i = 0; i < count; i += 1) {
        if (!entry.parts.has(i)) return null;
        raw += entry.parts.get(i);
      }
      let event = null;
      try {
        event = JSON.parse(raw);
      } catch {
        return null;
      }
      if (!verifyEvent(event) || event.id.slice(0, 16) !== id) return null;
      return event;
    },
    pendingCount() {
      sweep();
      return pending.size;
    }
  };
}

/**
 * One pool for the channel over two carriers: the relay pool (Online) and Nearby (Bluetooth).
 * nearby = { isOn(): boolean, send(frames, scanMs): Promise<{ peers, delivered, reason }> }.
 * publish(event, { verified }) tries Nearby first when it is on and the contact is verified, then
 * the relays when they are connected. accepted counts carriers that took it; via says which.
 */
export function createRoutedPool({ relay, nearby }) {
  let lastNearby = null;
  return {
    get urls() {
      return relay?.urls || [];
    },
    status() {
      const online = relay?.status?.() || { open: 0, total: 0, connected: false };
      const near = nearby?.isOn?.() === true;
      return { ...online, online: online.connected, nearby: near, connected: online.connected || near };
    },
    lastNearby: () => lastNearby,
    async publish(event, meta = {}) {
      let accepted = 0;
      const via = [];
      if (nearby?.isOn?.() === true) {
        if (meta.verified === true) {
          try {
            lastNearby = await nearby.send(framesForEvent(event), SCAN_MS);
          } catch {
            lastNearby = { peers: 0, delivered: 0, reason: "error" };
          }
          if (lastNearby?.delivered > 0) {
            accepted += 1;
            via.push("nearby");
          }
        } else {
          lastNearby = { peers: 0, delivered: 0, reason: "unverified" };
        }
      }
      if (relay?.status?.().connected) {
        const result = await relay.publish(event);
        if (result?.accepted > 0) {
          accepted += result.accepted;
          via.push("online");
        }
      }
      return { accepted, via, nearby: lastNearby };
    },
    subscribe: (...args) => relay?.subscribe?.(...args),
    unsubscribe: (...args) => relay?.unsubscribe?.(...args),
    connect: () => relay?.connect?.(),
    close: () => relay?.close?.()
  };
}

/** Words for the Nearby switch and the last Bluetooth try. Each has a next step. */
export function nearbyState({ supported = true, on = false, running = false, reason = null, last = null } = {}) {
  if (!supported) return { key: "unsupported", label: "Nearby not available", next: "This phone or build has no Bluetooth LE peer support. Use Online instead." };
  if (!on) return { key: "off", label: "Nearby is off", next: "Turn on Nearby on both phones to message without internet. Bluetooth stays off for Yehsa until you do." };
  if (!running) return { key: "problem", label: "Nearby did not start", next: reason || "Turn Bluetooth on and allow Nearby devices for Yehsa, then try again." };
  if (last?.reason === "unverified") return { key: "up", label: "Nearby is on", next: "Nearby only carries messages to contacts you verified. Verify this person, or turn on Online." };
  if (last?.reason === "no-peers") return { key: "up", label: "Nearby is on: no Yehsa phone in range", next: "Messages are held and retried. The other phone needs Nearby on and to be within about 10-30 m." };
  if (last?.reason === "permission") return { key: "problem", label: "Nearby needs permission", next: "Allow Nearby devices for Yehsa in Android Settings, Apps, Yehsa, Permissions." };
  if (last && last.peers > 0 && last.delivered === 0) return { key: "up", label: "Nearby is on: a phone was found but did not take it", next: "Move closer and keep both screens on. It will retry." };
  return { key: "up", label: "Nearby is on", next: "" };
}
