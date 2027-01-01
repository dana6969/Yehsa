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
//
// R15b: Nearby (Bluetooth phone to phone, off until turned on) carries the same sealed messages to
// verified contacts with no internet. Disappearing sets a timer inside the sealed message and both
// phones delete their copy. The Practice contact is back, clearly local: it never leaves the phone
// and is never shown as delivered.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "qrcode";
import * as Clipboard from "expo-clipboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PEER_CHAT_PLAIN, generateIdentity, openDirect, publicCard, sealDirect, sweepExpired } from "../../symbolic/peer_chat.js";
import { safetyNumber as sharedSafetyNumber } from "../../symbolic/online/safety.js";
import { DISAPPEAR_OPTIONS_MS, TEXT as ONLINE_TEXT } from "../../symbolic/online/channel.js";
import { nearbyState } from "../../symbolic/online/nearby.js";
import { codeLines, deliveryState, explainMismatch, linkState, pairingCode, parsePairingCode, reachState, trustState } from "../../symbolic/online/pairing.js";
import { CLONE_MESSAGE, KEY_CHANGE_WARNING } from "../../symbolic/peer_vault.js";
import { approveFreshIdentity, loadOrCreateIdentity, loadPeerHistory, savePeerHistory } from "./mesh_keys.js";
import { restartOnline, setNearbyEnabled, setOnlineEnabled, useOnline } from "./online_link.js";
import { getHunt } from "./hunt_state.js";
import QrScan from "./QrScan.js";
import { Action, Quiet, StatusPill, colors, themedStyles, useDisplay } from "./ui.js";
import { COMPARTMENTS, chatPreview, confirmCopy, conversationLayout, threadScrollState } from "../../symbolic/connect_view.js";

const PARTY_IMPORTED = "yehsa.people.partyImported.v1";
const DISAPPEAR_KEY = "yehsa.people.disappear.v1";
const PRACTICE_ID = "practice";

function timerLabel(ms) {
  if (!ms) return "Off";
  if (ms < 60 * 60 * 1000) return `${Math.round(ms / 60000)} min`;
  if (ms < 24 * 60 * 60 * 1000) return `${Math.round(ms / 3600000)} h`;
  if (ms < 7 * 24 * 60 * 60 * 1000) return "1 day";
  return "1 week";
}

function leftLabel(expireAt) {
  const left = expireAt - Date.now();
  if (left <= 0) return "disappearing now";
  const minutes = Math.ceil(left / 60000);
  if (minutes < 60) return `disappears in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `disappears in ${hours} h` : `disappears in ${Math.round(hours / 24)} days`;
}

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

function listHelp(compartment) {
  if (compartment === "contacts") return "Tap Pair to show your code or enter theirs.";
  if (compartment === "chats") return "Open a chat to check delivery status.";
  if (compartment === "groups") return "A hunt party is people you already verified. Updates go out sealed, once a minute, only while Yehsa is open.";
  return "Diagnostics show stage, outcome, and timing only. Message text, keys, and names are not written here.";
}

function ChatHead({ name, status, onBack, onSettings, onInfo, onSos, sosDisabled }) {
  const display = useDisplay();
  return (
    <View style={styles.chatHead}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconBtn}>
        <Ionicons name="chevron-back" size={22} color={colors.ink} />
      </Pressable>
      <View style={styles.chatName}>
        <Text numberOfLines={2} style={[styles.personName, { fontSize: display.size(16) }]}>{name}</Text>
        <Text numberOfLines={2} style={styles.meta}>{status}</Text>
      </View>
      {onInfo ? (
        <Pressable accessibilityRole="button" accessibilityLabel="About this chat" onPress={onInfo} style={styles.iconBtn}>
          <Ionicons name="information-circle-outline" size={22} color={colors.brass} />
        </Pressable>
      ) : null}
      {onSettings ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Contact settings" onPress={onSettings} style={styles.iconBtn}>
          <Ionicons name="settings-outline" size={22} color={colors.ink} />
        </Pressable>
      ) : null}
      {onSos ? (
        <Pressable accessibilityRole="button" accessibilityLabel="SOS" accessibilityHint="Sends SOS to this contact. Nothing is called." onPress={onSos} disabled={sosDisabled} style={[styles.sosBtn, sosDisabled && { opacity: 0.5 }]}>
          <Text style={styles.sosBtnText}>SOS</Text>
        </Pressable>
      ) : null}
    </View>
  );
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

export default function PeerChat({ includeLocation = false, fix = null, header = null, onView, toolbar = null, viewRequest = null, onOpenParty = null }) {
  const online = useOnline();
  const channel = online.channel;
  const display = useDisplay();
  const layout = conversationLayout();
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
  const [practice, setPractice] = useState(null);
  const [practiceMessages, setPracticeMessages] = useState([]);
  const [practicePeers, setPracticePeers] = useState({});
  const [practiceReady, setPracticeReady] = useState(false);
  const [timers, setTimers] = useState({});
  const [, setClock] = useState(0);
  const [compartment, setCompartment] = useState("chats");
  const [menu, setMenu] = useState(false);
  const threadRef = useRef(null);
  const offsets = useRef({});
  const drafts = useRef({});
  const [atLatest, setAtLatest] = useState(true);
  const activeThread = useRef(null);
  const sending = useRef(new Set());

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

  // Practice contact: the stored practice key and thread come back as they were (nothing reset).
  useEffect(() => {
    let live = true;
    loadPeerHistory().then((history) => {
      if (!live) return;
      setPractice(history?.practice?.boxSecret ? history.practice : generateIdentity());
      setPracticeMessages(history?.messages || []);
      setPracticePeers(history?.peers || {});
      setPracticeReady(true);
    }).catch(() => {
      if (live) setPracticeReady(false);
    });
    AsyncStorage.getItem(DISAPPEAR_KEY).then((raw) => {
      if (live && raw) setTimers(JSON.parse(raw) || {});
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!practiceReady || !practice) return;
    savePeerHistory({ messages: sweepExpired(practiceMessages, Date.now()), peers: practicePeers, practice }).catch(() => {});
  }, [practiceReady, practiceMessages, practice]);

  useEffect(() => {
    if (!channel) return;
    channel.sweepExpired().catch(() => {});
    importPartyOnce(channel).then((added) => {
      if (added) setNote(`${added} Hunt party contact${added === 1 ? "" : "s"} now also show here.`);
    });
  }, [channel]);

  useEffect(() => {
    onView?.(view);
  }, [view]);

  // Redraw every 30 s only while a disappearing message is on this phone, so it leaves the screen
  // on time; otherwise no timer re-renders People in the background (R16.1).
  const hasExpiring = practiceMessages.some((m) => m.expireAt)
    || Object.values(online.state?.contacts || {}).some((c) => (c.messages || []).some((m) => m.expireAt));
  useEffect(() => {
    if (!hasExpiring) return undefined;
    const tick = setInterval(() => setClock((n) => n + 1), 30 * 1000);
    return () => clearInterval(tick);
  }, [hasExpiring]);

  const myCode = useMemo(() => (me ? pairingCode(me) : ""), [me]);
  const cells = useMemo(() => (myCode ? qrCells(myCode) : []), [myCode]);
  const isPractice = openId === PRACTICE_ID;
  const contact = openId && !isPractice ? online.state?.contacts?.[openId] : null;
  const enabled = online.state?.enabled === true;
  const near = online.nearby || {};
  const nearOn = near.on === true;
  const nearRunning = nearOn && near.running === true;
  const canSend = enabled || nearRunning;
  const nearInfo = nearbyState({ supported: near.supported !== false, on: nearOn, running: near.running === true, reason: near.reason, last: near.last });
  const timer = openId ? timers[openId] || 0 : 0;
  const link = linkState({ enabled, connected: online.link?.connected, open: online.link?.open, total: online.link?.total, held: online.state?.outbox?.length || 0, everConnected: online.everConnected });

  function go(next, id = null) {
    setNote("");
    setTypedNumber("");
    setConfirmRemove(false);
    setScanFor(null);
    setMenu(false);
    if (view === "chat" && openId) drafts.current[openId] = draft;
    if (id !== null) {
      setOpenId(id);
      setDraft(drafts.current[id] || "");
      setAtLatest(offsets.current[id]?.atEnd !== false);
    }
    activeThread.current = next === "chat" ? (id || openId) : null;
    setView(next);
  }

  function askConfirm(kind, onYes) {
    const copy = confirmCopy(kind);
    if (!copy) return;
    Alert.alert(copy.title, copy.body, [
      { text: "Cancel", style: "cancel" },
      { text: copy.confirm, style: "destructive", onPress: onYes }
    ]);
  }

  // Settings > Connectivity opens People on the contact list (Online, Nearby) or on Pair.
  useEffect(() => {
    if (viewRequest?.view === "connection") { setCompartment("connection"); go("list"); return; }
    if (viewRequest?.view === "list") setCompartment("chats");
    if (viewRequest?.view === "list" || viewRequest?.view === "pair") go(viewRequest.view);
  }, [viewRequest?.id]);

  async function toggleNearby(value) {
    const done = await setNearbyEnabled(value);
    if (value && !done.ok) setNote(done.reason || "Nearby did not start.");
    else if (value) setNote("Nearby is on. This phone can now be found by other Yehsa phones with Nearby on, and it carries messages to verified contacts in Bluetooth range.");
  }

  function cycleTimer() {
    const options = [0, ...DISAPPEAR_OPTIONS_MS];
    const next = options[(options.indexOf(timer) + 1) % options.length];
    const all = { ...timers, [openId]: next };
    if (!next) delete all[openId];
    setTimers(all);
    AsyncStorage.setItem(DISAPPEAR_KEY, JSON.stringify(all)).catch(() => {});
    setNote(next ? `New messages disappear after ${timerLabel(next)} on both phones. ${ONLINE_TEXT.disappearing}` : "New messages are kept.");
  }

  function sendPractice(text) {
    if (!me || !practice || !text.trim()) return;
    const envelope = sealDirect(me, publicCard(practice), text.trim(), {
      expireAt: timer ? Date.now() + timer : null
    });
    const opened = openDirect(practice, envelope);
    setPracticeMessages((current) => [...sweepExpired(current, Date.now()), {
      id: envelope.id,
      peerId: PRACTICE_ID,
      mine: true,
      text: opened.ok ? opened.text : "Could not open.",
      status: "practice",
      expireAt: envelope.expireAt
    }]);
    setDraft("");
    setNote("Practice only: sealed and opened on this phone. It was not sent anywhere.");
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
    if (isPractice) {
      sendPractice(text);
      return;
    }
    if (!contact || !channel || !text.trim() || sending.current.has(contact.id)) return;
    const id = contact.id;
    sending.current.add(id);
    let result;
    try { result = await channel.send(id, text, { expireInMs: timer || null }); }
    catch { result = { ok: false, reason: "The message could not be saved. Your draft is kept; try again." }; }
    finally { sending.current.delete(id); }
    if (activeThread.current !== id) {
      if (result.ok && drafts.current[id] === text) drafts.current[id] = "";
      return;
    }
    if (!result.ok) {
      setNote(result.reason);
      return;
    }
    setDraft((current) => current === text ? "" : current);
    offsets.current[id] = { y: 0, atEnd: true };
    setAtLatest(true);
    jumpLatest();
    if (result.status !== "held") {
      setNote("");
      return;
    }
    if (nearRunning && !enabled && !contact.verified) setNote("Nearby only carries messages to verified contacts. Verify them (safety number or scan), or turn on Online. The message is held.");
    else if (nearRunning) setNote(nearInfo.next || "No Yehsa phone took it yet. It stays held and is retried every 30 seconds.");
    else setNote(online.link?.connected ? "No relay took it yet. It stays held and goes out on its own." : link.next);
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
    else setNote(result.status === "sent" ? "Test sent. It shows answered when their phone opens it (they need Online or Nearby on, and you in their People)." : nearRunning ? (nearInfo.next || "No Yehsa phone in range took it yet. It is retried every 30 seconds.") : link.next);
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

  function onThreadScroll(event) {
    if (!openId) return;
    const snapshot = threadScrollState(event.nativeEvent);
    offsets.current[openId] = snapshot;
    setAtLatest(snapshot.atEnd);
  }

  function jumpLatest() {
    if (openId) offsets.current[openId] = { y: 0, atEnd: true };
    setAtLatest(true);
    requestAnimationFrame(() => threadRef.current?.scrollToEnd?.({ animated: false }));
  }
  function restoreThread() {
    const stored = offsets.current[openId];
    if (!stored || stored.atEnd) threadRef.current?.scrollToEnd?.({ animated: false });
    else threadRef.current?.scrollTo?.({ y: stored.y, animated: false });
  }
  function onThreadContent() {
    if (offsets.current[openId]?.atEnd !== false) restoreThread();
  }

  useEffect(() => {
    if (view !== "chat" || !openId || menu) return undefined;
    activeThread.current = openId;
    const frame = requestAnimationFrame(restoreThread);
    const sub = AppState.addEventListener?.("change", (next) => {
      if (next === "active") restoreThread();
    });
    return () => {
      cancelAnimationFrame(frame);
      sub?.remove?.();
    };
  }, [view, openId, menu]);

  useEffect(() => {
    if (view !== "chat" || !channel || !contact || isPractice) return undefined;
    const ids = (contact.messages || []).filter((message) => !message.mine).map((message) => message.id);
    if (!ids.length) return undefined;
    channel.markRead(contact.id, ids).catch(() => {});
    return undefined;
  }, [view, channel, contact?.id, contact?.messages?.length, isPractice]);

  const trust = trustState(contact);
  const reach = reachState(contact);
  const ping = contact?.lastPing;

  const inChat = view === "chat";
  return (
    <View style={[styles.screen, inChat && styles.threadScreen]}>
      {inChat ? null : header}
      {inChat ? null : (
      <View style={styles.top}>
        {header ? <View /> : <Text style={styles.title}>People</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel="About this chat" onPress={() => setAbout((value) => !value)} style={styles.info}>
          <Ionicons name="information-circle-outline" size={22} color={colors.brass} />
        </Pressable>
      </View>
      )}
      {inChat ? null : foreign ? <Quiet>{CLONE_MESSAGE}</Quiet> : null}
      {inChat ? null : demo ? <Quiet>This web preview is a demo identity only.</Quiet> : null}
      {inChat ? null : warning ? <Quiet live>{warning}</Quiet> : null}
      {inChat ? null : online.problem ? <Quiet live>{`${online.problem.title} ${online.problem.body || ""}`}</Quiet> : null}
      {inChat ? null : foreign ? (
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
      {inChat ? null : about ? <Quiet>{`${listHelp(compartment)} ${PEER_CHAT_PLAIN} Safety numbers check keys; they do not connect phones by themselves.`}</Quiet> : null}
      {inChat ? null : (
        <View style={styles.row}>
          {COMPARTMENTS.map((item) => (
            <Action key={item.id} label={item.label} tone={view === "list" && compartment === item.id ? "brass" : "quiet"} onPress={() => { setCompartment(item.id); setView("list"); setMenu(false); }} />
          ))}
        </View>
      )}
      {note ? <Quiet live>{note}</Quiet> : null}

      {scanFor ? (
        <View style={styles.scanBox}>
          <QrScan onCode={onScanned} onCancel={() => setScanFor(null)} />
        </View>
      ) : view === "pair" ? (
        <ScrollView contentContainerStyle={styles.pair} keyboardShouldPersistTaps="handled">
          <Text style={styles.step}>1 · Your code</Text>
          {about ? <Quiet>Let them scan this, or send them the code. It holds only your public keys, never a secret.</Quiet> : null}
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
          {about ? <Quiet>Each phone adds the other. Then turn on Online on both, open the contact, and tap Test link. A safety number alone does not connect two phones.</Quiet> : null}
        </ScrollView>
      ) : view === "list" && compartment === "connection" ? (
        <ScrollView contentContainerStyle={styles.pair}>
          <View style={styles.onlineRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.personName}>Online</Text>
              <StatusPill label={link.label} tone={tone(link.key)} />
            </View>
            <Switch accessibilityLabel="Online messages" value={enabled} onValueChange={toggleOnline} disabled={!channel} />
          </View>
          {link.next ? <Quiet>{link.next}</Quiet> : null}
          <View style={styles.onlineRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.personName}>Nearby (Bluetooth)</Text>
              <StatusPill label={nearInfo.label} tone={nearInfo.key === "up" ? "good" : nearInfo.key === "off" ? undefined : "warn"} />
            </View>
            <Switch accessibilityLabel="Nearby Bluetooth messages" value={nearOn} onValueChange={toggleNearby} disabled={near.supported === false} />
          </View>
          {nearInfo.next ? <Quiet>{nearInfo.next}</Quiet> : null}
          {toolbar}
          <Text style={styles.step}>Connection diagnostics</Text>
          {((channel && channel.diagnostics && channel.diagnostics()) || []).length === 0 ? <Quiet>Nothing has moved yet this session.</Quiet> : null}
          {((channel && channel.diagnostics && channel.diagnostics()) || []).slice(-12).reverse().map((row, index) => (
            <Text key={`${row.at}-${index}`} style={styles.meta}>{`${row.stage} · ${row.outcome}${row.idHash ? ` · ${row.idHash}` : ""} · ${row.dt} ms`}</Text>
          ))}
        </ScrollView>
      ) : view === "list" && compartment === "groups" ? (
        <ScrollView contentContainerStyle={styles.pair}>
          <Text style={styles.step}>Hunt parties</Text>
          <Action label="Open hunt party" onPress={() => onOpenParty?.()} disabled={!onOpenParty} />
        </ScrollView>
      ) : view === "list" ? (
        <ScrollView contentContainerStyle={styles.pair}>
          {compartment === "contacts" ? <Action label="Pair" onPress={() => go("pair")} accessibilityHint="Show your code and add theirs." /> : null}
          {contacts.length === 0 && compartment === "contacts" ? <Quiet>No one paired yet.</Quiet> : null}
          {compartment === "chats" ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Practice contact, on this phone only" onPress={() => go("chat", PRACTICE_ID)} style={styles.person}>
              <Ionicons name="school-outline" size={16} color={colors.brass} />
              <Text style={styles.personName}>Practice contact</Text>
              <StatusPill label="Local practice" />
              <Quiet>On this phone only. Not another phone; nothing is sent.</Quiet>
            </Pressable>
          ) : null}
          {(compartment === "chats" ? [...contacts].sort((a, b) => (chatPreview(b).at || 0) - (chatPreview(a).at || 0)) : contacts).map((item) => {
            const t = trustState(item);
            const preview = chatPreview(item);
            const d = preview.mine ? deliveryState({ status: preview.status }) : null;
            return (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}, ${t.label}`} onPress={() => go("chat", item.id)} style={styles.person}>
                <Ionicons name={t.key === "verified" ? "shield-checkmark" : "lock-closed"} size={16} color={colors.brass} />
                <Text style={styles.personName}>{item.name}</Text>
                <StatusPill label={t.label} tone={tone(t.key)} />
                {compartment === "chats" && preview.preview ? <Quiet>{`${preview.mine ? "You: " : ""}${preview.preview}`}</Quiet> : <Quiet>{item.lastHeard ? `Heard ${when(item.lastHeard)}` : "Not heard from yet"}</Quiet>}
                {d ? <StatusPill label={d.label} tone={tone(d.key)} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : isPractice ? (
        <View style={[styles.chat, { flex: layout.history === "flex" ? 1 : undefined }]}>
          <ChatHead name="Practice contact" status="Local practice · on this phone" onBack={() => go("list")} onInfo={() => setAbout((value) => !value)} onSos={sos} sosDisabled={!practiceReady} />
          {about ? <Quiet>Try sealing and opening a message. Both keys are on this phone. Nothing is sent and nothing here is ever counted as delivered.</Quiet> : null}
          <ScrollView ref={threadRef} style={styles.history} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled" onScroll={onThreadScroll} onContentSizeChange={onThreadContent} onLayout={onThreadContent} scrollEventThrottle={32}>
            {sweepExpired(practiceMessages, Date.now()).filter((m) => m.peerId === PRACTICE_ID || !m.peerId).map((message) => (
              <View key={message.id} style={[styles.bubble, message.mine && styles.mine]}>
                <Text style={[styles.body, { fontSize: display.size(16) }]}>{message.text}</Text>
                <Text style={styles.meta}>{`Practice: stayed on this phone${message.expireAt ? ` · ${leftLabel(message.expireAt)}` : ""}`}</Text>
              </View>
            ))}
          </ScrollView>
          {!atLatest ? <Action label="Latest messages" tone="quiet" onPress={jumpLatest} /> : null}
          <View style={styles.composer}>
            <TextInput accessibilityLabel="Practice message" value={draft} onChangeText={setDraft} placeholder="Practice message" placeholderTextColor={colors.muted} multiline autoCorrect spellCheck style={[styles.input, styles.messageInput, { fontSize: display.size(16) }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="Seal and open on this phone" onPress={() => send(draft)} disabled={!draft.trim() || !practiceReady} style={[styles.send, (!draft.trim() || !practiceReady) && { opacity: 0.5 }]}>
              <Ionicons name="send" size={18} color={colors.bg} />
            </Pressable>
          </View>
          <View style={styles.row}>
            <Action label={`Disappearing: ${timerLabel(timer)}`} tone="quiet" onPress={cycleTimer} />
            <Action label="Delete practice chat" tone="clay" onPress={() => askConfirm("delete-thread", () => { setPracticeMessages([]); setNote("The practice chat was deleted."); })} />
          </View>
        </View>
      ) : contact ? (
        <View style={[styles.chat, { flex: layout.history === "flex" ? 1 : undefined }]}>
          <ChatHead
            name={contact.name}
            status={`${trust.label} · ${reach.label} · ${enabled ? (online.link?.connected ? "Online" : "Online, waiting") : nearRunning ? "Nearby" : "No link"}`}
            onBack={() => go("list")}
            onSettings={() => setMenu((value) => !value)}
            onSos={sos}
            sosDisabled={!canSend}
          />
          {menu ? (
            <ScrollView style={styles.history} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Safety number and identity verification</Text>
              <Text accessibilityLabel="Safety number" selectable style={styles.number}>{contact.safety || (me ? sharedSafetyNumber(publicCard(me), contact) : "")}</Text>
              {trust.key !== "verified" ? (
                <>
                  <TextInput accessibilityLabel="The number their phone shows" value={typedNumber} onChangeText={setTypedNumber} placeholder="Type the number their phone shows" placeholderTextColor={colors.muted} keyboardType="number-pad" style={styles.input} />
                  <View style={styles.row}>
                    <Action label="Check the number" onPress={checkNumber} disabled={!typedNumber.trim()} />
                    <Action label="Scan their code to verify" tone="quiet" onPress={() => setScanFor("verify")} />
                  </View>
                </>
              ) : <Quiet>Verified on this phone.</Quiet>}
              {trust.next ? <Quiet>{trust.next}</Quiet> : null}
              <Text style={styles.label}>Test link</Text>
              <Action label="Test link" tone="quiet" onPress={testLink} disabled={!canSend} />
              {ping ? <Quiet>{`Last test ${when(ping.at)}: ${ping.status === "delivered" ? "answered by their phone" : ping.status === "sent" ? "sent, no answer yet" : "held on this phone"}`}</Quiet> : null}
              <Text style={styles.label}>Nearby Bluetooth</Text>
              <Action label={nearOn ? "Nearby on" : "Nearby off"} tone={nearOn ? "brass" : "quiet"} onPress={() => toggleNearby(!nearOn)} accessibilityHint="Bluetooth phone to phone. Carries messages to verified contacts in range." />
              <Text style={styles.label}>Disappearing messages</Text>
              <Action label={`Disappearing: ${timerLabel(timer)}`} tone="quiet" onPress={cycleTimer} />
              <Text style={styles.label}>SOS location</Text>
              <Action label={sosPlace ? "Location on for SOS" : "Location off for SOS"} tone="quiet" onPress={() => (sosPlace ? setSosPlace(false) : askConfirm("sos-location", () => setSosPlace(true)))} />
              <Quiet>{sosPlace ? "SOS adds your held location, if Navigate holds one." : "SOS does not include your location."}</Quiet>
              <Text style={styles.label}>Connection diagnostics</Text>
              {((channel && channel.diagnostics && channel.diagnostics()) || []).slice(-8).reverse().map((row, index) => (
                <Text key={`${row.at}-${index}`} style={styles.meta}>{`${row.stage} · ${row.outcome}${row.idHash ? ` · ${row.idHash}` : ""} · ${row.dt} ms`}</Text>
              ))}
              <Action label="Delete conversation" tone="clay" onPress={() => askConfirm("delete-thread", () => channel.deleteThread(contact.id).then(() => setNote("This chat was deleted on this phone.")))} />
              <Action label="Remove contact" tone="clay" onPress={() => askConfirm("remove-contact", () => removeContact())} />
            </ScrollView>
          ) : (
            <ScrollView ref={threadRef} style={styles.history} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled" onScroll={onThreadScroll} onContentSizeChange={onThreadContent} onLayout={onThreadContent} scrollEventThrottle={32}>
              {(contact.messages || []).length === 0 ? <Quiet>{reach.next || "No messages yet."}</Quiet> : null}
              {(contact.messages || []).map((message) => {
                const d = deliveryState(message);
                return (
                  <View key={message.id} style={[styles.bubble, message.mine && styles.mine]}>
                    <Text style={[styles.body, { fontSize: display.size(16) }]}>{message.text}</Text>
                    <Text style={styles.meta}>{`${message.mine ? d.label : `Received ${when(message.ts)}`}${message.via ? ` · over ${message.via.replace("+", " and ").replace("nearby", "Nearby").replace("online", "Online")}` : ""}${message.expireAt ? ` · ${leftLabel(message.expireAt)}` : ""}`}</Text>
                  </View>
                );
              })}
            </ScrollView>
          )}
          {!menu && !atLatest ? <Action label="Latest messages" tone="quiet" onPress={jumpLatest} /> : null}
          <View style={styles.composer}>
            <TextInput accessibilityLabel="Peer message" value={draft} onChangeText={setDraft} placeholder={canSend ? "Message" : "Enable Online or Nearby"} placeholderTextColor={colors.muted} multiline autoCorrect spellCheck style={[styles.input, styles.messageInput, { fontSize: display.size(16) }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={() => send(draft)} disabled={!channel || !draft.trim()} style={[styles.send, (!channel || !draft.trim()) && { opacity: 0.5 }]}>
              <Ionicons name="send" size={18} color={colors.bg} />
            </Pressable>
          </View>
        </View>
      ) : (
        <Quiet>That contact is no longer on this phone.</Quiet>
      )}
    </View>
  );
}

const styles = themedStyles((colors) => ({
  // minHeight 0 lets the history shrink on a short screen instead of pushing the composer off.
  screen: { flex: 1, minHeight: 0, paddingTop: 12, paddingHorizontal: 16, gap: 8 },
  threadScreen: { flex: 1, minHeight: 0, paddingTop: 0 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.ink, fontSize: 28, fontWeight: "600" },
  info: { padding: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  pair: { gap: 8, paddingBottom: 160 },
  step: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 8 },
  label: { color: colors.muted, fontSize: 13 },
  chatHead: { flexWrap: "wrap", paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48 },
  chatName: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  iconBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  chat: { flex: 1, minHeight: 0, gap: 8 },
  history: { flex: 1, minHeight: 0 },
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
  messageInput: { maxHeight: 110, paddingVertical: 10, textAlignVertical: "center" },
  multi: { minHeight: 72, borderRadius: 14, paddingVertical: 10 },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brass, alignItems: "center", justifyContent: "center" },
  sosBtn: { minWidth: 48, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.sos, alignItems: "center", justifyContent: "center" },
  sosBtnText: { color: colors.sosInk, fontWeight: "800", fontSize: 14 },
  number: { color: colors.brass, fontSize: 20, letterSpacing: 1, lineHeight: 28 },
  code: { color: colors.muted, fontSize: 13, fontFamily: "monospace" },
  scanBox: { flex: 1, minHeight: 0 },
  qr: { alignSelf: "flex-start", backgroundColor: "#ffffff", padding: 20 },
  qrRow: { flexDirection: "row" },
  cell: { width: 5, height: 5, backgroundColor: "#ffffff" },
  cellOn: { backgroundColor: "#000000" }
}));
