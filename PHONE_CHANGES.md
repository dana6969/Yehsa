# Yehsa phone changes

## Ask next

After asking “How do I use a compass?”, look below the answer for “What is magnetic declination?” Tap to ask it. Ignoring the button does nothing. Suggestions use the current question and reply only. The rules in `symbolic/next_question.js` cover carrying water, clear stream water and compass use. They do not build a profile or learn habits.

## Fixes and review notes

- **Water safety** — A question about drinking clear stream water used to retrieve bottle advice. The shared check in `symbolic/safety.js` now explains why clarity cannot establish safety. This is a targeted wording rule. Other questions can still retrieve unrelated notes.
- **Stale answers and speech** — In `src/phone/YehsaApp.js`, editing a question or leaving Ask invalidates pending answers and microphone callbacks. New submissions and listening sessions clear the earlier answer so its suggestion cannot follow the new question.
- **Location consent** — In `symbolic/position_adapter.js`, a delayed reading is ignored if the position state has changed since the request. This covers unlocking and revoking then restoring consent.

## Check on a phone

Try the compass example, then ask “Does clear stream water always mean safe drinking water?” Confirm the warning appears first. Edit the question and check that the suggestion disappears. Switch tabs while listening and check for late transcripts. Unlock while a location request is pending and verify the old reading does not restore the lock.

Automated coverage is in `test_phone_shell.mjs`. Run `node test_phone_shell.mjs` from the repository root. These tests exercise the logic and inspect the shell source. They do not simulate a physical phone.
