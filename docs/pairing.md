# Pairing two phones (R15)

## What was wrong

Step by step, on the R14 build (067ff52):

| Step | Result | Evidence |
|---|---|---|
| 1. Key generation | Pass | One X25519 + Ed25519 identity per phone in SecureStore (`symbolic/identity_keys.js`, `test_identity_keys.mjs`). |
| 2. Code shown in People | Fail | People > Pair drew the card as a QR only. No text to copy or share. The text code was only inside Hunt party > Add someone. |
| 3. Code format | Weak | `{"boxPublic","signPublic"}` JSON. No check digits, so a typo or a cut-off paste was not caught. |
| 4. Code contents | Keys only | Two public keys. No transport address, endpoint, nonce or expiry. Online needs none (relay tags come from the two keys). Bluetooth would need the other phone to advertise, which no Yehsa phone does. |
| 5. Reading the code on the other phone | Fail in People | No QR scanner anywhere in the app, and no paste field in People. Hunt party could read a pasted JSON card. |
| 6. Safety number | Fail in People | People showed `safetyNumber(me, practice)`, where "practice" is a key made on the same phone. Each phone showed a different number. "Trust this number" compared the typed number with the phone's own number, so typing the other phone's number never matched. Settings showed a third number (box key only, old scheme). Hunt party's number was right (v2, the same on both phones). |
| 7. Trust storage | Fail in People | One React flag, not per contact, lost on restart. Hunt party saved trust sealed. |
| 8. Two-way trust | Missing | Nothing showed whether the other phone had added you. |
| 9. Discovery and connect | Fail | Bluetooth: `react-native-ble-plx` is central only. Yehsa never advertises its service, so two Yehsa phones never see each other. The Online relay channel (`symbolic/online/channel.js`, tested) was never started by any screen (`startOnline` had no caller). |
| 10. Delivery | Fail | People "Send" sealed to the local practice key and marked it "delivered" at once; nothing left the phone. Hunt party updates were queued as Bluetooth chunks with no receiver on another phone. SOS with location used a fixed 45.1, -69.2. In the channel, a contact added later only looked back about 2 hours, so earlier messages were never fetched. |

## What it does now

1. People > Pair shows your code as a QR and as text (`YEHSA1-…-xxxxxx`, public keys plus 6 check digits). Copy code and Share code buttons.
2. Add them by **Scan their code in person** (camera opens only then; this marks them verified) or by pasting their code.
3. Each contact shows the safety number for the pair. It is the same on both phones. Type the number their phone shows, or scan their code, to verify. A mismatch says why (your own fingerprint, their fingerprint, too short, or a real mismatch: pair in person).
4. Contacts, trust, ratchet sessions and messages live in the sealed Online store and survive restarts.
5. **Online** switch in People. It is off by default. Off means no socket opens. The status shows relays connected or what to do.
6. Messages show **Held on this phone**, **Sent, not yet delivered** (a relay took it), or **Delivered** (their phone opened it and answered). **Test link** sends a link test that shows "answered" only when their phone replies.
7. Hunt party members are copied into People once (the roster is kept). Add verified People contacts to the party. Timed sharing sends recent GPS positions to selected contacts. Open Map → Hunt → Party to inspect each report and its age.
8. A new key on this phone (reset or backup import) keeps contacts but clears their sessions and makes each one re-verify.

## Nearby (Bluetooth phone to phone), Disappearing, Practice (R15b, approved by Dana)

- **Nearby** switch in People (also a Nearby button in each chat). It is off by default. Turning it on asks for Android "Nearby devices"; on Android 11 and older it asks for location, because those versions require it for Bluetooth scans. Yehsa never reads a location from a scan.
- With Nearby on, the native module `modules/yehsa-ble-peer` does two things:
  - It advertises only the Yehsa service UUID: no name, no key, no identity.
  - It hosts one write-only "frame" characteristic.
- To send, it scans about 6 s for that service only, connects to up to 4 Yehsa phones, writes the frames, and disconnects. It does not read, bond, or open classic sockets.
- The frames are the same sealed Online event (double ratchet, rotating tag, throwaway signature). A phone that is not the recipient cannot open it or tell who it is for. A flood guard drops more than 600 frames per minute from one phone.
- Nearby carries messages only for contacts this phone has verified. An unverified contact stays held, and the screen says why.
- "Sent nearby" means a Yehsa phone in range took every frame. **Delivered** still needs the recipient's sealed acknowledgement. Held messages are retried every 30 s while Nearby is on. Online relays still work alongside Nearby, and duplicates are dropped by event id.
- **Disappearing** cycles Off / 5 min / 1 h / 1 day / 1 week per chat. The sender's timer goes inside the sealed message. Both phones delete their copy when it runs out, including from the saved store. A message whose timer runs out before it is sent or received is never shown. Honest limit: a changed or copied app on the other phone could keep it; Yehsa cannot force deletion there.
- **Practice contact** is back. It uses the same stored practice key and thread, so nothing was reset. It is labelled "Local practice", and its messages say "Practice: stayed on this phone". It never sends and is never counted as delivered.
- **Hunt key**: the Hunt sealing key is no longer written to AsyncStorage when the secure store fails.
  - A secure-store read error no longer makes a new key, so saved data can't be orphaned.
  - An older build's AsyncStorage key is moved into the secure store and read back; only then is the plain copy removed.
  - Items that only the old key opens are re-sealed.
  - A sealed item no key opens is kept aside (`yehsa.hunt.<name>.unopened.v1`), never deleted.

## Two-phone test (needs Dana's two phones)

Use phones A and B, both on this build, both with internet (Wi-Fi or data).

1. On both: open People and tap Pair. Each phone shows a QR and a `YEHSA1-` code.
2. On A: type B's name, tap **Scan their code in person**, allow the camera, and point it at B's QR. A opens B's contact marked **Verified**.
3. On B: type A's name and tap **Scan their code in person** on A's QR. Or paste A's code (sent by Share) and tap **Add from pasted code**.
4. On both: open the contact. The safety numbers on the two phones must be identical. If B pasted: type A's number into B and tap **Check the number**. B should show **Verified**.
5. On both: go back to Contacts and turn on **Online**. Within about 10 s the pill should read "Online: N of 3 relays connected".
6. On A: open B and tap **Test link**. Within about 30 s A should show "Last test …: answered by their phone", and B's contact should read "Two-way link confirmed".
7. On A: send "test 1". A shows Sent, then **Delivered**. B shows the message.
8. On B: reply "test 2". Check the same on A.
9. Force-close both apps and reopen them. Contacts are still **Verified**, the messages are still there, and Online is still on. Send "test 3" both ways.
10. Turn on airplane mode on B, then send "test 4" from A. A shows Sent, not Delivered. Turn airplane mode off on B and open People. "test 4" arrives and A flips to **Delivered**.
11. Negative test: on A, type a wrong number into an unverified contact. It must say the numbers do not match, and the contact must stay **Not verified**.
12. Hunt party — verify both ways and add each other to the roster. With fresh Map GPS on A, start a timed session for B. Check A’s numbered pin on B in Hunt and tap to focus. Stop A and confirm removal upon receipt. Repeat the [three-phone and disconnection checks](PHONE_HANDOFF.md).

### Nearby and Disappearing (two phones, Bluetooth, no internet)

13. On both: pair and verify each other as in steps 1-4. Turn **Online off** and turn on airplane mode on both, then turn Bluetooth back on (airplane mode keeps Wi-Fi and data off).
14. On both: People > turn on **Nearby (Bluetooth)**. Allow "Nearby devices" when asked. The pill should read "Nearby is on".
15. Keep the phones within about 5 m with both screens on. On A, open B and send "bt 1". Within about 15 s A shows "Sent nearby", then **Delivered · over Nearby**, and B shows the message.
16. On B, reply "bt 2". Check the same on A.
17. On A, tap **Test link**. It should say "answered by their phone".
18. Walk B out of range (about 30 m or more, or another room behind walls), then send "bt 3" from A. A shows "Held" and the Nearby line says no phone is in range. Walk back. Within about 30-60 s it goes out and shows Delivered.
19. Negative test: add a third contact you have **not** verified. Send to them with only Nearby on. It must stay Held, and the screen must say Nearby only carries messages to verified contacts.
20. Disappearing: in A's chat with B, tap **Disappearing** until it reads 5 min, then send "vanish". Both phones show "disappears in 5 min". After 5-6 minutes the message is gone on both phones, and still gone after force-closing and reopening both apps.
21. Turn Nearby off on B. On A, send again: it must stay Held. On B, Android's Bluetooth settings or a BLE scanner app should no longer list a Yehsa advertisement.
22. Practice: open **Practice contact** and send a message. It shows "Practice: stayed on this phone", never Sent or Delivered. B receives nothing.
23. Android 11 or older phone (if available): turning on Nearby asks for location. Deny it: Nearby says it needs the permission and what to do.
