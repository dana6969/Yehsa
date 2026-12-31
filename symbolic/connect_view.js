// Connect screen model. Pure data: compartments, previews, delivery words, and the
// confirmation copy for destructive actions. No React, no network.

export const COMPARTMENTS = [
  { id: "chats", label: "Chats" },
  { id: "contacts", label: "Contacts" },
  { id: "groups", label: "Groups" },
  { id: "connection", label: "Connection" }
];

export const CONFIRM = {
  "delete-thread": {
    title: "Delete this chat?",
    body: "Messages on this phone are removed. The other phone is not changed.",
    confirm: "Delete chat"
  },
  "remove-contact": {
    title: "Remove this contact?",
    body: "Their key, this chat, and anything still waiting to send are deleted on this phone.",
    confirm: "Remove contact"
  },
  "sos-location": {
    title: "Include location in SOS?",
    body: "An SOS message will add the place this phone is holding. Location stays off until you confirm.",
    confirm: "Include location"
  }
};

export function confirmCopy(kind) {
  return CONFIRM[kind] || null;
}

/** Last line of a chat, for the list. The thread itself is a separate screen. */
export function chatPreview(contact, now = Date.now()) {
  const messages = contact?.messages || [];
  const last = messages.length ? messages[messages.length - 1] : null;
  return {
    id: contact?.id || "",
    name: contact?.name || "",
    preview: last?.text || "",
    at: last?.ts || contact?.lastHeard || 0,
    mine: last?.mine === true,
    status: last?.mine ? last.status : (last ? "received" : null),
    ageMs: last?.ts ? Math.max(0, now - last.ts) : null
  };
}

/** The conversation fills the screen: history scrolls, the composer stays put.
 * List chrome (Connect header, intro, compartment bar) is not part of this route.
 * minHeight 0 is what lets the history take the leftover height on a short screen.
 */
export function conversationLayout() {
  return {
    history: "flex",
    composer: "pinned",
    nestedScroll: false,
    minTargetDp: 48,
    header: "hidden",
    listChrome: "hidden",
    minHeight: 0
  };
}

/** Whether new messages should follow the latest bubble, without moving someone reading history. */
export function threadScrollState(metrics, threshold = 72) {
  const y = Math.max(0, Number(metrics?.contentOffset?.y) || 0);
  const content = Number(metrics?.contentSize?.height);
  const viewport = Number(metrics?.layoutMeasurement?.height);
  return {
    y,
    atEnd: !Number.isFinite(content) || !Number.isFinite(viewport) || content - viewport - y <= threshold
  };
}
