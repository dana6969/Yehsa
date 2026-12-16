// A local preference is not a peer credential. Only small, typed fields enter
// this record. Neither message bodies nor keys from a contact belong here.
import { INSTALL_ID_RE } from "../owner_bind.js";

export const subjectLabels = {
  lonely: "Loneliness", overwhelmed: "Feeling overwhelmed", tired: "Fatigue",
  interview: "Interviews", work: "Work", missing: "Missing someone", sleep: "Sleep",
  conflict: "Disagreements", stuck: "Feeling stuck", homesick: "Homesickness",
  tomorrow: "Worries about tomorrow", frustrated: "Frustration"
};

const isMode = x => x === "listen" || x === "plan";
const clean = value => typeof value === "string"
  ? Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").trim()).slice(0, 28).join("")
  : "";

export function profileOf(raw) {
  const history = {};
  for (const key of Object.keys(subjectLabels)) {
    const row = raw?.history?.[key];
    if (Array.isArray(row)) history[key] = row.filter(isMode).slice(-3);
  }
  return {
    name: clean(raw?.name), user: clean(raw?.user), learning: raw?.learning === true,
    style: isMode(raw?.style) ? raw.style : "ask", history
  };
}

// Explicit defaults take priority. A change of mind cancels the inference
// immediately. Two consistent choices on separate occasions establish it.
export function preferredMode(profile, key) {
  if (isMode(profile?.style)) return profile.style;
  const row = profile?.history?.[key];
  return profile?.learning && row?.length >= 2 && row.at(-1) === row.at(-2)
    ? row.at(-1) : "ask";
}

export function updateProfile(profile, event) {
  const p = profileOf(profile);
  switch (event.type) {
    case "names": return profileOf({ ...p, name: event.name, user: event.user });
    case "style": return profileOf({ ...p, style: event.style });
    case "learning": return { ...p, learning: event.enabled === true };
    case "forget": delete p.history[event.key]; return p;
    case "reset": return profileOf();
    case "choice": {
      const { key, mode } = event;
      if (!p.learning || !Object.hasOwn(subjectLabels,key) || !isMode(mode)) return p;
      p.history[key] = [...(p.history[key] || []), mode].slice(-3);
      return p;
    }
    default: return p;
  }
}

// Serialize writes so rapid turns and a later reset cannot overtake one another.
// Publish only after the secure storage operation succeeds.
export function profileStore(adapter, owner) {
  if (!owner?.recognized || !INSTALL_ID_RE.test(owner.installId)) return null;
  const slot = "profile.v1." + owner.installId;
  let current;
  let queue = Promise.resolve();
  function enqueue(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }
  return {
    read: () => enqueue(async () => {
      const record = await adapter.getSecret(slot);
      const raw = typeof record === "string" ? record : record?.value;
      current = profileOf(raw == null ? null : JSON.parse(raw));
      return current;
    }),
    apply: event => enqueue(async () => {
      if (!current) throw new Error("Profile is not loaded");
      const next = updateProfile(current, event);
      if (event.type === "reset") await adapter.deleteSecret(slot);
      else await adapter.setSecret(slot, JSON.stringify(next));
      current = next;
      return current;
    })
  };
}
