// The online channel: Yehsa to Yehsa over public relays, end to end. Pure logic with injected
// storage, relay pool and clock, so it runs the same in tests as on the phone.
//
// What it does: pairing keys, safety numbers, sealed messages with a double ratchet, a held outbox
// while there is no connection, replay refusal, signed key rotation and revoke.
// What it never does: send in the clear, invent an account, or report "sent" for a message that no
// relay accepted.

import nacl from "tweetnacl";
import { sha256 } from "@noble/hashes/sha2";
import { b64, fromUtf8, hex, unb64, utf8 } from "./codec.js";
import { DEFAULT_RELAYS, KIND, packetOf, tagOf, validateRelayUrl, wrapPacket, MAX_RELAYS } from "./nostr.js";
import { canSend, decrypt, encrypt, initiate, parsePacket, respond, MAX_BODY_BYTES } from "./ratchet.js";
import { safetyNumber, sameNumber } from "./safety.js";
import { conversationKey, epochOf, tagFor, tagsToWatch, MAX_CATCH_UP_DAYS } from "./tags.js";
import { createTrace } from "./diagnostics.js";

export const HELD_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const LOCATION_MAX_AGE_MS = 5 * 60 * 1000;
export const MESSAGE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 3;
export const MAX_SEEN = 1000;
export const MAX_MESSAGES = 200;
export const MAX_TEXT = 3000;
// A contact's clock can be ahead of this phone. An authenticated message is still shown
// inside this window. Beyond it, the text is not stored (the id is remembered so it is
// not retried forever). 10 minutes was too tight: a Maine phone and a Florida phone
// whose clocks differed by more than that decrypted the message and then threw the
// plaintext away, so the sender showed Sent and the recipient had nothing to read.
export const FUTURE_SKEW_MS = 48 * 60 * 60 * 1000;
export const CLOCK_NOTE_MS = 10 * 60 * 1000;
// Disappearing messages: the sender sets the timer inside the sealed message. Both phones delete
// their copy when it runs out. A modified app on the other phone could ignore it; this is not DRM.
export const DISAPPEAR_OPTIONS_MS = [5 * 60 * 1000, 60 * 60 * 1000, 24 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000];
export const MAX_DISAPPEAR_MS = 7 * 24 * 60 * 60 * 1000;

export const TEXT = {
  notice: "Messages in an Online thread leave this phone through a connection you already have. Mesh stays on the radios between you. Yehsa does not create an account for you.",
  waiting: "Waiting for a connection. Messages are held on this phone until you are back online.",
  keyChanged: "Safety number changed. Re-verify this person before you trust the new key.",
  revoked: "This person retired their key. Pair again before you send anything.",
  blocked: "Re-verify this person before you send. Nothing was sent.",
  noTransport: "Online and Nearby are both off. Turn one on in People. Nothing was sent.",
  disappearing: "Disappearing messages are deleted on both phones when the timer runs out. A changed or copied app on the other phone could keep them; Yehsa cannot force that."
};

export function emptyOnlineState() {
  return { v: 1, enabled: false, noticeSeen: false, relays: [...DEFAULT_RELAYS], contacts: {}, outbox: [], seen: [], since: 0 };
}

export function cleanCard(card) {
  try {
    if (unb64(card?.boxPublic).length !== 32 || unb64(card?.signPublic).length !== 32) return null;
    return { boxPublic: card.boxPublic, signPublic: card.signPublic };
  } catch {
    return null;
  }
}

export function contactIdFor(boxPublic) {
  return `c-${hex(sha256(unb64(boxPublic))).slice(0, 12)}`;
}

function rotationText(old, next, ts) {
  return utf8(`yehsa-rot-v1|${old.boxPublic}|${old.signPublic}|${next.boxPublic}|${next.signPublic}|${ts}`);
}

function revokeText(card, ts) {
  return utf8(`yehsa-rev-v1|${card.boxPublic}|${card.signPublic}|${ts}`);
}

export function signRotation(me, next, ts) {
  const sig = nacl.sign.detached(rotationText(me, next, ts), unb64(me.signSecret));
  return { t: "rot", oldBox: me.boxPublic, oldSign: me.signPublic, newBox: next.boxPublic, newSign: next.signPublic, ts, sig: b64(sig) };
}

export function signRevoke(me, ts) {
  const sig = nacl.sign.detached(revokeText(me, ts), unb64(me.signSecret));
  return { t: "rev", box: me.boxPublic, sign: me.signPublic, ts, sig: b64(sig) };
}

function idOf() {
  return hex(nacl.randomBytes(9));
}

export function createChannel({ me: initialMe, state: initialState, persist = async () => {}, pool, now = () => Date.now(), callbacks = {} }) {
  let me = initialMe;
  let state = { ...emptyOnlineState(), ...(initialState || {}) };
  // R15: the store remembers whose key it was made with. After a reset or a backup import the
  // phone has a new key: contacts are kept (nothing deleted), but their number is recomputed,
  // old sessions and held packets are dropped, and each contact must be checked again.
  if (me?.boxPublic) {
    if (state.owner && state.owner !== me.boxPublic) {
      for (const contact of Object.values(state.contacts || {})) {
        contact.sessions = [];
        contact.safety = safetyNumber(me, contact);
        contact.verified = false;
        contact.verifiedBy = null;
        contact.location = null;
        contact.lastPing = null;
      }
      state.outbox = [];
      state.ownerChanged = true;
    }
    state.owner = me.boxPublic;
  }
  let chain = Promise.resolve();
  const keyCache = new Map();
  const trace = createTrace();

  function diag(stage, outcome, messageId, at = now()) {
    trace.add({ stage, outcome, messageId, at });
  }

  function locked(task) {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  }

  async function save() {
    await persist(state);
    callbacks.onChange?.(state);
  }

  function nowSeconds() {
    return Math.floor(now() / 1000);
  }

  function keyFor(contact) {
    const cacheKey = `${me.boxPublic}|${contact.boxPublic}`;
    if (!keyCache.has(cacheKey)) keyCache.set(cacheKey, conversationKey(me, contact.boxPublic));
    return keyCache.get(cacheKey);
  }

  function contactList() {
    return Object.values(state.contacts);
  }

  function addMessage(contact, record) {
    contact.messages = [...(contact.messages || []), record].slice(-MAX_MESSAGES);
  }

  function setStatus(contactId, messageId, status, via = null) {
    const contact = state.contacts[contactId];
    const found = contact?.messages?.find((m) => m.id === messageId);
    if (!found || found.status === "read") return;
    // Delivered only moves forward to read. A later "sent" must not wipe an ack.
    if (found.status === "delivered" && status !== "read") return;
    found.status = status;
    if (via) found.via = via;
  }

  // Either carrier counts: Online (relays) when the person turned it on, or Nearby (Bluetooth).
  function transportOn() {
    return state.enabled === true || pool?.status?.().nearby === true;
  }

  // Disappearing: drop expired messages and held items whose timer already ran out.
  function sweepInner() {
    const t = now();
    let changed = false;
    for (const contact of contactList()) {
      if (contact.location?.exp <= t) {
        contact.location = null;
        changed = true;
      }
      const before = contact.messages?.length || 0;
      if (before) contact.messages = contact.messages.filter((m) => !m.expireAt || m.expireAt > t);
      if ((contact.messages?.length || 0) !== before) changed = true;
    }
    const held = state.outbox.length;
    state.outbox = state.outbox.filter((item) => !(item.body?.exp && item.body.exp <= t));
    return changed || held !== state.outbox.length;
  }

  function usable(contact) {
    if (!contact) return { ok: false, reason: "That person is not in your contacts." };
    if (contact.revoked) return { ok: false, reason: TEXT.revoked };
    if (contact.keyChanged) return { ok: false, reason: TEXT.blocked };
    return { ok: true };
  }

  function sealFor(contact, body) {
    const text = JSON.stringify(body);
    if (utf8(text).length > MAX_BODY_BYTES) throw new Error("message too long");
    let session = contact.sessions?.[0];
    if (!session || !canSend(session)) {
      session = initiate(me, contact);
      contact.sessions = [session, ...(contact.sessions || [])].slice(0, MAX_SESSIONS);
    }
    const sealed = encrypt(session, text);
    contact.sessions[0] = sealed.state;
    return b64(sealed.packet);
  }

  async function publishPacket(contact, packetB64) {
    const tag = tagFor(keyFor(contact), contact.boxPublic, epochOf(nowSeconds()));
    const event = wrapPacket(unb64(packetB64), tag, nowSeconds());
    // Nearby carries only for verified contacts; the routed pool reads this.
    return pool.publish(event, { verified: contact.verified === true && !contact.keyChanged && !contact.revoked });
  }

  function trimOutbox() {
    const t = now();
    state.outbox = state.outbox.filter((item) => t - item.queuedAt <= item.maxAge);
  }

  async function flushInner() {
    trimOutbox();
    sweepInner();
    const connected = pool?.status().connected === true;
    let sent = 0;
    if (connected) {
      for (const item of [...state.outbox]) {
        const contact = state.contacts[item.contactId];
        if (!usable(contact).ok || (item.body?.t === "loc" && !contact.verified)) {
          state.outbox = state.outbox.filter((x) => x !== item);
          setStatus(item.contactId, item.messageId, "failed");
          continue;
        }
        if (!item.packet) {
          try {
            item.packet = sealFor(contact, item.body);
            if (item.messageId) diag("encrypted", "ok", item.messageId);
          } catch {
            state.outbox = state.outbox.filter((x) => x !== item);
            setStatus(item.contactId, item.messageId, "failed");
            if (item.messageId) diag("encrypted", "failed", item.messageId);
            continue;
          }
          await save();
        }
        const result = await publishPacket(contact, item.packet);
        const via = Array.isArray(result.via) ? result.via.join("+") : "online";
        if (result.accepted > 0) {
          state.outbox = state.outbox.filter((x) => x !== item);
          setStatus(item.contactId, item.messageId, "sent", via);
          if (item.body?.t === "ping" && contact.lastPing?.id === item.body.id && contact.lastPing.status === "held") contact.lastPing.status = "sent";
          if (item.messageId) {
            diag("transmitted", "ok", item.messageId);
            diag("relayed", via.includes("nearby") && !via.includes("online") ? "nearby" : "accepted", item.messageId);
          }
          sent += 1;
        } else {
          if (item.messageId) diag("relayed", "rejected", item.messageId);
          break;
        }
      }
    }
    await save();
    return { sent, held: state.outbox.length, connected };
  }

  // The same window the relay subscription uses. A shorter map (the old 36 hours) dropped
  // events the relay still delivered, marked them seen, and the text was never decrypted.
  function listenSince(contact, t) {
    const floor = t - MAX_CATCH_UP_DAYS * 86400;
    const heard = contact.lastHeard ? Math.floor(contact.lastHeard / 1000) : floor;
    return Math.max(floor, Math.min(state.since || t, heard) - 3600);
  }

  function watchMap() {
    const map = new Map();
    const t = nowSeconds();
    for (const contact of contactList()) {
      if (contact.revoked) continue;
      for (const tag of tagsToWatch(keyFor(contact), me.boxPublic, t, listenSince(contact, t))) map.set(tag, contact.id);
    }
    return map;
  }

  function openPacket(contact, packet, parsed) {
    let opened = null;
    let which = -1;
    for (let i = 0; i < (contact.sessions || []).length && !opened; i += 1) {
      const result = decrypt(contact.sessions[i], packet);
      if (result.ok) {
        opened = result;
        which = i;
      }
    }
    if (!opened && parsed.init) {
      const result = decrypt(respond(me, contact), packet);
      if (result.ok) {
        opened = result;
        which = -1;
      }
    }
    return { opened, which };
  }

  function handleBody(contact, body) {
    const t = now();
    if (body.t === "msg") {
      if (typeof body.text !== "string" || body.text.length > MAX_TEXT || typeof body.id !== "string") return "bad";
      if (!Number.isFinite(body.ts) || t - body.ts > MESSAGE_MAX_AGE_MS || body.ts - t > FUTURE_SKEW_MS) return "stale";
      if (contact.messages?.some((m) => m.id === body.id)) return "dup";
      let expireAt = null;
      if (body.exp !== undefined && body.exp !== null) {
        const exp = Number(body.exp);
        if (!Number.isFinite(exp)) return "bad";
        if (exp <= t) return "expired";
        expireAt = Math.min(exp, t + MAX_DISAPPEAR_MS);
      }
      addMessage(contact, { id: body.id, mine: false, text: body.text, ts: body.ts, status: "received", transport: "online", expireAt });
      contact.lastSeen = t;
      callbacks.onMessage?.(contact, body);
      return "ok";
    }
    if (body.t === "ping") {
      // A link test from them. Not a chat message: it is answered with an ack and not stored.
      if (typeof body.id !== "string" || body.id.length > 40) return "bad";
      if (!Number.isFinite(body.ts) || t - body.ts > MESSAGE_MAX_AGE_MS || body.ts - t > 10 * 60 * 1000) return "stale";
      return "ok";
    }
    if (body.t === "ack") {
      if (contact.lastPing && contact.lastPing.id === String(body.id)) {
        contact.lastPing = { ...contact.lastPing, status: "delivered", answeredAt: t };
      }
      const found = contact.messages?.find((m) => m.id === body.id && m.mine);
      // A read receipt already proved they opened it. Do not walk that back to delivered.
      if (found && found.status !== "read") {
        found.status = "delivered";
        found.ackedAt = t;
      }
      return "ok";
    }
    if (body.t === "read") {
      // Optional. Only a decrypted read receipt from this contact moves a message to read.
      if (typeof body.id !== "string" || body.id.length > 40) return "bad";
      const found = contact.messages?.find((m) => m.id === body.id && m.mine);
      if (found && (found.status === "sent" || found.status === "delivered")) found.status = "read";
      return "ok";
    }
    if (body.t === "loc" || body.t === "loc-stop") {
      if (!contact.verified || contact.keyChanged || contact.revoked) return "unverified";
      // Allow a minute of clock skew so a mixed R19.3/R19.4 pair can still share a fix.
      if (!Number.isFinite(body.ts) || body.ts > t + 60000 || t - body.ts > LOCATION_MAX_AGE_MS ||
          body.ts <= (contact.locationStoppedAt || 0) || body.ts < (contact.location?.at || 0)) return "stale";
      if (body.t === "loc-stop") {
        contact.locationStoppedAt = body.ts;
        contact.location = null;
        return "ok";
      }
      const lat = body.lat;
      const lon = body.lon;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "bad";
      const exp = Number(body.exp);
      if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return "bad";
      if (!Number.isFinite(exp) || exp <= t || exp - t > 12 * 3600 * 1000) return "expired";
      contact.location = { latitude: lat, longitude: lon, at: body.ts, exp };
      callbacks.onLocation?.(contact, contact.location);
      return "ok";
    }
    if (body.t === "rot") {
      if (body.oldBox !== contact.boxPublic || body.oldSign !== contact.signPublic) return "bad";
      const next = cleanCard({ boxPublic: body.newBox, signPublic: body.newSign });
      if (!next) return "bad";
      let valid = false;
      try {
        valid = nacl.sign.detached.verify(rotationText(contact, next, body.ts), unb64(body.sig), unb64(contact.signPublic));
      } catch {
        valid = false;
      }
      if (!valid) return "bad";
      applyNewKeys(contact, next);
      return "rotated";
    }
    if (body.t === "rev") {
      if (body.box !== contact.boxPublic || body.sign !== contact.signPublic) return "bad";
      let valid = false;
      try {
        valid = nacl.sign.detached.verify(revokeText(contact, body.ts), unb64(body.sig), unb64(contact.signPublic));
      } catch {
        valid = false;
      }
      if (!valid) return "bad";
      contact.revoked = true;
      contact.verified = false;
      contact.sessions = [];
      return "revoked";
    }
    return "bad";
  }

  function applyNewKeys(contact, card) {
    keyCache.clear();
    contact.boxPublic = card.boxPublic;
    contact.signPublic = card.signPublic;
    contact.safety = safetyNumber(me, card);
    contact.verified = false;
    contact.keyChanged = true;
    contact.revoked = false;
    contact.sessions = [];
    contact.location = null;
  }

  function remember(eventId) {
    if (!eventId || state.seen.includes(eventId)) return;
    state.seen = [...state.seen, eventId].slice(-MAX_SEEN);
  }

  async function receiveInner(event) {
    if (!event || state.seen.includes(event.id)) return { ok: false, reason: "seen" };
    const at = now();
    diag("received", "event", null, at);
    const packet = packetOf(event);
    const parsed = packet ? parsePacket(packet) : null;
    if (!parsed) {
      remember(event.id);
      diag("decrypted", "malformed", null, at);
      await save();
      return { ok: false, reason: "malformed" };
    }
    let contact = state.contacts[watchMap().get(tagOf(event))] || null;
    let lookup = contact ? "tag" : "miss";
    let opened = null;
    let which = -1;
    if (contact) {
      const got = openPacket(contact, packet, parsed);
      opened = got.opened;
      which = got.which;
    }
    // The tag is a rotating label, not a sender id. If it misses (clocks in different
    // epochs, or a window that had not caught up), try each contact's keys. A packet
    // opens for only the person who sealed it.
    if (!opened) {
      for (const candidate of contactList()) {
        if (candidate.revoked || candidate === contact) continue;
        const got = openPacket(candidate, packet, parsed);
        if (got.opened) {
          contact = candidate;
          opened = got.opened;
          which = got.which;
          lookup = "sender-session";
          break;
        }
      }
    }
    if (!contact || !opened) {
      const haveContacts = contactList().some((item) => !item.revoked);
      if (haveContacts) {
        remember(event.id);
        await save();
      }
      diag("conversation", contact ? "refused" : "not-for-us", null, at);
      diag("decrypted", "refused", null, at);
      return { ok: false, reason: contact ? "refused" : "not-for-us" };
    }
    remember(event.id);
    diag("conversation", lookup, null, at);
    diag("decrypted", "ok", null, at);
    if (which === -1) contact.sessions = [opened.state, ...(contact.sessions || [])].slice(0, MAX_SESSIONS);
    else {
      const rest = contact.sessions.filter((_, i) => i !== which);
      contact.sessions = [opened.state, ...rest];
    }
    let body;
    try {
      body = JSON.parse(fromUtf8(opened.body));
    } catch {
      diag("stored", "malformed", null, at);
      await save();
      return { ok: false, reason: "malformed" };
    }
    const outcome = handleBody(contact, body);
    const messageId = typeof body.id === "string" ? body.id : null;
    if (outcome === "ok" || outcome === "rotated" || outcome === "revoked" || outcome === "dup") contact.lastHeard = at;
    if (outcome === "stale" || outcome === "bad" || outcome === "expired") {
      diag("stored", outcome, messageId, at);
    } else if (body.t === "msg" && outcome === "ok") {
      const skew = Math.abs(at - Number(body.ts)) > CLOCK_NOTE_MS;
      diag("stored", skew ? "clock-skew" : "ok", messageId, at);
      diag("conversation", "updated", messageId, at);
    }
    const answer = outcome === "ok" && (body.t === "msg" || body.t === "ping");
    if (answer) {
      queueBody(contact, { t: "ack", id: body.id, ts: at }, { maxAge: HELD_MAX_AGE_MS, messageId: null });
      diag("acked", "ack-queued", messageId, at);
    }
    if (body.t === "ack" && outcome === "ok") diag("acked", "delivered", messageId, at);
    if (body.t === "read" && outcome === "ok") diag("acked", "read", messageId, at);
    await save();
    if (answer) await flushInner();
    return { ok: outcome === "ok" || outcome === "rotated" || outcome === "revoked", reason: outcome, type: body.t };
  }

  function queueBody(contact, body, { maxAge, messageId }) {
    if (body.t === "loc") state.outbox = state.outbox.filter((x) => !(x.contactId === contact.id && x.body.t === "loc"));
    state.outbox.push({ id: idOf(), contactId: contact.id, body, messageId, queuedAt: now(), maxAge, packet: null });
  }

  let activeSubs = new Set();

  function refreshSubs() {
    if (!pool) return;
    const t = nowSeconds();
    const wanted = new Set();
    for (const contact of contactList()) {
      if (contact.revoked) continue;
      const id = `y-${contact.id}`;
      wanted.add(id);
      // R15: a contact we have never heard from gets the full catch-up window. Before, a new
      // contact only looked back about two hours, so a message they sent before we added them
      // (or while this phone was off) was never fetched and stayed "sent" on their side forever.
      const since = listenSince(contact, t);
      pool.subscribe(id, [{ kinds: [KIND], "#p": tagsToWatch(keyFor(contact), me.boxPublic, t, since), since: Math.max(0, since - 3600) }]);
    }
    for (const id of activeSubs) if (!wanted.has(id)) pool.unsubscribe(id);
    activeSubs = wanted;
  }

  return {
    me: () => me,
    state: () => state,
    text: TEXT,
    status() {
      const connected = pool?.status().connected === true;
      return { enabled: state.enabled, connected, held: state.outbox.length, text: state.enabled && !connected ? TEXT.waiting : "" };
    },
    contacts: contactList,
    setEnabled(on) {
      return locked(async () => {
        state.enabled = on === true;
        if (!state.enabled) pool?.close();
        else {
          pool?.connect();
          refreshSubs();
        }
        await save();
        return state.enabled;
      });
    },
    markNoticeSeen() {
      return locked(async () => {
        state.noticeSeen = true;
        await save();
      });
    },
    setRelays(list) {
      return locked(async () => {
        const checked = (list || []).map(validateRelayUrl);
        const bad = checked.find((r) => !r.ok);
        if (bad) return { ok: false, reason: bad.reason };
        const urls = [...new Set(checked.map((r) => r.url))].slice(0, MAX_RELAYS);
        if (urls.length === 0) return { ok: false, reason: "Keep at least one relay." };
        state.relays = urls;
        await save();
        return { ok: true, relays: urls };
      });
    },
    /** scanned: true only when the card came from scanning their screen in person (that is the check). */
    addContact({ name, card, scanned = false }) {
      return locked(async () => {
        const clean = cleanCard(card);
        const label = String(name || "").trim().slice(0, 40);
        if (!label) return { ok: false, reason: "Add a name so you know who this is." };
        if (!clean) return { ok: false, reason: "That did not look like a pairing code." };
        if (clean.boxPublic === me.boxPublic) return { ok: false, reason: "That is your own code." };
        const id = contactIdFor(clean.boxPublic);
        if (state.contacts[id]) return { ok: false, reason: "That person is already here.", contact: state.contacts[id] };
        const contact = { id, name: label, ...clean, safety: safetyNumber(me, clean), verified: scanned === true, verifiedBy: scanned === true ? "scan" : null, keyChanged: false, revoked: false, sessions: [], messages: [], createdAt: now() };
        state.contacts[id] = contact;
        await save();
        refreshSubs();
        return { ok: true, contact };
      });
    },
    verify(id, typed) {
      return locked(async () => {
        const contact = state.contacts[id];
        if (!contact) return { ok: false, reason: "That person is not in your contacts." };
        if (!sameNumber(typed, contact.safety)) return { ok: false, reason: "Those numbers did not match. Read them out loud again, or scan the code on their phone." };
        contact.verified = true;
        contact.keyChanged = false;
        await save();
        return { ok: true };
      });
    },
    verifyByCode(id, cardText) {
      return locked(async () => {
        const contact = state.contacts[id];
        let card = null;
        try {
          card = cleanCard(JSON.parse(String(cardText || "")));
        } catch {
          card = null;
        }
        if (!contact || !card || card.boxPublic !== contact.boxPublic || card.signPublic !== contact.signPublic) {
          return { ok: false, reason: "That code does not match this person. Do not trust it." };
        }
        contact.verified = true;
        contact.keyChanged = false;
        await save();
        return { ok: true };
      });
    },
    removeContact(id) {
      return locked(async () => {
        delete state.contacts[id];
        state.outbox = state.outbox.filter((x) => x.contactId !== id);
        await save();
        refreshSubs();
      });
    },
    deleteThread(id) {
      return locked(async () => {
        if (state.contacts[id]) state.contacts[id].messages = [];
        state.outbox = state.outbox.filter((x) => x.contactId !== id || x.body.t !== "msg");
        await save();
      });
    },
    /** Queues the message. It is only "sent" after a relay accepted it. */
    send(id, text, { expireInMs = null } = {}) {
      return locked(async () => {
        const contact = state.contacts[id];
        const gate = usable(contact);
        if (!gate.ok) return { ok: false, reason: gate.reason };
        if (!transportOn()) return { ok: false, reason: TEXT.noTransport };
        const clean = String(text || "").trim();
        if (!clean) return { ok: false, reason: "There is nothing to send." };
        if (clean.length > MAX_TEXT) return { ok: false, reason: "That message is too long." };
        const messageId = idOf();
        const body = { t: "msg", id: messageId, ts: now(), text: clean };
        let expireAt = null;
        if (expireInMs !== null && expireInMs !== undefined) {
          const ms = Number(expireInMs);
          if (!Number.isFinite(ms) || ms < 60 * 1000 || ms > MAX_DISAPPEAR_MS) return { ok: false, reason: "Pick a disappearing time between 1 minute and 7 days." };
          expireAt = body.ts + ms;
          body.exp = expireAt;
        }
        addMessage(contact, { id: messageId, mine: true, text: clean, ts: body.ts, status: "held", transport: "online", expireAt });
        diag("created", "ok", messageId, body.ts);
        queueBody(contact, body, { maxAge: HELD_MAX_AGE_MS, messageId });
        await save();
        diag("persisted", "ok", messageId, body.ts);
        const result = await flushInner();
        const status = contact.messages.find((m) => m.id === messageId)?.status || "held";
        return { ok: true, status, held: result.held, message: status === "held" ? TEXT.waiting : "" };
      });
    },
    /** Sends a link test. It shows "delivered" only when their phone opened it and answered. */
    checkLink(id) {
      return locked(async () => {
        const contact = state.contacts[id];
        const gate = usable(contact);
        if (!gate.ok) return { ok: false, reason: gate.reason };
        if (!transportOn()) return { ok: false, reason: TEXT.noTransport };
        const pingId = idOf();
        contact.lastPing = { id: pingId, at: now(), status: "held" };
        state.outbox = state.outbox.filter((x) => !(x.contactId === id && x.body.t === "ping"));
        queueBody(contact, { t: "ping", id: pingId, ts: now() }, { maxAge: HELD_MAX_AGE_MS, messageId: null });
        await save();
        const result = await flushInner();
        if (!state.outbox.some((x) => x.body.t === "ping" && x.body.id === pingId) && contact.lastPing?.status === "held") contact.lastPing.status = "sent";
        await save();
        return { ok: true, status: contact.lastPing.status, connected: result.connected };
      });
    },
    // Cancel unsent fixes even with no carrier. When possible, clear the peer's pin immediately.
    stopLocations(ids = null) {
      return locked(async () => {
        const targets = new Set(ids || state.outbox.filter(x => x.body?.t === "loc").map(x => x.contactId));
        state.outbox = state.outbox.filter(x => !(targets.has(x.contactId) && x.body?.t === "loc"));
        for (const id of targets) {
          const contact = state.contacts[id];
          if (transportOn() && usable(contact).ok && contact.verified)
            queueBody(contact, { t: "loc-stop", ts: now() }, { maxAge: LOCATION_MAX_AGE_MS, messageId: null });
        }
        await save();
        if (targets.size && transportOn()) await flushInner();
      });
    },
    /** Location for a hunt party. Only to verified people. Held updates older than five minutes are dropped. */
    shareLocation(ids, fix, exp) {
      return locked(async () => {
        if (!transportOn()) return { ok: false, queued: 0 };
        let queued = 0;
        for (const id of ids) {
          const contact = state.contacts[id];
          if (!usable(contact).ok || !contact.verified) continue;
          if (!Number.isFinite(fix?.latitude) || !Number.isFinite(fix.longitude) ||
              Math.abs(fix.latitude) > 90 || Math.abs(fix.longitude) > 180 || !Number.isFinite(exp) || exp <= now()) continue;
          queueBody(contact, { t: "loc", ts: fix.at ?? now(), lat: fix.latitude, lon: fix.longitude, exp }, { maxAge: LOCATION_MAX_AGE_MS, messageId: null });
          queued += 1;
        }
        await save();
        const result = await flushInner();
        return { ok: true, queued, connected: result.connected, held: result.held };
      });
    },
    flush() {
      return locked(flushInner);
    },
    /** Deletes expired disappearing messages on this phone. Call on a timer and when a screen opens. */
    sweepExpired() {
      return locked(async () => {
        if (sweepInner()) await save();
      });
    },
    onEvent(event) {
      return locked(() => receiveInner(event));
    },
    /** Read receipts for messages this phone is showing. Delivered stays the decrypt ack. */
    markRead(id, messageIds) {
      return locked(async () => {
        const contact = state.contacts[id];
        const gate = usable(contact);
        if (!gate.ok) return { ok: false, reason: gate.reason };
        const want = new Set((messageIds || []).map(String));
        const pending = (contact.messages || []).filter((m) => !m.mine && want.has(m.id) && !m.readSent).slice(-20);
        if (!pending.length) {
          diag("rendered", "shown", messageIds?.[0]);
          return { ok: true, sent: 0 };
        }
        const at = now();
        for (const message of pending) {
          message.readSent = true;
          queueBody(contact, { t: "read", id: message.id, ts: at }, { maxAge: HELD_MAX_AGE_MS, messageId: null });
          diag("rendered", "shown", message.id, at);
        }
        await save();
        await flushInner();
        return { ok: true, sent: pending.length };
      });
    },
    diagnostics() {
      return trace.list();
    },
    refreshSubscriptions() {
      refreshSubs();
    },
    noteOnline() {
      return locked(async () => {
        state.since = nowSeconds();
        await save();
      });
    },
    /** Tell contacts about a new key, signed by the old one, then switch. newMe must already exist. */
    rotate(newMe, saveIdentity) {
      return locked(async () => {
        if (pool?.status().connected !== true) return { ok: false, reason: "Connect first so your contacts can be told. Nothing changed." };
        const ts = now();
        const cert = signRotation(me, newMe, ts);
        let notified = 0;
        const unreachable = [];
        for (const contact of contactList()) {
          if (contact.revoked) continue;
          try {
            const packet = sealFor(contact, cert);
            const result = await publishPacket(contact, packet);
            if (result.accepted > 0) notified += 1;
            else unreachable.push(contact.name);
          } catch {
            unreachable.push(contact.name);
          }
        }
        await saveIdentity(newMe);
        keyCache.clear();
        me = newMe;
        for (const contact of contactList()) {
          contact.sessions = [];
          contact.safety = safetyNumber(me, contact);
          contact.verified = false;
          contact.location = null;
        }
        state.outbox = [];
        await save();
        refreshSubs();
        return { ok: true, notified, unreachable };
      });
    },
    /** Retire the key. Contacts are told if there is a connection; the caller then deletes the identity. */
    revoke(deleteIdentity) {
      return locked(async () => {
        const ts = now();
        const cert = signRevoke(me, ts);
        let notified = 0;
        if (pool?.status().connected === true) {
          for (const contact of contactList()) {
            if (contact.revoked) continue;
            try {
              const result = await publishPacket(contact, sealFor(contact, cert));
              if (result.accepted > 0) notified += 1;
            } catch {
              // Best effort.
            }
          }
        }
        await deleteIdentity();
        state = { ...emptyOnlineState(), relays: state.relays, noticeSeen: state.noticeSeen };
        keyCache.clear();
        await save();
        return { ok: true, notified };
      });
    }
  };
}

export function routeFor({ meshNearby = false, onlineOn = false, onlineConnected = false, preferred = null }) {
  if (preferred === "mesh") return meshNearby ? { route: "mesh", why: "nearby" } : { route: "held", why: "No peers nearby. Messages are held on this phone." };
  if (preferred === "online") {
    if (!onlineOn) return { route: "held", why: "Online is off." };
    return onlineConnected ? { route: "online", why: "connected" } : { route: "held", why: TEXT.waiting };
  }
  if (meshNearby) return { route: "mesh", why: "nearby" };
  if (onlineOn && onlineConnected) return { route: "online", why: "no peers nearby, using your connection" };
  return { route: "held", why: onlineOn ? TEXT.waiting : "No peers nearby. Messages are held on this phone." };
}
