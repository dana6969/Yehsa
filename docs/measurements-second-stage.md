# Second-stage measurements

Compare `bcb69bc` (Ask can run app functions) with `fb336af` (second-stage shell, Field categories, hunt chrome, concise reasoning). Same machine, same Node, meaning model off, agents off. The development set is `eval/dev_set.mjs` from this branch (435 prompts), asked with `ask()` from each checkout.

Host: linux 6.18.67+ x64, Node v22.23.5.

These are box numbers, not a phone.

## Ask latency (fixed dev set, 435 questions)

| Checkout | Median | p95 | JS heap after the run | Peak JS heap | RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| bcb69bc | 1.806 ms | 8.855 ms | 147,703,920 bytes | 152,787,288 bytes | 245,882,880 bytes |
| fb336af | 1.719 ms | 8.178 ms | 146,978,184 bytes | 152,469,864 bytes | 244,736,000 bytes |

One warmup call (`ask("hello")`) is not included. Each question is one synchronous `ask(prompt, { agents: false })`.

## getMappedAction hot path

`node eval/hotpath.mjs` inside each checkout, 1000 known symbols, five runs. The figure is the median of `lookupMs` (milliseconds per 1000 lookups). Hits were 1000/1000 both times.

| Checkout | Median ms/1k | Five runs (ms/1k) |
| --- | ---: | --- |
| bcb69bc | 0.171 | 0.188, 0.171, 0.167, 0.169, 0.175 |
| fb336af | 0.168 | 0.165, 0.168, 0.184, 0.175, 0.161 |

The second-stage UI did not move the symbol map. Both sit on the 0.17 ms/1k line.

## expo export (web)

`npx expo export --platform web --output-dir dist-export` in each checkout, then the size of `_expo/static/js/web/index-*.js` and the whole output directory.

| Checkout | JS bundle | Output directory | Files |
| --- | ---: | ---: | ---: |
| bcb69bc | 33,183,102 bytes | 183,716,887 bytes | 1292 |
| fb336af | 33,203,301 bytes | 183,737,086 bytes | 1292 |

The JS bundle grew by 20,199 bytes. Asset count did not change.

## Reproduce

From this branch, with dependencies installed:

```bash
git worktree add /tmp/yehsa-bcb69bc bcb69bc
git worktree add /tmp/yehsa-fb336af fb336af
# point each worktree's node_modules at this install if it has none
node tools/perf/measure_second_stage.mjs --root /tmp/yehsa-bcb69bc --out /tmp/measure-bcb69bc.json
node tools/perf/measure_second_stage.mjs --root /tmp/yehsa-fb336af --out /tmp/measure-fb336af.json
cd /tmp/yehsa-bcb69bc && npx expo export --platform web --output-dir dist-export
cd /tmp/yehsa-fb336af && npx expo export --platform web --output-dir dist-export
```

Hunt map share at fb336af, from `huntCoverageAt`: 0.706 at 360×640, 0.778 at 360×800, 0.812 at 412×915. `test_r18_ui.mjs` requires each of those to be at least 0.70.
