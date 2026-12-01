// People: real contacts on this phone, pairing, and private messages.
//
// R15 pairing fix. Before this, the Pair screen showed a safety number between your key and a
// "practice" key made on the same phone, there was no way to add another phone, and "Trust this
// number" only flipped a flag that was lost on restart. Two phones typing each other's numbers
// could never connect: a safety number is a hash of two keys, not something you can send to.
//
// Now: (1) each phone shows its pairing code (QR + text, public keys only); (2) the other phone
// scans it in person (that is the check) or pastes it and then compares the safety number for the
// pair, which is the same on both phones; (3) contacts, trust, sessions and messages are kept in
// the sealed Online store and survive restarts; (4) messages go end to end over the Online relays
// (double ratchet, symbolic/online/channel.js) only after the person turns Online on, and every
// message shows Held, Sent or Delivered from what really happened.
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "qrcode";
import * as Clipboard from "expo-clipboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PEER_CHAT_PLAIN, publicCard } from "../../symbolic/peer_chat.js";
import { safetyNumber as sharedSafetyNumber } from "../../symbolic/online/safety.js";
import { TEXT as ONLINE_TEXT } from "../../symbolic/online/channel.js";
import { codeLines, deliveryState, explainMismatch, linkState, pairingCode, parsePairingCode, reachState, trustState } from "../../symbolic/online/pairing.js";
import { CLONE_MESSAGE, KEY_CHANGE_WARNING } from "../../symbolic/peer_vault.js";
import { approveFreshIdentity, loadOrCreateIdentity } from "./mesh_keys.js";
import { restartOnline, setOnlineEnabled, useOnline } from "./online_link.js";
import { getHunt } from "./hunt_state.js";
import QrScan from "./QrScan.js";
import { Action, Quiet, StatusPill, colors, themedStyles } from "./ui.js";

const PARTY_IMPORTED = "yehsa.people.partyImported.v1";

function qrCells(text) {
  const code = QRCode.create(text, { errorCorrectionLevel: "M" });
  const cells = [];
  for (let y = 0; y < code.modules.size; y += 1) {
    const row = [];
    for (let x = 0; x < code.modules.size; x += 1) row.push(code.modules.get(x, y));
    cells.push(row);
  }
  return cells;
}

function tone(key) {
  if (key === "verified" || key === "up" || key === "delivered" || key === "heard") return "good";
  if (key === "changed" || key === "revoked" || key === "failed" || key === "down" || key === "off") return "warn";
  return undefined;
}

function when(ms) {
  if (!ms) return "";
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : new Date(ms).toLocaleDateString();
}

// Copy Hunt party members into People once, so a pairing made there is not lost. Copy only: the
// party roster is left as it is. A member stays verified only if its stored number is the number
// for the same two keys.
async function importPartyOnce(channel) {
  try {
    if ((await AsyncStorage.getItem(PARTY_IMPORTED)) === "1") return 0;
    const roster = getHunt().roster;
    let added = 0;
    for (const member of roster?.members || []) {
      const result = await channel.addContact({ name: member.name, card: { boxPublic: member.boxPublic, signPublic: member.signPublic } });
      if (!result.ok) continue;
      added += 1;
      if (member.verified) await channel.verify(result.contact.id, member.safety);
    }
    await AsyncStorage.setItem(PARTY_IMPORTED, "1");
    return added;
  } catch {
    return 0;
  }
}

export default function PeerChat({ includeLocation = false, fix = null, header = null, onView, toolbar = null }) {
  const online = useOnline();
  const channel = online.channel;
  const contacts = Object.values(online.state?.contacts || {}).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const [me, setMe] = useState(null);
  const [view, setView] = useState("list");
  const [openId, setOpenId] = useState(null);
  const [foreign, setForeign] = useState(false);
  const [demo, setDemo] = useState(false);
  const [warning, setWarning] = useState("");
  const [about, setAbout] = useState(false);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [scanFor, setScanFor] = useState(null);
  const [typedNumber, setTypedNumber] = useState("");
  const [draft, setDraft] = useState("");
  const [sosPlace, setSosPlace] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    let live = true;
    loadOrCreateIdentity().then((result) => {
      if (!live) return;
      if (result.foreign) {
        setForeign(true);
        return;
      }
      setMe(result.identity);
      setDemo(result.demo === true);
    }).catch(() => {
      if (live) setWarning("Your private key could not be opened. Pairing and messages are paused. Close and reopen Yehsa; if it stays, see More, Chat keys.");
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!channel) return;
    importPartyOnce(channel).then((added) => {
      if (added) setNote(`${added} Hunt party contact${added === 1 ? "" : "s"} now also show here.`);
    });
  }, [channel]);

  useEffect(() => {
    onView?.(view);
  }, [view]);

  const myCode = useMemo(() => (me ? pairingCode(me) : ""), [me]);
  const cells = useMemo(() => (myCode ? qrCells(myCode) : []), [myCode]);
  const contact = openId ? online.state?.contacts?.[openId] : null;
  const enabled = online.state?.enabled === true;
  const link = linkState({ enabled, connected: online.link?.connected, open: online.link?.open, total: online.link?.total, held: online.state?.outbox?.length || 0, everConnected: online.everConnected });

  function go(next, id = null) {
    setNote("");
    setTypedNumber("");
    setConfirmRemove(false);
    setScanFor(null);
    if (id !== null) setOpenId(id);
    setView(next);
  }

  async function toggleOnline(value) {
    const done = await setOnlineEnabled(value);
    if (!done.ok) setNote(done.reason);
    else if (value) setNote(ONLINE_TEXT.notice);
  }

  async function addFrom(text, { scanned = false } = {}) {
    if (!channel) {
      setNote(online.problem?.title || "Your key is not ready, so adding is paused.");
      return;
    }
    const parsed = parsePairingCode(text);
    if (!parsed.ok) {
      setNote(parsed.reason);
      return;
    }
    const label = name.trim();
    if (!label) {
      setNote("Add a name first so you know who this is, then scan or add again.");
      return;
    }
    const result = await channel.addContact({ name: label, card: parsed.card, scanned });
    if (!result.ok) {
      if (result.contact) {
        setNote(`${result.contact.name} is already in People.`);
        go("chat", result.contact.id);
        return;
      }
      setNote(result.reason);
      return;
    }
    setName("");
    setCode("");
    setScanFor(null);
    go("chat", result.contact.id);
    setNote(scanned
      ? `${label} is added and verified by scan. Now let ${label} scan your code too, so both phones know each other.`
      : `${label} is added. Compare the safety number below with them, and make sure they add your code too.`);
  }

  async function onScanned(text) {
    if (scanFor === "add") {
      await addFrom(text, { scanned: true });
      return;
    }
    if (scanFor === "verify" && contact) {
      setScanFor(null);
      const parsed = parsePairingCode(text);
      if (!parsed.ok) {
        setNote(parsed.reason);
        return;
      }
      const result = await channel.verifyByCode(contact.id, JSON.stringify(parsed.card));
      setNote(result.ok ? `${contact.name} is verified on this phone.` : "That code is not this person's key. Do not trust this contact. If they changed phones, remove them and pair again in person.");
    }
  }

  async function checkNumber() {
    if (!contact) return;
    const result = await channel.verify(contact.id, typedNumber);
    if (result.ok) {
      setTypedNumber("");
      setNote(`${contact.name} is verified on this phone.`);
      return;
    }
    setNote(explainMismatch(typedNumber, { mine: me ? publicCard(me) : null, theirs: contact, pairNumber: contact.safety }));
  }

  async function send(text) {
    if (!contact || !text.trim()) return;
    const result = await channel.send(contact.id, text);
    if (!result.ok) {
      setNote(result.reason);
      return;
    }
    setDraft("");
    setNote(result.status === "held" ? (online.link?.connected ? "No relay took it yet. It stays held and goes out on its own." : link.next) : "");
  }

  function sos() {
    const place = sosPlace && includeLocation && fix && Number.isFinite(fix.latitude) && Number.isFinite(fix.longitude)
      ? ` My location: ${fix.latitude.toFixed(5)}, ${fix.longitude.toFixed(5)}`
      : "";
    if (sosPlace && !place) setNote("Your location is not held, so the SOS went without it. Turn location on in Map to include it.");
    send(`SOS.${place}`);
  }

  async function testLink() {
    if (!contact) return;
    const result = await channel.checkLink(contact.id);
    if (!result.ok) setNote(result.reason);
    else setNote(result.status === "sent" ? "Test sent. It shows Answered when their phone opens it (they need Online on and you in their People)." : link.next);
  }

  async function shareCode() {
    try {
      await Share.share({ message: `My Yehsa pairing code (public keys only):\n${myCode}` });
    } catch {
      setNote("The share sheet did not open. Use Copy instead.");
    }
  }

  async function copyCode() {
    try {
      await Clipboard.setStringAsync(myCode);
      setNote("Your pairing code is copied. Send it to them, then compare the safety number in person or by voice.");
    } catch {
      setNote("Copy did not work on this phone. Use Share instead.");
    }
  }

  async function removeContact() {
    if (!contact) return;
    await channel.removeContact(contact.id);
    go("list", null);
    setNote("Removed from this phone. Messages to them were dropped.");
  }

  const trust = trustState(contact);
  const reach = reachState(contact);
  const ping = contact?.lastPing;

  return (
    <View style={styles.screen}>
      {header}
      <View style={styles.top}>
        {header ? <View /> : <Text style={styles.title}>People</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel="About this chat" onPress={() => setAbout((value) => !value)} style={styles.info}>
          <Ionicons name="information-circle-outline" size={22} color={colors.brass} />
        </Pressable>
      </View>
      {foreign ? <Quiet>{CLONE_MESSAGE}</Quiet> : null}
      {demo ? <Quiet>This web preview is a demo identity only.</Quiet> : null}
      {warning ? <Quiet live>{warning}</Quiet> : null}
      {online.problem ? <Quiet live>{`${online.problem.title} ${online.problem.body || ""}`}</Quiet> : null}
      {foreign ? (
        <Action label="Approve a new identity" onPress={async () => {
          const next = await approveFreshIdentity();
          if (!next?.ok) {
            setWarning(next?.reason || "A new identity was not made. Nothing changed.");
            return;
          }
          setMe(next.identity);
          setForeign(false);
          setWarning(next.warning || KEY_CHANGE_WARNING);
          restartOnline();
        }} />
      ) : null}
      {about ? <Quiet>{PEER_CHAT_PLAIN} Safety numbers check keys; they do not connect phones by themselves.</Quiet> : null}
      <View style={styles.row}>
        <Action label="Contacts" tone={view === "list" ? "brass" : "quiet"} onPress={() => go("list")} />
        <Action label="Pair" tone={view === "pair" ? "brass" : "quiet"} onPress={() => go("pair")} />
        {toolbar}
      </View>
      {note ? <Quiet live>{note}</Quiet> : null}

      {scanFor ? (
        <View style={styles.scanBox}>
          <QrScan onCode={onScanned} onCancel={() => setScanFor(null)} />
        </View>
      ) : view === "pair" ? (
        <ScrollView contentContainerStyle={styles.pair} keyboardShouldPersistTaps="handled">
          <Text style={styles.step}>1 · Your code</Text>
          <Quiet>Let them scan this, or send them the code. It holds only your public keys, never a secret.</Quiet>
          {cells.length ? (
            <View accessibilityLabel="Your pairing code as a QR code" style={styles.qr}>
              {cells.map((row, y) => (
                <View key={y} style={styles.qrRow}>
                  {row.map((on, x) => <View key={x} style={[styles.cell, on && styles.cellOn]} />)}
                </View>
              ))}
            </View>
          ) : <Quiet>Your key is not ready yet, so there is no code to show.</Quiet>}
          {myCode ? <Text selectable accessibilityLabel="Your pairing code" style={styles.code}>{codeLines(myCode).join("\n")}</Text> : null}
          <View style={styles.row}>
            <Action label="Copy code" tone="quiet" onPress={copyCode} disabled={!myCode} />
            <Action label="Share code" tone="quiet" onPress={shareCode} disabled={!myCode} />
          </View>
          <Text style={styles.step}>2 · Add them</Text>
          <TextInput accessibilityLabel="Their name" value={name} onChangeText={setName} placeholder="Their name" placeholderTextColor={colors.muted} style={styles.input} />
          <Action label="Scan their code in person" onPress={() => { if (!name.trim()) { setNote("Add their name first, then scan."); return; } setNote(""); setScanFor("add"); }} disabled={!channel} accessibilityHint="Opens the camera only while you scan" />
          <TextInput accessibilityLabel="Their pairing code" value={code} onChangeText={setCode} placeholder="Or paste their code (YEHSA1-…)" placeholderTextColor={colors.muted} style={[styles.input, styles.multi]} multiline autoCapitalize="none" autoCorrect={false} />
          <Action label="Add from pasted code" tone="quiet" onPress={() => addFrom(code)} disabled={!channel || !code.trim()} />
          <Text style={styles.step}>3 · Both phones</Text>
          <Quiet>Each phone adds the other. Then turn on Online on both, open the contact, and tap Test link. A safety number alone does not connect two phones.</Quiet>
        </ScrollView>
      ) : view === "list" ? (
        <ScrollView contentContainerStyle={styles.pair}>
          <View style={styles.onlineRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.personName}>Online</Text>
              <StatusPill label={link.label} tone={tone(link.key)} />
            </View>
            <Switch accessibilityLabel="Online messages" value={enabled} onValueChange={toggleOnline} disabled={!channel} />
          </View>
          {link.next ? <Quiet>{link.next}</Quiet> : null}
          <Quiet>Nearby phone-to-phone Bluetooth chat is not in this build: Yehsa phones do not advertise yet, so two phones cannot find each other by radio. Messages go over Online.</Quiet>
          {contacts.length === 0 ? <Quiet>No one paired yet. Tap Pair to show your code and add theirs.</Quiet> : null}
          {contacts.map((item) => {
            const t = trustState(item);
            return (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}, ${t.label}`} onPress={() => go("chat", item.id)} style={styles.person}>
                <Ionicons name={t.key === "verified" ? "shield-checkmark" : "lock-closed"} size={16} color={colors.brass} />
                <Text style={styles.personName}>{item.name}</Text>
                <StatusPill label={t.label} tone={tone(t.key)} />
                <Quiet>{item.lastHeard ? `Heard ${when(item.lastHeard)}` : "Not heard from yet"}</Quiet>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : contact ? (
        <View style={styles.chat}>
          <ScrollView contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
            <View style={styles.row}>
              <Text style={styles.personName}>{contact.name}</Text>
              <StatusPill label={trust.label} tone={tone(trust.key)} />
              <StatusPill label={reach.label} tone={tone(reach.key)} />
            </View>
            {trust.next ? <Quiet>{trust.next}</Quiet> : null}
            <Text style={styles.label}>Safety number for you two (same on both phones)</Text>
            <Text accessibilityLabel="Safety number" selectable style={styles.number}>{contact.safety || (me ? sharedSafetyNumber(publicCard(me), contact) : "")}</Text>
            {trust.key !== "verified" ? (
              <>
                <TextInput accessibilityLabel="The number their phone shows" value={typedNumber} onChangeText={setTypedNumber} placeholder="Type the number their phone shows" placeholderTextColor={colors.muted} keyboardType="number-pad" style={styles.input} />
                <View style={styles.row}>
                  <Action label="Check the number" onPress={checkNumber} disabled={!typedNumber.trim()} />
                  <Action label="Scan their code to verify" tone="quiet" onPress={() => setScanFor("verify")} />
                </View>
              </>
            ) : null}
            {reach.next ? <Quiet>{reach.next}</Quiet> : null}
            <View style={styles.row}>
              <Action label="Test link" tone="quiet" onPress={testLink} disabled={!enabled} />
              {!enabled ? <Action label="Turn on Online" tone="quiet" onPress={() => toggleOnline(true)} /> : null}
            </View>
            {ping ? <Quiet>{`Last test ${when(ping.at)}: ${ping.status === "delivered" ? "answered by their phone" : ping.status === "sent" ? "sent, no answer yet" : "held on this phone"}`}</Quiet> : null}
            {(contact.messages || []).map((message) => {
              const d = deliveryState(message);
              return (
                <View key={message.id} style={[styles.bubble, message.mine && styles.mine]}>
                  <Text style={styles.body}>{message.text}</Text>
                  <Text style={styles.meta}>{message.mine ? d.label : `Received ${when(message.ts)}`}</Text>
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.composer}>
            <TextInput accessibilityLabel="Peer message" value={draft} onChangeText={setDraft} placeholder={enabled ? "Message" : "Turn on Online to send"} placeholderTextColor={colors.muted} style={styles.input} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={() => send(draft)} disabled={!draft.trim()} style={[styles.send, !draft.trim() && { opacity: 0.5 }]}>
              <Ionicons name="send" size={18} color={colors.bg} />
            </Pressable>
          </View>
          <View style={styles.row}>
            <Action label="SOS" tone="clay" onPress={sos} disabled={!enabled} />
            <Action label={sosPlace ? "Location on for SOS" : "Location off for SOS"} tone="quiet" onPress={() => setSosPlace((value) => !value)} />
            <Action label="Delete chat" tone="clay" onPress={() => channel.deleteThread(contact.id).then(() => setNote("This chat was deleted on this phone."))} />
            <Action label={confirmRemove ? "Tap again to remove" : "Remove contact"} tone="clay" onPress={() => (confirmRemove ? removeContact() : setConfirmRemove(true))} />
          </View>
          <Quiet>{sosPlace ? "SOS adds your held location, if Map holds one." : "SOS does not include your location."}</Quiet>
        </View>
      ) : (
        <Quiet>That contact is no longer on this phone.</Quiet>
      )}
    </View>
  );
}

const styles = themedStyles((colors) => ({
  screen: { flex: 1, paddingTop: 12, paddingHorizontal: 16, gap: 8 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.ink, fontSize: 28, fontWeight: "600" },
  info: { padding: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  pair: { gap: 8, paddingBottom: 160 },
  step: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 8 },
  label: { color: colors.muted, fontSize: 13 },
  chat: { flex: 1, gap: 8 },
  person: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  personName: { color: colors.ink, fontSize: 16, fontWeight: "600" },
  onlineRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  thread: { gap: 8, paddingVertical: 8 },
  bubble: { alignSelf: "flex-start", maxWidth: "80%", backgroundColor: colors.yehsaBubble, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { alignSelf: "flex-end", backgroundColor: colors.youBubble },
  body: { color: colors.ink, fontSize: 16 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, minHeight: 48, color: colors.ink, backgroundColor: colors.field, borderRadius: 22, paddingHorizontal: 14 },
  multi: { minHeight: 72, borderRadius: 14, paddingVertical: 10 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brass, alignItems: "center", justifyContent: "center" },
  number: { color: colors.brass, fontSize: 20, letterSpacing: 1, lineHeight: 28 },
  code: { color: colors.muted, fontSize: 13, fontFamily: "monospace" },
  scanBox: { flex: 1, minHeight: 320 },
  qr: { alignSelf: "flex-start", backgroundColor: "#ffffff", padding: 20 },
  qrRow: { flexDirection: "row" },
  cell: { width: 5, height: 5, backgroundColor: "#ffffff" },
  cellOn: { backgroundColor: "#000000" }
}));
