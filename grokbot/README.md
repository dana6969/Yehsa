# Yehsa Android handoff for Grokbot

**Start here.** Deliver one signed, downloadable Android update over the owner's working 19.2 installation. Preserve its features, identities, local data and Maine-to-Florida cellular communication. No preview, reset, uninstall, forced re-pairing or replacement signing key. Leave main untouched until the owner approves release. Report any blocker before spending money or publishing.

## Integrate on the actual release source

This branch contains the full tracked R19 companion tree through 6525a3a and this handoff. Its R19 base is 2e4b465e18b579702a3be0df722767fafd6a2ec4. **The installed 19.2 revision is unconfirmed.** Locate its original Grokbot build record, source revision, APK, build profile and signing service. Preserve any later work. Compare package, version code, native modules, data schemas and configuration. The source defaults of com.dana6969.axi0net and code 1 are clues only.

If the deployed source matches the base, create a working branch from this handoff. Otherwise start a new integration branch from the real release source, fetch this branch and apply missing changes in order. Check for equivalent patches first. Resolve conflicts manually, especially in YehsaApp.js and key storage. Never overwrite the newer tree with R19. Example for a checkout missing all five changes and the handoff files

```sh
git fetch origin handoff/grokbot-yehsa
git switch -c integration/yehsa-update
git cherry-pick -x f4e5196 d4bc755 783e09a 294ede0 6525a3a
git restore --source=origin/handoff/grokbot-yehsa --staged --worktree -- grokbot
git commit -m "Include Yehsa release checks and handoff"
```

| Commit | Preserve and review |
| --- | --- |
| f4e5196 | R19 corrections, optional follow-ups and delayed voice/location callbacks |
| d4bc755 | Listening choices, practical support and nearby saved places with consent |
| 783e09a | Local names, opt-in topic preferences, pause and forget controls independent of pairing |
| 294ede0 | Hidden Ask cleanup, lookup status, limited corrected fact recall and reasoning |
| 6525a3a | Matching identity backup leaves history intact. Different identity replacement requires a second confirmation and deletes local peer history. Never run it during an upgrade. |

The owner wants one companion that learns individually, listens before giving advice, offers useful next steps and connects by choice. Keep learning private. Preserve maps, downloaded packs, library, camera, voice, offline tools and settings. Evaluate unseen conversational variations and report misses. Avoid promises of universal knowledge or a numerical improvement factor.

## Run before signing

Use a disposable clean checkout of the integrated commit. With Node 24, npm and Android build prerequisites installed, run

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
bash grokbot/checks.sh
npm test
```

The focused script runs companion, conversation, identity, backup, pairing, messaging and voice tests. It invokes Expo prebuild, which generates Android files. If the real release tracks android/, run only in a disposable copy with YEHSA_DISPOSABLE=1 and review generated differences. Build from a separate clean copy. Record any failed, skipped or unavailable checks. See docs/companion-checks.md.

## Build and prove compatibility

Use the original authorized production signer in its existing secure service. Never post passwords, tokens, keys, backups or passphrases in Git, chat or logs. The Android signer, the user's peer identity and contact safety numbers serve different purposes. Preserve the application ID and original credential access. Raise versionCode above the installed code. Verify any remote version overrides. For the original EAS project, confirm project ID and credentials before using the existing production APK profile in eas.json. Never accept creation of new credentials to get past a failure.

Put Android SDK build-tools on PATH. Use the actual installed release APK as the first argument. This strict comparison flags rotated certificates for manual lineage review.

```sh
python3 grokbot/check-apk.py /path/to/original.apk /path/to/update.apk
```

1. On consenting physical test phones with original builds, record verified contacts and identity fingerprints privately. Confirm two-way cellular delivery with Wi-Fi and Bluetooth off. Queue a message offline. Use test data only.
2. Update one phone in place. Confirm history, keys, verification, memories, downloaded content, preferences and queued delivery exactly once after reconnect. Check both directions with the older phone, then upgrade the second phone. Repeat after backgrounding and reboot. Confirm receipt on the other screen. Relay acceptance alone is insufficient.
3. Check offline startup, voice interruption, location disabled, corrected memory after restart, forgetting, and no cross-phone leakage. Test recovery separately on expendable fixtures. Do not import backups on an owner's device as an upgrade step.
4. Stop on data loss, unexpected key change, re-pairing, crashes, missing features or delivery failure. Report untested items explicitly. Return the integrated commit, original and new version codes, certificate comparison, test results, remaining risks, change log, APK checksum and a single private download link after verification.

This handoff contains source and tools only. It contains no original 19.2 artifact, signing credentials or evidence of live delivery on the candidate.
