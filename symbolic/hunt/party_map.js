// Received positions are temporary and never become editable marks or scent inputs.
export const PARTY_TTL = 120000;
export const RECENT_MS = 75000;

export function partyContact(member, contacts) {
  if (member?.verified !== true || !member.boxPublic || !member.signPublic) return null;
  return contacts.find(c => c.verified === true && !c.keyChanged && !c.revoked &&
    c.boxPublic === member.boxPublic && c.signPublic === member.signPublic);
}

export function partyPins(roster, contacts, now = Date.now()) {
  const pins = [];
  for (const [index, member] of (roster?.members || []).entries()) {
    const contact = partyContact(member, contacts);
    const spot = contact?.location;
    if (!spot || !Number.isFinite(spot.at) || !Number.isFinite(spot.exp) || spot.exp <= now ||
        !Number.isFinite(spot.latitude) || Math.abs(spot.latitude) > 90 ||
        !Number.isFinite(spot.longitude) || Math.abs(spot.longitude) > 180) continue;
    const age = now - spot.at;
    // A sender clock up to a minute ahead still counts as a current report.
    if (age < -60000 || age >= PARTY_TTL) continue;
    const stale = age >= RECENT_MS;
    pins.push({
      id: "hunter-" + member.id, memberId: member.id, kind: "party", fromParty: true,
      name: member.name, number: index + 1, age, stale, at: spot.at, exp: spot.exp,
      latitude: spot.latitude, longitude: spot.longitude,
      word: (stale ? "Last seen " : "") + Math.floor(Math.max(0, age) / 1000) + "s ago"
    });
  }
  return pins;
}

export function partyFix(position, now = Date.now()) {
  const fix = position?.fix;
  if (position?.consent !== true || position.status !== "locked" || position.source !== "expo-location" ||
      !Number.isFinite(position.sampleAt) || position.sampleAt > now || now - position.sampleAt >= 15000 ||
      !Number.isFinite(fix?.latitude) || Math.abs(fix.latitude) > 90 ||
      !Number.isFinite(fix.longitude) || Math.abs(fix.longitude) > 180) return null;
  return { latitude: fix.latitude, longitude: fix.longitude, at: position.sampleAt };
}
