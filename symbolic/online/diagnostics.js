// Privacy-preserving message trace. A stage and an outcome, a short hash of the message id,
// and timing. Never the text, a key, a name, a safety number, or a relay address.

import { sha256 } from "@noble/hashes/sha2";
import { hex, utf8 } from "./codec.js";

export const STAGES = [
  "created",
  "persisted",
  "encrypted",
  "transmitted",
  "relayed",
  "received",
  "decrypted",
  "stored",
  "conversation",
  "rendered",
  "acked"
];

const MAX_TRACE = 48;

export function hashId(id) {
  if (!id) return null;
  return hex(sha256(utf8(String(id)))).slice(0, 12);
}

/**
 * One trace row. `messageId` is hashed and dropped. Anything else in `extra` is refused:
 * the row is only stage, outcome, idHash, at, dt.
 */
export function traceMessage({ stage, outcome, messageId = null, at = 0, startedAt = at }) {
  if (!STAGES.includes(stage)) throw new Error("unknown stage");
  const dt = Math.max(0, Math.round(Number(at) - Number(startedAt)) || 0);
  return {
    stage,
    outcome: String(outcome || "ok").slice(0, 40),
    idHash: hashId(messageId),
    at: Number(at) || 0,
    dt
  };
}

export function createTrace() {
  const rows = [];
  const firstAt = new Map();
  return {
    add(entry) {
      const id = entry.messageId || null;
      const key = id ? hashId(id) : null;
      if (key && !firstAt.has(key)) firstAt.set(key, entry.at);
      const row = traceMessage({ ...entry, startedAt: key ? firstAt.get(key) : entry.at });
      rows.push(row);
      if (rows.length > MAX_TRACE) rows.splice(0, rows.length - MAX_TRACE);
      return row;
    },
    list() {
      return rows.map((row) => ({ ...row }));
    }
  };
}

/** True when a diagnostic dump contains message text, a key, or a contact name. */
export function diagnosticLeak(rows, secrets) {
  const blob = JSON.stringify(rows);
  return (secrets || []).filter((secret) => secret && blob.includes(String(secret)));
}
