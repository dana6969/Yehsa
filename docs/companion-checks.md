# Conversation and local context

Ask “I had a rough day at work”, then “Just listen”, then “They talked over me.” Switching to “What can I do?” asks for a practical step. The response rules cover 12 topics and a few kinds of follow-up detail. Unmatched questions continue through the existing Ask pipeline. These rules do not train a new model.

“What’s around me?” compares saved waypoints with the position currently held by the phone, which may be manually entered or stale. It reports straight-line distance and approximate direction relative to true north. It cannot confirm the path is safe, identify people or see the current scene. It does not request a new fix. Location replies stay visible in the chat but skip the conversational archive. The listening preference expires after 30 minutes of inactivity, changing topics or reloading. Ordinary conversation text still uses existing local memory.

## Check the changes

- Run `node eval/converse/run_dev.mjs` for the original 34 scenarios.
- Run `npm run test:companion` for the new companion checks and three earlier R19 fixes.
- Run `npm test` for the broader project suite with the full repository and dependencies.

The first 66 companion checks are development examples written before implementation. They include 12 situations with three interaction patterns each, 14 location cases, eight capability and support questions and eight multi-turn sequences. The before score counts a handoff to another tool as a miss because these checks require a direct answer from prepareTurn. Seven further tests exercise follow-ups, routing, location privacy, expiry and compatibility. These numbers measure specific expected behaviors, not general intelligence. The original scenarios overlap with the earlier R19 tests.

On a phone, verify speech playback, rich answer acknowledgments, GPS revocation, and behavior after restarting. Testing on a host cannot confirm these.

## Personalization and pairing

Open **Personalize Yehsa** in an empty Ask thread or **Conversational memory** in Settings. Save an optional local companion name and nickname. Ask “What do you call me?” or “What's your name?” from the composer. These names are separate from the public pairing card.

Choose **Learn from my choices** to enable adaptation. For example, after mentioning a rough day at work, say “Just listen.” Repeat on another occasion. When two consecutive first choices match, Yehsa starts that way for that topic. Saying “Help me plan” overrides listening for the current turn. Different choices suspend the learned default until two match again. An explicit style takes priority over learned defaults. One conversation can include several topics. A new topic opening starts a new opportunity to choose.

The profile contains only names, style, an enable flag and up to three listen/plan choices per topic. It uses device-only secure storage on a recognized native installation. The web adapter lasts only for that tab. Pausing preserves previous choices. Forget a topic or reset the profile to remove them. These controls leave chat records, lessons, pairing keys and contacts alone. Ordinary chat history is stored separately. No profile is copied into a pairing card. People still uses the existing independent phone keys.

Run `npm run test:companion` and `node test_identity_keys.mjs`. Verify persistence after closing and reopening the app on a real phone and check People pairing between devices before release.
