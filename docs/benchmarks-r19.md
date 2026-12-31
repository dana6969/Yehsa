# Benchmarks for the conversational layer

Compared with `fb336af` (the previous production head) on the same host: linux 6.18.67+ x64, Node v22.23.5. Meaning model off for the Ask timing. These are box numbers, not a phone.

`ask()` itself is unchanged. The new code runs only from `prepareTurn` in the phone shell and from `eval/converse/`.

## Dev conversations

`eval/converse/dev_suite.mjs` has 34 checks. It is not the frozen 411 and not a secret holdout. On this branch, 34 passed and 0 failed.

| Category | Pass | N |
| --- | ---: | ---: |
| ambiguous references | 3 | 3 |
| context changes | 1 | 1 |
| corrections | 2 | 2 |
| contradictory premises | 1 | 1 |
| novel logic | 5 | 5 |
| educational relations | 7 | 7 |
| comparative spiritual reasoning | 2 | 2 |
| emotional conversations | 1 | 1 |
| unknown information | 2 | 2 |
| self-knowledge | 3 | 3 |
| learning across restarts | 2 | 2 |
| offline operation | 3 | 3 |
| natural-language function routing | 2 | 2 |

`fb336af` has no `symbolic/converse/`, so these checks do not exist there. A follow-up such as "the other one" or "are you conscious?" was not handled by that build.

The run took 988 ms of wall time, 35 ms of CPU per case (`process.cpuUsage` user+system), heap 122,812,840 bytes, RSS 256,274,432 bytes. The CPU figure is the battery proxy available on this machine. It is not a phone battery measurement.

## Ask latency on the fixed dev set (435 prompts)

Same harness as `docs/measurements-second-stage.md` (`tools/perf/measure_second_stage.mjs`).

| Tree | Median | p95 | Heap after | Peak heap | RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| fb336af | 1.719 ms | 8.178 ms | 146,978,184 | 152,469,864 | 244,736,000 |
| this branch | 1.783 ms | 8.196 ms | 145,942,200 | 152,546,800 | 245,043,200 |

## Hot path

`getMappedAction`, 1000 lookups, five runs, median of `lookupMs`. The dictionary file was not edited.

| Tree | Median ms/1k |
| --- | ---: |
| fb336af | 0.168 |
| this branch | 0.129 |

Run-to-run spread on this host was about 0.03 ms. Both results are in the same band as the 0.17 ms/1k line.

## Web export

`npx expo export --platform web --output-dir dist-export`. Size is the `index-*.js` bundle.

| Tree | JS bundle | Whole output |
| --- | ---: | ---: |
| fb336af | 33,203,301 bytes | 183,737,086 bytes |
| this branch | 33,257,208 bytes | 183,790,993 bytes |

The bundle grew by 53,907 bytes. File count stayed 1292.

## Reproduce

```bash
node eval/converse/run_dev.mjs
node tools/perf/measure_second_stage.mjs --root . --out /tmp/measure-r19.json
node eval/hotpath.mjs /tmp/yehsa-hotpath.json
npx expo export --platform web --output-dir dist-export
node --test --test-concurrency=1 test_converse_r19.mjs
```

The fb336af column is produced by checking out that commit and repeating the measure and export commands. See `docs/measurements-second-stage.md`.
