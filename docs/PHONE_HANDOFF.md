# Yehsa combined phone handoff • PR #71

Keep this draft open until the phone checks below have evidence. The branch combines accessibility, research, offline answers and both Hunt changes. No new signed APK or version bump is included.

## What changed

- All six profiles retain access to Library and the full Field set. Favorites reorder access. Checkboxes allow selection without opening a tool. Longer labels, category layouts, commands and document cards adapt to available space.
- Named Library of Congress and Europe PMC searches stay with the requested catalog. Record pages open in the browser. Download is for files.
- Offline chat can use selected local notes and built-in calculations without a model. Optional SmolLM2 135M Instruct Q4_K_M uses the llama.rn runtime. Install the roughly 106 MB pack while connected and wait for its checksum check. Treat generated answers as unverified.
- Hunt supports 48 icons and 12 named colors. Temporary party positions are separate from saved marks. Sharing is opt-in, timed and limited to selected verified contacts. A dot is a past GPS report. **Never use it to decide whether a shot is safe.**

## Reproduce from the draft branch

Use Node 24 and a disposable checkout. Prebuild can change package files. Keep generated native files out of the patch.

```sh
npm ci
npm test
npm run test:answers
npm run test:extended
npx expo export --platform android
npx expo prebuild --platform android --no-install
npm run check:android
```

For a separate prebuild directory run `npm run check:android -- /path/to/checkout`. The local check used the Expo SDK 53 bare template 53.0.42. It passed for com.dana6969.axi0net 19.3.0 (3), ARM64 only. It also rejected a deliberately incorrect ABI. It inspects generated files, Android permissions, backup and network settings, keyboard resize, native links and the local model library. It cannot verify final merged permissions, packaged libraries, signatures or installation.

The app code at d443fc3 passed [CI](https://github.com/dana6969/Yehsa/actions/runs/53155702798) and Android JS export. The export warned about a crypto.js fallback in @noble/hashes. Prebuild flagged React Native 0.79.5 versus the template's 0.79.6, missing expo-system-ui and existing backup rules. Verify appearance, secure storage, backup exclusion and pairing on the built app before release.

The local rerun passed 1,100,000 generated answer cases (500,000 arithmetic, 400,000 conversions, 100,000 notes and 100,000 reasoning) plus 840,000 functional cases, 168,000 layout calculations, 430,848 Field arrangements and 35,136 GPS cases. These counts describe generated inputs. They cannot predict general conversation accuracy, screen appearance or field reliability. The Hunt overlay test renders the real hook with controlled contacts and checks focus, expiry, verification, stopping and switching modes.

## Pending acceptance checks

Record commit, build number, device, Android version, result and reproduction steps for each check. Use test identities and redact locations and pairing codes.

- [ ] Build an internal preview APK from the exact reviewed commit. Check signing identity, merged manifest, ARM64 libraries and version code against the last distributed build. For a distributed update use a higher version code. Try clean install and upgrade with the same key on separate test devices. Confirm notes, marks and contacts survive.
- [ ] On a narrow phone and a larger phone use maximum text size, TalkBack, landscape and the open keyboard. Check all 33 Field tools, 68 command labels and 34 Settings rows. Read a long incoming message, reply and reopen on both phones. Verify SOS remains reachable without placing a real call.
- [ ] In Ask try `download Library of Congress: Hermes Trismegistus` and `download Library of Congress: Hermetic manuscripts`. Check the source, long titles, record links and actual file contents. Try a nonsense query and airplane mode. Neither should silently substitute other sources.
- [ ] Open Offline chat from Settings. Try a calculation and a question about a selected test note before installing the pack. Install, enable airplane mode, force close and reopen. Test included and excluded notes, model response time, low memory, interrupted install and removal. Verify private prompts never reach a remote provider.
- [ ] Create a Hunt mark, change its icon and color, move it, undo, restart and check persistence. Confirm pins remain distinguishable without relying on color.
- [ ] Pair three phones in Connect and verify identities both ways. Add the verified contacts to the Hunt roster. On A and B start timed sharing with C selected. Keep Map open with fresh GPS. On C open Map → Hunt → Field controls → Party. Check two individual numbered positions, names, report ages and tap-to-focus. C should not have to share back. Leave Hunt and verify the pins disappear.
- [ ] Stop A while connected. Only A should disappear upon receipt. Disconnect B. Its last report should turn gray at 75 seconds and disappear at 120 seconds or earlier session expiry, allowing one five-second refresh. Try permission withdrawal, contact revocation, restart and reconnect. Confirm old positions do not return.
- [ ] Repeat over Nearby with internet disabled and Bluetooth enabled within range. Also test Online. GPS alone cannot send updates between phones. Check behavior with phones locked and after reopening. Record gaps instead of assuming background delivery.
