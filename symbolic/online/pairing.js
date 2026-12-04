// Pairing between two Yehsa phones. Pure logic, no radio, no network, no storage.
//
// Why this file exists (R15 pairing fix): a safety number is a hash of BOTH people's public keys.
// It is a check that two phones hold the right keys, not an address, and it cannot carry a key.
// Two phones that only type each other's safety number have exchanged nothing they can encrypt to.
// Pairing therefore always moves a public card first (the pairing code: QR, share or paste), and the
// safety number is compared afterwards. Both phones then show the same number for the pair.
//
// Pairing code: "YEHSA1-" + base64url(boxPublic 32 bytes || signPublic 32 bytes) + "-" + 6 hex check.
// The check is the first 3 bytes of SHA-256 over the 64 key bytes, so a typo or a cut-off paste is
// caught before anything is saved. The older JSON card ({"boxPublic","signPublic"}) still reads.
// Only public keys are in a code. Private keys never leave the secure store.

import nacl from "tweetnacl";
import { sha256 } from "@noble/hashes/sha2";
import { b64, hex, unb64 } from "./codec.js";
import { safetyNumber } from "./safety.js";

export const CODE_PREFIX = "YEHSA1";

function toUrl(text) {
  return text.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromUrl(text) {
  const plain = text.replace(/-/g, "+").replace(/_/g, "/");
  return plain + "=".repeat((4 - (plain.length % 4)) % 4);
}

function checkOf(bytes) {
  return hex(sha256(bytes).slice(0, 3));
}

function keyBytes(card) {
  const box = unb64(card.boxPublic);
  const sign = unb64(card.signPublic);
  if (box.length !== 32 || sign.length !== 32) throw new Error("bad key length");
  const out = new Uint8Array(64);
  out.set(box, 0);
  out.set(sign, 32);
  return out;
}

// A small-order X25519 key gives an all-zero shared secret with every clamped scalar.
// One fixed scalar is enough to see that; no randomness is needed for the check.
const PROBE = new Uint8Array(32).fill(7);
export function weakBoxKey(boxBytes) {
  try {
    const out = nacl.scalarMult(PROBE, boxBytes);
    return out.every((value) => value === 0);
  } catch {
    return true;
  }
}

/** The text code for a public card (or an identity: only its public halves are read). */
export function pairingCode(card) {
  const bytes = keyBytes(card);
  const body = toUrl(b64(bytes));
  return `${CODE_PREFIX}-${body}-${checkOf(bytes)}`;
}

/** The same code, split into short lines for reading on screen. Spaces and breaks are ignored on input. */
export function codeLines(code, width = 24) {
  const out = [];
  for (let i = 0; i < code.length; i += width) out.push(code.slice(i, i + width));
  return out;
}

function cardFromBytes(bytes) {
  return { boxPublic: b64(bytes.slice(0, 32)), signPublic: b64(bytes.slice(32, 64)) };
}

const NOT_A_CODE = "That isn't a Yehsa pairing code. On their phone open People, Pair, and scan their code or copy the code under it.";

/**
 * Reads a pairing code, a QR payload, or an older JSON card.
 * Returns { ok: true, card, legacy } or { ok: false, reason, kind } where kind is one of:
 * empty, safety-number, typo, cut-off, weak-key, not-a-code.
 */
export function parsePairingCode(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return { ok: false, kind: "empty", reason: "Scan their code, or paste the code they shared." };
  const digits = raw.replace(/\s+/g, "");
  if (/^\d{20,40}$/.test(digits)) {
    return {
      ok: false,
      kind: "safety-number",
      reason: "That is a safety number, not a pairing code. A safety number can't connect two phones by itself: add each other with the pairing code (scan or paste) first, then compare the safety number."
    };
  }
  if (raw.startsWith("{")) {
    try {
      const card = JSON.parse(raw);
      const bytes = keyBytes(card);
      if (weakBoxKey(bytes.slice(0, 32))) return { ok: false, kind: "weak-key", reason: "That code holds an unsafe key. Nothing was saved." };
      return { ok: true, card: cardFromBytes(bytes), legacy: true };
    } catch {
      return { ok: false, kind: "not-a-code", reason: NOT_A_CODE };
    }
  }
  const compact = raw.replace(/\s+/g, "");
  const match = /^YEHSA1-([A-Za-z0-9_-]+)-([0-9a-fA-F]{6})$/i.exec(compact);
  if (!match) {
    if (/^YEHSA1-/i.test(compact)) return { ok: false, kind: "cut-off", reason: "Part of the code is missing. Copy the whole code again, or scan it." };
    return { ok: false, kind: "not-a-code", reason: NOT_A_CODE };
  }
  let bytes;
  try {
    bytes = unb64(fromUrl(match[1]));
  } catch {
    return { ok: false, kind: "typo", reason: "The code has a typo. Copy it again, or scan it." };
  }
  if (bytes.length !== 64) return { ok: false, kind: "cut-off", reason: "Part of the code is missing. Copy the whole code again, or scan it." };
  if (checkOf(bytes) !== match[2].toLowerCase()) return { ok: false, kind: "typo", reason: "The code has a typo (its check digits don't match). Copy it again, or scan it." };
  if (weakBoxKey(bytes.slice(0, 32))) return { ok: false, kind: "weak-key", reason: "That code holds an unsafe key. Nothing was saved." };
  return { ok: true, card: cardFromBytes(bytes), legacy: false };
}

/**
 * Explains a typed number that did not match the pair's safety number, so the person knows what
 * to do next. `mine` is this phone's identity card. Never says a mismatch is fine.
 */
export function explainMismatch(typed, { mine, theirs, pairNumber }) {
  const digits = String(typed || "").replace(/\D+/g, "");
  if (digits.length < 32) return "That number is too short. A safety number is 8 groups of 4 digits. Read all of it.";
  const ownFingerprint = mine ? safetyNumber(mine, mine).replace(/\D+/g, "") : "";
  const ownOld = mine ? legacyFingerprint(mine.boxPublic) : "";
  if (digits === ownFingerprint || digits === ownOld) return "That is your own key fingerprint, not the number for the two of you. Use the safety number shown under this person's name.";
  const theirFingerprint = theirs ? safetyNumber(theirs, theirs).replace(/\D+/g, "") : "";
  const theirOld = theirs ? legacyFingerprint(theirs.boxPublic) : "";
  if (digits === theirFingerprint || digits === theirOld) return "That is their own key fingerprint. Ask them to open your name in their People list and read the safety number shown there.";
  return `The numbers do not match. Do not trust this contact yet. Check that they added you with your current code; both phones must show ${pairNumber ? "the same number" : "one number"} for the two of you. If it still differs, someone may be in the middle: pair again in person by scanning.`;
}

// The fingerprint older builds showed in Settings (box key only, nacl.hash). Read only to explain a mismatch.
function legacyFingerprint(boxPublic) {
  try {
    const a = unb64(boxPublic);
    const hash = nacl.hash(Uint8Array.from([...a, ...a]));
    let out = "";
    for (let i = 0; i < 8; i += 1) out += String(((hash[i * 2] << 8) + hash[i * 2 + 1]) % 10000).padStart(4, "0");
    return out;
  } catch {
    return "";
  }
}

// ---- States shown in People. Each has a word, not only a colour, and a next step. ----

/** Trust state of one contact. */
export function trustState(contact) {
  if (!contact) return { key: "none", label: "Not paired", next: "Add them with their pairing code." };
  if (contact.revoked) return { key: "revoked", label: "Key retired", next: "They retired their key. Pair again with their new code before you send anything." };
  if (contact.keyChanged) return { key: "changed", label: "Key changed", next: "Their key changed. Compare the new safety number in person before you trust it." };
  if (contact.verified) return { key: "verified", label: "Verified", next: "" };
  return { key: "unverified", label: "Not verified", next: "Compare the safety number with them (read it out loud), or scan their code in person." };
}

/** Connection state of the Online link (the relay pool). */
export function linkState({ enabled, connected, open = 0, total = 0, held = 0, everConnected = false }) {
  if (!enabled) return { key: "off", label: "Online is off", next: "Turn on Online on both phones to send. Nothing leaves this phone while it is off." };
  if (connected) return { key: "up", label: `Online: ${open} of ${total} relays connected`, next: held ? `${held} waiting to go out.` : "" };
  if (total === 0) return { key: "no-relays", label: "No relays set", next: "Add a wss:// relay, or restore the default relays." };
  return {
    key: everConnected ? "down" : "connecting",
    label: everConnected ? "Online: connection lost" : "Online: connecting…",
    next: `No relay is reachable. Check that this phone has internet (Wi-Fi or data, airplane mode off). ${held ? `${held} held on this phone until a relay takes them.` : "Messages are held on this phone until then."}`
  };
}

/** Delivery state of one outgoing message. */
export function deliveryState(message) {
  switch (message?.status) {
    case "read":
      return { key: "read", label: "Read", next: "Their phone showed the message and sent a read receipt." };
    case "delivered":
      return { key: "delivered", label: "Delivered", next: "" };
    case "sent":
      if (String(message.via || "").includes("nearby") && !String(message.via || "").includes("online")) {
        return { key: "sent", label: "Sent nearby, not yet delivered", next: "A Yehsa phone in Bluetooth range took it. It shows Delivered when their phone opens it and answers." };
      }
      return { key: "sent", label: "Sent, not yet delivered", next: "A relay has it. It shows Delivered when their phone opens it. They need Online on and you in their People list." };
    case "failed":
      return { key: "failed", label: "Not sent", next: "This contact needs to be checked again before anything can go. Nothing was sent." };
    case "received":
      return { key: "received", label: "Received", next: "" };
    case "practice":
      return { key: "practice", label: "Practice: stayed on this phone", next: "" };
    case "queued":
    case "held":
      return { key: "queued", label: "Queued. Held on this phone", next: "Waiting for Online and a relay, or a nearby phone. It goes out on its own when one can take it." };
    default:
      return { key: "queued", label: "Queued. Held on this phone", next: "Waiting for Online and a relay, or a nearby phone. It goes out on its own when one can take it." };
  }
}

/** Whether we have ever heard from this contact: proof they added us and both links work. */
export function reachState(contact) {
  if (contact?.lastHeard) return { key: "heard", label: "Two-way link confirmed", at: contact.lastHeard };
  return { key: "unheard", label: "Not heard from them yet", next: "Make sure they added you too (they scan or paste your code), and that Online is on for both of you. Then tap Test link." };
}
