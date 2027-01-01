// Hunt party: paired contacts with a checked safety number, and a timed location session you start.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Action, Field, Quiet, ScreenHeader, themedStyles } from "./ui.js";
import { Card, Chips, Line, screenStyles } from "./hunt_ui.js";
import { getHunt, huntKeyStatus, setHunt, useHunt } from "./hunt_state.js";
import { STATUS_TEXT as HUNT_KEY_TEXT } from "../../symbolic/hunt/hunt_key.js";
import { explain, getOrCreateIdentity, replaceIdentity } from "./identity.js";
import { partyContact, partyFix, partyPins, PARTY_TTL } from "../../symbolic/hunt/party_map.js";
import { pairingCode } from "../../symbolic/online/pairing.js";
import { safetyNumber } from "../../symbolic/online/safety.js";
import { ensureOnline, onlineSnapshot, useOnline } from "./online_link.js";
import { DEFAULT_MINUTES, PARTY_RULES, VERIFY_FAIL_TEXT, addMember, extendSession, partyNotices, refreshSafety, cardFromText, dueForUpdate, emptyRoster, isSharing, noteSent, removeMember, shareLine, startSession, stopSession, tickSession, timeLeftText, verifiedMembers, verifyMember } from "../../symbolic/hunt/party.js";

const LENGTHS = [
  { id: "60", label: "1 hour" },
  { id: "120", label: "2 hours" },
  { id: "240", label: "4 hours" },
  { id: "480", label: "8 hours" }
];

// Runs while the app is open: stops the session at its end time, and sends a sealed update every minute while it lasts.
export function usePartyTicker({ position }) {
  const hunt = useHunt();
  const latest = useRef(position);
  latest.current = position;
  useEffect(() => { ensureOnline().catch(() => {}); }, []);
  useEffect(() => {
    let inFlight = false;
    async function tick() {
      const roster = getHunt().roster;
      if (!roster?.session || roster.session.stopped || inFlight) return;
      const ticked = tickSession(roster);
      if (ticked !== roster) {
        setHunt("roster", ticked);
        if (ticked.session?.stopped) {
          const online = onlineSnapshot();
          const contacts = Object.values(online.state?.contacts || {});
          const ids = roster.members.filter(m => roster.session.memberIds.includes(m.id))
            .map(m => partyContact(m, contacts)?.id).filter(Boolean);
          if (ids.length) online.channel?.stopLocations(ids).catch(() => {});
        }
        return;
      }
      const fix = partyFix(latest.current);
      const online = onlineSnapshot();
      if (!fix || !dueForUpdate(roster) || !online.channel || !(online.state?.enabled || online.nearby?.running)) return;
      const contacts = Object.values(online.state?.contacts || {});
      const ids = roster.members.filter(m => roster.session.memberIds.includes(m.id))
        .map(m => partyContact(m, contacts)?.id).filter(Boolean);
      if (!ids.length) return;
      inFlight = true;
      try {
        const result = await online.channel.shareLocation(ids, fix, Math.min(roster.session.endsAt, fix.at + PARTY_TTL));
        const current = getHunt().roster;
        if (result.queued && current.session?.id === roster.session.id && isSharing(current)) setHunt("roster", noteSent(current));
      } finally { inFlight = false; }
    }
    const run = () => tick().catch(() => {});
    run();
    const timer = setInterval(run, 5000);
    return () => clearInterval(timer);
  }, [hunt.roster?.session?.id]);
  useEffect(() => {
    if (position?.consent !== false) return;
    const online = onlineSnapshot();
    const roster = getHunt().roster;
    if (isSharing(roster)) {
      const ids = roster.members.filter(m => roster.session.memberIds.includes(m.id))
        .map(m => partyContact(m, Object.values(online.state?.contacts || {}))?.id).filter(Boolean);
      online.channel?.stopLocations(ids).catch(() => {});
      setHunt("roster", stopSession(roster, "location off"));
    }
  }, [position?.consent]);
  return hunt.roster;
}

export default function PartyScreen({ position, mesh, onBack, onPair }) {
  const hunt = useHunt();
  const roster = hunt.roster || emptyRoster();
  const online = useOnline();
  const peopleContacts = Object.values(online.state?.contacts || {});
  const [me, setMe] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState({});
  const [pick, setPick] = useState([]);
  const [minutes, setMinutes] = useState(String(DEFAULT_MINUTES));
  const [problem, setProblem] = useState("");
  const [keyResult, setKeyResult] = useState({ state: "loading" });
  const [badNumber, setBadNumber] = useState({});
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    openKey();
    const timer = setInterval(() => tick((n) => n + 1), 20000);
    return () => clearInterval(timer);
  }, []);
  function openKey() {
    setKeyResult({ state: "loading" });
    getOrCreateIdentity().then((result) => {
      setKeyResult(result);
      setMe(result.identity || null);
      // Older members carry the old box-key-only number; show the one shared number instead.
      if (result.identity) {
        const current = getHunt().roster;
        const next = refreshSafety(current, result.identity);
        if (next !== current) setHunt("roster", next);
      }
    });
  }
  async function newKey() {
    const done = await replaceIdentity({ approved: true });
    if (done.ok) openKey();
    else setKeyResult({ state: "error", detail: done.detail || "", message: "I couldn't open your key." });
  }
  const save = (next) => {
    const old = getHunt().roster;
    setHunt("roster", next);
    const removed = old.members.filter(m => old.session?.memberIds.includes(m.id) &&
      (next.session?.stopped || !next.session?.memberIds.includes(m.id)));
    const ids = removed.map(m => partyContact(m, peopleContacts)?.id).filter(Boolean);
    if (ids.length) online.channel?.stopLocations(ids).catch(() => {});
  };
  const sharing = isSharing(roster);
  const fix = partyFix(position);
  const verified = verifiedMembers(roster).filter(m => partyContact(m, peopleContacts));
  const notices = partyNotices({ roster, keyState: keyResult.state, linkUp: Boolean(online.link?.connected || online.nearby?.running), peersNearby: null });
  const noPeers = sharing && !online.link?.connected && !online.nearby?.running;

  function add() {
    const result = addMember(roster, { name, card: cardFromText(code), me });
    if (!result.ok) { setProblem(result.reason); return; }
    setProblem("");
    save(result.roster);
    setName("");
    setCode("");
    setAdding(false);
  }

  // R15: add someone already paired in People. Verified there means the same two keys were checked.
  function addFromPeople(contact) {
    const result = addMember(roster, { name: contact.name, card: { boxPublic: contact.boxPublic, signPublic: contact.signPublic }, me });
    if (!result.ok) { setProblem(result.reason); return; }
    const verifiedThere = contact.verified === true && !contact.keyChanged && contact.safety === safetyNumber({ boxPublic: me.boxPublic, signPublic: me.signPublic }, contact);
    const next = verifiedThere ? { ...result.roster, members: result.roster.members.map((m) => (m.id === result.member.id ? { ...m, verified: true } : m)) } : result.roster;
    setProblem("");
    save(next);
  }

  const pins = partyPins(roster, peopleContacts);
  function lastSpot(member) {
    const spot = pins.find(pin => pin.memberId === member.id);
    return spot ? `Hunt map #${spot.number} · ${spot.latitude.toFixed(5)}, ${spot.longitude.toFixed(5)} · ${spot.word}` : "";
  }

  function verify(member) {
    const result = verifyMember(roster, member.id, typed[member.id]);
    if (!result.ok) { setBadNumber((current) => ({ ...current, [member.id]: true })); return; }
    setBadNumber((current) => ({ ...current, [member.id]: false }));
    setProblem("");
    save(result.roster);
  }

  function start() {
    setBusy(true);
    const result = startSession(roster, { memberIds: pick.filter(id => verified.some(m => m.id === id)), minutes: Number(minutes) });
    setBusy(false);
    if (!result.ok) { setProblem(result.reason); return; }
    setProblem("");
    save(result.roster);
  }

  return (
    <ScrollView contentContainerStyle={screenStyles.scroll} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Hunt party" lead="Only paired contacts with a verified safety number. Location is opt-in, and the session ends on its own." onBack={onBack} backLabel="People" />
      {notices.map((notice) => (
        <Card key={notice.id} title={notice.title}>
          <Quiet live={notice.tone === "problem"}>{notice.body}</Quiet>
          {notice.id === "key-error" && keyResult.detail ? <Quiet>{`Code: ${keyResult.detail}`}</Quiet> : null}
          {notice.action === "retry" ? <Action label="Try again" onPress={openKey} /> : null}
          {notice.action === "replace" ? <Action label="Start a new key here" tone="clay" onPress={newKey} /> : null}
          {notice.action === "extend" ? <Action label="Add 30 minutes" tone="quiet" onPress={() => { const r = extendSession(roster); if (r.ok) save(r.roster); else setProblem(r.reason); }} /> : null}
        </Card>
      ))}
      {hunt.keyStatus && hunt.keyStatus !== "ok" && HUNT_KEY_TEXT[huntKeyStatus()] ? <Quiet live>{HUNT_KEY_TEXT[huntKeyStatus()]}</Quiet> : null}
      {sharing ? (
        <Card title="Sharing session">
          <Text style={styles.big}>{timeLeftText(roster)}</Text>
          <Quiet live>{shareLine(roster)}</Quiet>
          {!fix ? <Quiet>Waiting for a fresh GPS fix. Open Map with location on.</Quiet> : null}
          <Quiet>Keep Map open with GPS on. Updates use Connect about once a minute. Pins expire after two minutes without a fresh position. If the link drops, your last pin can remain until it expires.</Quiet>
          <Action label="Stop sharing" tone="clay" onPress={() => save(stopSession(roster))} />
        </Card>
      ) : (
        <Card title="No session right now.">
          {roster.session?.stopped ? <Quiet>{roster.session.stoppedBecause === "ended" ? "The last session ended on its own. Nothing is being shared." : "You stopped the last session. Nothing is being shared."}</Quiet> : null}
          {verified.length === 0 ? (
            <>
              <Quiet>Pair in Connect and verify the safety number on both phones. Then add that contact here.</Quiet>
              {!adding && roster.members.length === 0 ? <Action label="Add someone" onPress={() => setAdding(true)} /> : null}
            </>
          ) : (
            <>
              <Text style={styles.group}>WHO SEES YOUR SPOT</Text>
              <Chips label="Who sees your spot" value="" onChange={(id) => setPick((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))} options={verified.map((member) => ({ id: member.id, label: pick.includes(member.id) ? `${member.name} ✓` : member.name }))} />
              <Text style={styles.group}>FOR HOW LONG</Text>
              <Chips label="How long" value={minutes} onChange={setMinutes} options={LENGTHS} />
              {pick.length ? <Quiet>Shares your spot with {verified.filter((m) => pick.includes(m.id)).map((m) => m.name).join(", ")} for {LENGTHS.find((item) => item.id === minutes)?.label || `${minutes} min`}. Stop anytime.</Quiet> : null}
              <Action label={busy ? "Starting the session…" : "Start a session"} disabled={busy || pick.length === 0} onPress={start} />
            </>
          )}
        </Card>
      )}
      {problem ? <Quiet live>{problem}</Quiet> : null}
      <Text style={styles.group}>PEOPLE</Text>
      {roster.members.length === 0 ? <Quiet>No one added yet.</Quiet> : null}
      {roster.members.map((member) => (
        <Card key={member.id} title={member.name}>
          <Text style={styles.number}>{member.safety}</Text>
          {member.verified && !partyContact(member, peopleContacts) && <Quiet>Pair and verify this person in Connect to exchange positions.</Quiet>}
          {lastSpot(member) ? <Quiet>{lastSpot(member)}</Quiet> : null}
          {member.verified ? <Quiet>{noPeers ? "Safety number · verified · no peers nearby" : "Safety number · verified"}</Quiet> : (
            <>
              <Quiet>Safety number · unverified · cannot join until verified</Quiet>
              <Quiet>Read the number above to them, and type the number their phone shows.</Quiet>
              <Field label="Their number" value={typed[member.id] || ""} onChangeText={(value) => setTyped((current) => ({ ...current, [member.id]: value }))} placeholder="0000 0000 0000 0000 0000 0000 0000 0000" />
              {badNumber[member.id] ? <Quiet live>{VERIFY_FAIL_TEXT}</Quiet> : null}
              <Action label="Check the number" onPress={() => verify(member)} />
            </>
          )}
          <Action label="Remove" tone="clay" onPress={() => save(removeMember(roster, member.id))} />
        </Card>
      ))}
      {adding ? (
        <Card title="Add someone">
          <Quiet>Ask them to open People, Pair, and copy their pairing code (YEHSA1-…). Paste it here.</Quiet>
          <Field label="Name" value={name} onChangeText={setName} placeholder="Sam" />
          <Field label="Their pairing code" value={code} onChangeText={setCode} multiline />
          <Action label="Add" onPress={add} disabled={!me} />
          {!me && keyResult.state !== "loading" ? <Quiet>Your key is not ready, so adding is paused. See the notice at the top.</Quiet> : null}
          <Action label="Cancel" tone="quiet" onPress={() => { setAdding(false); setProblem(""); }} />
          {me ? <Quiet>Your own pairing code, to give them:</Quiet> : null}
          {me ? <Text selectable style={styles.code}>{pairingCode(me)}</Text> : null}
          {me && peopleContacts.filter((c) => !roster.members.some((m) => m.boxPublic === c.boxPublic)).length ? <Quiet>Or add someone you already paired in People:</Quiet> : null}
          {me ? peopleContacts.filter((c) => !roster.members.some((m) => m.boxPublic === c.boxPublic)).map((c) => (
            <Action key={c.id} label={`Add ${c.name}${c.verified ? " (verified)" : ""}`} tone="quiet" onPress={() => addFromPeople(c)} />
          )) : null}
        </Card>
      ) : roster.members.length ? <Action label="Add someone" tone="quiet" onPress={() => setAdding(true)} /> : null}
      {PARTY_RULES.map((rule) => <Quiet key={rule}>{rule}</Quiet>)}
      <Quiet>Your sightings log is never part of this.</Quiet>
      <Quiet>{online.state?.enabled ? "Use verified Connect contacts on both phones. Each hunter starts their own sharing session." : "For updates, turn on Online on both phones or use Nearby within range."}</Quiet>
    </ScrollView>
  );
}

const styles = themedStyles((c) => ({
  big: { color: c.ink, fontSize: 24, fontWeight: "700" },
  group: { color: c.muted, fontSize: 12, fontWeight: "700", letterSpacing: 1, marginTop: 8 },
  number: { color: c.brassText, fontSize: 18, letterSpacing: 1, lineHeight: 26, fontVariant: ["tabular-nums"] },
  code: { color: c.muted, fontSize: 11 }
}));
