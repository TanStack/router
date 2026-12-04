# Browser navigation benchmark

A local-only benchmark that measures TanStack Router client-side navigation in
real Chromium, as baseline versus candidate. It answers one question: does a
change make "click a `<Link>` → new route painted" faster or slower? It also
breaks down where the time goes:

- loader start;
- DOM commit;
- frames produced before the route committed;
- code-splitting kind;
- asset cache state;
- CPU and network conditions.

It complements [`../client-nav`](../client-nav/README.md), which measures CPU
cost in jsdom under CodSpeed. jsdom has no frames, no input scheduling, no
paint, and no real chunk loading. Problems like
[#9064](https://github.com/TanStack/router/issues/9064) are invisible there.
In that issue, a code-split loader's `import()` is deferred past the next
frame after a click, so the route paints one frame late.

**Never run this in CI.** Wall-clock browser timings depend on the machine.
Only paired deltas from one machine and one run are meaningful. Only the type
check and the unit tests of the harness are CI targets.

The design and its review history are in [HARNESS-PLAN.md](HARNESS-PLAN.md).

## Requirements

- Node ≥ 24. The harness is TypeScript run directly by Node's type stripping,
  with no build step or loader. The repo pins its Node version in `.nvmrc`.
- A root `pnpm install` and `pnpm exec playwright install chromium`.
- macOS or Linux. Close heavy apps; the CLI warns when the machine is busy.

## Quick start

```sh
# A/B: this checkout (built) vs its merge-base with origin/main, all scenarios
pnpm -s benchmark:browser-nav

# Faster inner loop for one scenario, machine-readable summary on stdout
pnpm -s benchmark:browser-nav --scenario split-matrix --quick --json

# Compare against a snapshot instead of a git ref
pnpm -s benchmark:browser-nav pin before          # snapshot the built packages
# … edit packages/router-core …
pnpm -s benchmark:browser-nav --baseline pinned:before --scenario split-matrix

# Prove the harness detects known effects on this machine
pnpm -s benchmark:browser-nav selftest

# Explore by hand in Chrome DevTools
pnpm -s benchmark:browser-nav manual
```

`-s` keeps pnpm's script banner out of stdout. You can also call
`node benchmarks/browser-nav/src/cli.ts` directly. With `--json`, stdout
carries only a JSON summary: primary metrics, aggregate and per-step
comparisons, within-build deltas, regressions, and invariant issues. The
Markdown tables go to stderr.

## Commands

| Command          | What it does                                                                            |
| ---------------- | --------------------------------------------------------------------------------------- |
| `run` (default)  | Build both variants, run an interleaved A/B, and print and save the results             |
| `selftest`       | A/A, then an injected one-frame delay, then an injected 3 ms spin. All must be detected |
| `pin <name>`     | Snapshot this checkout's built router packages, used as `--baseline pinned:<name>`      |
| `manual`         | Headed Chrome with DevTools, both variants in two tabs, live overlay                    |
| `serve`          | Build and serve both variants, and print their URLs                                     |
| `list`           | List scenarios, pins, and cached git trees                                              |
| `generate`       | Regenerate the committed `routeTree.gen.ts` files after editing scenario routes         |
| `clean [--pins]` | Delete cached git trees and builds (and pins)                                           |

Run `pnpm -s benchmark:browser-nav --help` for every option.

## Variants

Both variants run the same scenario apps and the same in-page collector, built
from this checkout. Only the TanStack Router packages differ: `history`,
`router-core`, `react-router`, and the build-time `router-plugin`,
`router-generator`, `router-utils`, and `virtual-file-routes`.

| Spec                    | Meaning                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `merge-base` (baseline) | `git merge-base HEAD origin/main` (falls back to `upstream/main`, then `main`)                                                                     |
| `worktree` (candidate)  | This checkout. Packages are built with Nx first (skip with `--no-build`)                                                                           |
| `<git ref>`             | Router sources extracted with `git archive` into `.cache/trees/`, sharing this checkout's `node_modules`, built once with `vite build` per package |
| `pinned:<name>`         | A snapshot from `pin <name>`                                                                                                                       |
| `path:<dir>`            | Another checkout whose router packages are already installed and built                                                                             |

Git-ref trees reuse this checkout's installed third-party dependencies. The
CLI warns when a ref's router packages declare different dependencies; use
`path:` in that case. Every build checks that the bundled router modules come
from the intended variant. The CLI notes when both variants produce identical
JavaScript, which means the run is an A/A comparison.

## Scenarios

| Scenario       | What it covers                                                                                                                                                                                          | Default CPU |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `split-matrix` | One route per code-splitting kind: `none`, `component`, `loader`, `separate` (`[['loader'], ['component']]`), and `together` (`[['loader', 'component']]`), plus a same-route param change. #9064 guard | 1x          |
| `links-heavy`  | 500 mounted `<Link>`s whose active state flips on every navigation (render/commit cost)                                                                                                                 | 4x          |

Each route has a synchronous loader (`defaultGcTime: 0`), so every click runs
it before the route renders. With the default cache, revisits would render
from the cache and reload in the background, which hides loader scheduling.

Scenario definitions live in `scenarios/<name>/scenario.ts`: steps, kinds,
code-split groupings (one `kinds` table drives the plugin's `splitBehavior`),
and primary metrics.

## Asset states, CPU, and network

Every arm is a fresh browser context, and each one measures three asset
states:

1. **cold**: lap 0, the first visit to each route. Chunks come from the server.
2. **warm**: laps 2 and later (lap 1 is a discarded warmup). Modules are
   already imported. This is the SPA revisit case, where #9064 lives.
3. **cached**: a new page in the same context, first visits again. Chunks
   come from the HTTP cache but must be parsed and evaluated.

Each page starts with one unmeasured navigation to `/prime`, because the
first click in a document pays one-time costs.

`--cpu 1,4` sets `Emulation.setCPUThrottlingRate`. 1x is required for
frame-scheduling effects; 4x magnifies main-thread work.

`--net fast4g,slow4g` applies DevTools' "Fast 4G" (165 ms, 9 Mbps) or "Slow 4G"
(562.5 ms, 1.6 Mbps) with `Network.emulateNetworkConditions`. Emulation does
not affect HTTP-cache hits or loaded modules, so network runs measure only
the cold lap. The loopback server speaks HTTP/1.1, so read network deltas as
round-trip structure (sequential chunk requests), not production timings.

`--matrix` runs every CPU × network combination. Combinations that measure
nothing are pruned. The CLI prints the plan and an estimated runtime first.
`--dry-run` stops there, after validating the options and checking that the
browser is installed.

## Metrics

All metrics are milliseconds after the trusted click's `event.timeStamp`.

| Metric             | Definition                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `paint`            | Element Timing `paintTime` of the new route's marker heading: click → route painted                                                             |
| `commit`           | The marker's `useLayoutEffect`: DOM committed (continuous, not frame-quantized)                                                                 |
| `present`          | Element Timing `presentationTime` (includes compositor and display)                                                                             |
| `loaderStart`      | When the route loader started                                                                                                                   |
| `loaderAfterFrame` | % of clicks where a frame (rAF) ran before the loader started (the #9064 detector)                                                              |
| `staleFrame`       | % of clicks where a frame ran before the new route committed                                                                                    |
| `softNav`          | `soft-navigation` entry paint − start (browser-native cross-check)                                                                              |
| `inp`              | JS Event Timing duration. Reported only for interactions ≥ 16 ms, in 8 ms steps                                                                 |
| `busy`             | With `--trace`: renderer main-thread busy time from click to paint                                                                              |
| `workToCommit`     | With `--trace`: input delay + processing + rendering until the interaction's first frame commits (adapted from e18e/framework-performance, MIT) |

INP and soft-navigation paint both miss #9064. Soft-navigation paint is the first contentful paint after the click, often the active-link change. The interaction's first frame is presented quickly;
the new route then paints one frame later. Compare `paint` with
`workToCommit` and `busy` to see whether extra latency is work or waiting.

Clicks use Playwright's `locator.click()`, which sends trusted CDP input and
waits for a frame first. Input therefore lands just after a frame starts.
That keeps noise low, but `paint` becomes a step function of main-thread
work: 0.5 ms of extra work can cost a whole frame, or nothing. `commit` is the
continuous counterpart.

## Statistics and verdicts

The independent samples are replicas, not clicks. Each replica runs four arms
in ABBA order (BAAB on odd replicas).

1. For each arm, take the median of each step's clicks, then the mean over
   steps.
2. For each replica, take the mean of the two arms for each variant, then the
   difference candidate − baseline.
3. Across replicas, the result is the mean difference with a Student-t 95% CI.

The verdict uses the noise band
`B = max(--noise-ms 1, --noise-pct 3% × baseline)`, or 5 percentage points
for rates:

- `same`: the whole CI lies within ±B;
- `FASTER` / `SLOWER`: the CI excludes 0 and |Δ| ≥ B;
- `INCONCLUSIVE`: anything else. Add replicas, or check machine load.

Each scenario × CPU × network section has three tables:

1. **Aggregate**: every metric and state, as a mean over steps.
2. **Per step**: candidate value, Δ, and verdict for `paint`, `commit`, and
   `loaderAfterFrame`, per state.
3. **Within build** (split-matrix): each kind minus the `none` kind, for each
   variant. This shows what splitting itself costs, independent of the A/B
   comparison.

`--fail-on-regression` exits 3 when one of the scenario's primary warm
metrics is `SLOWER` for any step. At 1x those are `paint` and `commit`; with
CPU throttling, and always for `links-heavy`, only `commit`, because `paint`
can flip by a whole frame near a vsync boundary. Network runs gate on the
aggregate `cold.paint`.

## Output and exit codes

Results go to `results/<timestamp>/` (gitignored, override with `--out`):

- `result.md`: the tables;
- `result.json`: environment, variants, protocol, build hashes, every raw
  click record, comparisons, and verdicts. Raw records also hold the
  unreported router lifecycle times (`beforeNavigate`, `resolved`,
  `rendered`, `loaderEnd`) for debugging;
- `traces/`: DevTools-loadable traces when `--trace` is set;
- `failure-*.png`: a screenshot of the page when a run fails.

| Exit | Meaning                                                                                   |
| ---- | ----------------------------------------------------------------------------------------- |
| 0    | Completed                                                                                 |
| 1    | Build or measurement failure, `selftest` failure, timeout, or interrupt                   |
| 2    | Usage error (unknown scenario or ref, impossible selection, estimate exceeds `--timeout`) |
| 3    | Regression in a primary metric with `--fail-on-regression`                                |

A run fails rather than reporting misleading numbers in these cases:

- page errors or console errors;
- a wrong marker or wrong variant;
- a click that never paints, or more than 2% of clicks without an Element
  Timing entry;
- a violated fetch invariant on the worktree build. For example, a cold first
  visit that does not fetch the expected chunks, a warm click that fetches,
  or network emulation that is not active.

Measuring commands take a machine-wide lock, so concurrent runs cannot skew
each other.

## Manual mode: Chrome DevTools

```sh
pnpm -s benchmark:browser-nav manual [--scenario split-matrix] [--baseline …] [--cpu 4]
```

This opens installed Chrome (`--browser chromium` for the bundled build) with
DevTools, the baseline in one tab, and the candidate in the other. Each page
shows an overlay with the last navigation's:

- route;
- what it fetched: no JS, JS from the network, or JS from the HTTP cache;
- `paint`, `present`, `commit`, and `loaderStart`;
- frame flags;
- medians over that route's visits. It also logs a
  `console.table` per navigation and adds `tsr:click→*` measures, which appear
  in the Timings track of the DevTools Performance panel. Record there to see
  the click, the deferred loader task, and the paint.

For network conditions, use DevTools' "Fast 4G" or "Slow 4G" presets; they
match `--net`. A new tab with the same URL gives the HTTP-cached state.

`serve` prints both URLs for any browser; add `?overlay` to enable the
overlay. For trace files from automatic runs, pass `--trace` and load
`results/<timestamp>/traces/*.json` in the Performance panel.

## Troubleshooting

- **`INCONCLUSIVE` everywhere**: the machine is busy (see the load warning),
  or there are too few replicas. Close apps, use `--replicas 10`, or rerun.
- **Git ref build fails**: the ref's packages may need dependencies this
  checkout does not have. Install and build that ref in another checkout and
  pass `--baseline path:<dir>`.
- **Stale lock**: locks of dead processes are taken over automatically.
- **Disk usage**: `clean` removes cached trees and builds.

## Adding a scenario

1. Create `scenarios/<name>/` with `index.html`, `src/main.tsx`, `src/routes/*`,
   and `tsconfig.json`; copy them from `split-matrix`.
2. Every route needs `loader: () => bench.loader()`. Only leaf routes render
   `<RoutePage id nonce>` (one Marker per page). Include an unsplit `/prime` route, and a
   `to-prime` link in the root.
3. Add `scenarios/<name>/scenario.ts` and register it in `src/prepare.ts`.
4. Run `generate`, then add the scenario's `tsc` call to `test:types` in
   `package.json`.

The harness code must stay runnable by Node's type stripping: use erasable
syntax only, `import type` for types, and `.ts` extensions in relative
imports.
