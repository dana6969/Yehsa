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
7. Hunt party members are copied into People once (the roster is kept). Party can add People contacts. Live updates also go over Online to verified contacts, and the last spot received shows under the member.
8. A new key on this phone (reset or backup import) keeps contacts but clears their sessions and makes each one re-verify.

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
12. Hunt party: on both, verify each other, hold a position in Map, and start a session on A with B picked. Within about 2 minutes B's party card under A shows "Their last spot: …".

Bluetooth phone-to-phone is not part of this test. This build cannot do it (see step 9 above).
