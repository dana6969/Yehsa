# Conversation and local context

Ask “I had a rough day at work”, then “Just listen”, then “They talked over me.” Switching to “What can I do?” asks for a practical step. The response rules cover 12 topics and a few kinds of follow-up detail. Unmatched questions continue through the existing Ask pipeline. These rules do not train a new model.

“What’s around me?” compares saved waypoints with the position currently held by the phone, which may be manually entered or stale. It reports straight-line distance and approximate direction relative to true north. It cannot confirm the path is safe, identify people or see the current scene. It does not request a new fix. Location replies stay visible in the chat but skip the conversational archive. The listening preference expires after 30 minutes of inactivity, changing topics or reloading. Ordinary conversation text still uses existing local memory.

## Check the changes

- Run `node eval/converse/run_dev.mjs` for the original 34 scenarios.
- Run `npm run test:companion` for the new companion checks and three earlier R19 fixes.
- Run `npm test` for the broader project suite with the full repository and dependencies.

The first 66 companion checks are development examples written before implementation. They include 12 situations with three interaction patterns each, 14 location cases, eight capability and support questions and eight multi-turn sequences. The before score counts a handoff to another tool as a miss because these checks require a direct answer from prepareTurn. Seven further tests exercise follow-ups, routing, location privacy, expiry and compatibility. These numbers measure specific expected behaviors, not general intelligence. The original scenarios overlap with the earlier R19 tests.

On a phone, verify speech playback, rich answer acknowledgments, GPS revocation, and behavior after restarting. Testing on a host cannot confirm these.
