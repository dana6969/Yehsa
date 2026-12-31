#!/usr/bin/env bash
# Run only in a disposable checkout. test_peer_keys generates android/ via Expo.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -e android && "${YEHSA_DISPOSABLE:-}" != 1 ]]; then
  echo 'Use a disposable checkout. Expo prebuild will change android/.' >&2
  exit 2
fi
export CI=1 EXPO_OFFLINE=1 npm_config_offline=true
npm run test:companion
for suite in test_converse_*.mjs test_{identity_keys,message_read,nearby_r15,online_channel,online_crypto,pairing_r15,peer_chat,peer_keys,trust_sos,voice_adapter}.mjs; do
  echo "Running $suite"
  node --import ./test_register_hooks.mjs --experimental-test-module-mocks "$suite"
done
