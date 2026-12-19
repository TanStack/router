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

For agents: the [browser navigation skill](../../skills/browser-nav-benchmark/SKILL.md)
has the short runbook. For a saved report, start with [Reading a run](#reading-a-run).

## Requirements

- Node ≥ 24. The harness is TypeScript run directly by Node's type stripping,
  with no build step or loader. The repo pins its Node version in `.nvmrc`.
- A root `pnpm install` and `pnpm exec playwright install chromium`.
- macOS or Linux. The CLI refuses to measure on a busy machine (see
  [Machine load](#machine-load)).

## Quick start

```sh
# A/B: this checkout vs its merge-base with origin/main, default scenarios
pnpm -s benchmark:browser-nav

# Faster inner loop for one scenario, machine-readable summary on stdout
pnpm -s benchmark:browser-nav --scenario split-matrix --quick --json

# Compare against a snapshot instead of a git ref
pnpm -s benchmark:browser-nav pin before          # snapshot the built packages
# … edit packages/router-core …
pnpm -s benchmark:browser-nav --baseline pinned:before --scenario split-matrix

# Calibrate click, frame and renderer-work measurements on this machine
pnpm -s benchmark:browser-nav selftest --trace

# Explore by hand in Chrome DevTools
pnpm -s benchmark:browser-nav manual
```

`node benchmarks/browser-nav/src/cli.ts` is equivalent and is the cleanest
invocation for agents: `-s` keeps pnpm's banner out of stdout, but pnpm 12
still prints `$ node …` on stderr. With `--json`, stdout
carries only a JSON summary: primary metrics, aggregate and per-step
comparisons, within-build deltas, regressions, and invariant issues. The
Markdown tables go to stderr.

## Run a controlled comparison

Start with the question, not the fastest row. For example, to find out whether
guards in staying layouts delay the destination, alternate between a list and
detail view under the same guards. The `layouts` scenario does that;
`links-heavy` instead changes the active state of 500 links. Neither counts
React commits. Use a separate profiler or behavioral test for a render count.

Run **one measurement at a time**. The CLI [shares a reservation](../README.md#coordinating-local-work)
with local CPU, memory flame and bundle scripts. Check `pnpm -s benchmark:status`
and wrap competing installs or builds. Use the same mode, browser, CPU,
network and harness revision for both variants.

```sh
# Run separately, from the repo root.
node benchmarks/browser-nav/src/cli.ts selftest --trace
node benchmarks/browser-nav/src/cli.ts --scenario layouts --cpu 1,4 --trace --dry-run
node benchmarks/browser-nav/src/cli.ts --scenario layouts --cpu 1,4 --trace --fail-on-regression
```

### What calibration proves

Run `selftest --trace` on a new host or browser, after changing the collector,
or before investigating a surprising result. The harness uses the same build
in both arms and changes just one thing at a time. On the warm unsplit `none`
step:

| Control        | Expected observation                                                                  | What a failure calls into question                           |
| -------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| A/A            | Equivalent commit time and no significant per-step wins or losses across the scenario | Noise, machine load or systematic differences between arms   |
| Wait one frame | Paint shifts by about one measured frame; renderer busy time does not grow by a frame | Marker attribution, scheduling or counting waits as CPU work |
| Spin for 3 ms  | Commit and traced busy time increase by about 3 ms; the same frame can still paint    | Clock alignment or missing main-thread tasks                 |

See [Statistics and verdicts](#statistics-and-verdicts) for the tolerances.
Calibration does **not** subtract overhead, adjust the thresholds, or prove
that an application is faster. If it fails, inspect the control that failed,
machine load and trace coverage before interpreting an A/B. Don't widen the
noise band to obtain a pass.

## Reading a run

1. **Verify the comparison.** In the report header and notes, check the actual
   commits or pins, mode, frame interval and CPU busy range. In `result.json`
   check `stoppedEarly`, the per-scenario `builds` hashes, and each cell's
   `issues`. An identical JS hash is an A/A. A fetch invariant warning on a
   historical build means the two arms may not represent the same cache state.
2. **Read the starred rows first.** Each `*` marks a regression gate. Keep CPU,
   network and cache state fixed. The aggregate is a mean across steps, not
   the time of a typical click. A fast step can hide a slow one. Within-build
   comparisons use `none` in that same build, not the other variant.
3. **Use the verdict for the claim.** Delta means candidate minus baseline.
   Report the absolute change and its paired 95% interval. A negative delta
   alone is not a win. `same` is equivalence within the configured noise
   band. `INCONCLUSIVE` is neither equivalence nor a win, even if the
   unadjusted interval excludes zero. Exit 0 alone never proves equivalence.
4. **Check what was observed.** A diagnostic row labeled `50%/50% of clicks,
1/2 steps` used half of each variant's clicks and only one paired step.
   It cannot explain the other step. An absent row or a dash means there was
   no comparable observation, not a duration of zero. Use `cells[].arms[].records`
   for individual clicks. Do not treat those clicks as independent replicas.
5. **Explain the timing.** In the same step's timeline, follow loader start,
   chunk request, loader end, marker commit, first rAF and marker paint.
   For a one-frame shift with little change in `busy`, inspect the saved
   trace for a scheduling gap. Use `--quick` for exploration, then repeat
   the planned comparison without it. If needed, increase `--replicas` to
   an even number on a quieter machine rather than picking the best run.

**Worked example (illustrative).** Suppose `commit` is 16 → 14 ms
(`FASTER`) but `paint` is 25 → 25 ms (`same`). The marker committed 2 ms
earlier; measured paint latency was equivalent within the noise band. That
doesn't establish same-frame delivery for every click: a minority of delayed
paints can leave the median unchanged. If `processing` falls while
`presentationDelay` rises, handlers may simply finish further ahead of the
same presentation. Check `present` before attributing the delay to rendering.

For a review, include the command, both revisions, scenario and step, cache
state, browser mode, CPU/network settings, frame interval, replicas × laps,
CPU busy range, `commit` and `paint` deltas with intervals and verdicts,
and any contrary results or coverage limits. Cite `result.md`, not a
headline copied from the progress log. Keep generated reports out of Git.

**Older reports:** `inp` was the duration of the click event, now called
`clickDuration`, not a page INP score. Older `frame` values used callback
execution times; `workToCommit` could include earlier pointer events. Re-run
both revisions with the same collector instead of comparing old and new logs.

## Commands

| Command          | What it does                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `run` (default)  | Build both variants, run an interleaved A/B, and print and save the results                     |
| `selftest`       | A/A, then an injected one-frame delay, then an injected 3 ms spin. All must be judged correctly |
| `pin <name>`     | Snapshot this checkout's built router packages, used as `--baseline pinned:<name>`              |
| `manual`         | Headed Chrome with DevTools, both variants in two tabs, live overlay                            |
| `serve`          | Build and serve both variants, and print their URLs                                             |
| `list`           | List scenarios, pins, and cached git trees                                                      |
| `generate`       | Regenerate the committed `routeTree.gen.ts` files after editing scenario routes                 |
| `clean [--pins]` | Delete cached git trees and builds (and pins)                                                   |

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

`--no-build` skips the Nx build, so the worktree's `dist/` may be stale. After
each build it runs, the harness records a hash of the router sources
(`.cache/worktree-build.json`). With `--no-build` it stops with exit 2 when
the sources no longer match, for example after a patch was reverted. A
`dist/` built outside the harness is checked by modification time instead
(sources newer than `dist/`). `pin --no-build` applies the same check.

## Scenarios

| Scenario       | What it covers                                                                                                                                                                                          | Default CPU |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `split-matrix` | One route per code-splitting kind: `none`, `component`, `loader`, `separate` (`[['loader'], ['component']]`), and `together` (`[['loader', 'component']]`), plus a same-route param change. #9064 guard | 1x          |
| `links-heavy`  | 500 mounted `<Link>`s whose active state flips on every navigation (render/commit cost)                                                                                                                 | 4x          |

These two run by default. Each route has a synchronous loader
(`defaultGcTime: 0`), so every click runs it before the route renders. With
the default cache, revisits would render from the cache and reload in the
background, which hides loader scheduling.

Opt-in scenarios (`extra: true`) run only when named, e.g.
`--scenario search,preload`. `list` and `--help` mark them:

| Scenario           | What it covers                                                                                                                                   | Default CPU |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| `probe`            | One route per mechanism: async loader, sync and async `beforeLoad`, `head`, search params, deep nesting, a 50 ms guard over split chunks         | 1x          |
| `swr`              | Default caching: warm revisits render cached data while 20 ms loaders reload in the background. Markers are keyed to the mounting click          | 1x          |
| `layouts`          | Sibling list/detail visits under staying layouts with sync and async guards, route data readers, active navigation and head tags                 | 4x          |
| `traverse`         | History back/forward (`popstate`) versus `<Link>` navigation                                                                                     | 1x          |
| `links-fetch`      | `links-heavy` with list loaders that resolve after 20 ms, so the active-link re-render competes with a pending loader                            | 4x          |
| `search`           | Search and hash changes that keep the route: on a route without a loader, and on one whose `loaderDeps` include one search param but not another | 1x          |
| `interrupt`        | A click while another navigation's 200 ms loader is pending; the timeline shows when the superseded loader was aborted and settled               | 1x          |
| `preload`          | A 100 ms loader reached without preloading, with `intent` preloading after 0, 100, and 300 ms hover dwells, and with `viewport` preloading       | 1x          |
| `preload-triggers` | Matched split routes: disabled, legacy intent, idle code + hover data, and a synthetic in-flight click                                           | 1x          |
| `entry`            | `router.navigate()` from a button, redirects thrown in `beforeLoad` and in a loader, and a form submit                                           | 1x          |

Scenario definitions live in `scenarios/<name>/scenario.ts`: steps, kinds,
code-split groupings (one `kinds` table drives the plugin's `splitBehavior`),
and primary metrics.

### Preload plans

Only `preload-triggers` imports `@tanstack/react-router/future` and
`@tanstack/react-router/triggers`. Both revisions must include those entries.
Use `--baseline worktree` for an A/A run with within-build legacy controls.
Older baselines still work with the other apps.
From the repo root:

```sh
node benchmarks/browser-nav/src/cli.ts --baseline worktree --scenario preload-triggers --quick
node benchmarks/browser-nav/src/cli.ts --baseline worktree --scenario preload-triggers --net fast4g
```

`preload-triggers` mounts the links after emulation starts, on the prime
navigation. Each destination splits its loader separately from the eager
component, so component warming alone cannot pass the import checks.
The first three steps use a 140 ms loader and hover for 240 ms (plus one
emulated round trip on network runs). Both intent and `hover()` use zero
delay. `none` must fetch code and run its loader on click; intent starts
both on hover. `idle-hover`
must fetch code **before** pointer entry and run data work **after** it.
The runner checks that the preload finishes before the click. The fourth
step (`idle-hover-fast`) clicks immediately after hover. Its loader waits
for the click, then starts a **synthetic 40 ms delay**. This holds work in
flight without letting Playwright's variable actionability wait shorten the
delay. This step has no matched disabled control, so it is excluded from
within-build speed comparisons. The preload must settle by commit. Every step requires exactly one
loader invocation, including when the click joins an in-flight preload.
A loader call before pointer entry fails the run even if the router retries.
The loader simulates a fetch using an abortable timer; network emulation
affects only the code.

Read the cold and cached timelines for code ordering. The loader passes its
split module's `import.meta.url` to the collector, so `chunk req` and `chunk
end` can be negative when the import started several clicks earlier.
Pre-click imports appear only on the timeline, not in chunk speed verdicts.
Unmatched JavaScript requests starting at or after the prime click fail the run.
`hover` shows pointer entry relative to click. `records[].split` also gives
the loader count and source. Both builds must pass the fetch checks. Warm
laps reuse modules, not data. Click-to-commit and click-to-paint
exclude the dwell and any work done before the click; they don't measure the
cost of unused preloads.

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
`chunkStart` and the timeline table show when each chunk request started.

`--matrix` runs every CPU × network combination. Combinations that measure
nothing are pruned. The CLI prints the plan and an estimated runtime first.
`--dry-run` stops there, after validating the options and checking that the
browser is installed.

## Browser modes

`--browser-mode` picks how Chromium runs:

- `headless` (default): new headless, the full Chrome binary with
  `--headless`;
- `headless-shell`: Playwright's `chrome-headless-shell`, the separate old
  headless build;
- `headed`: visible windows (`--headed` is the same).

Two modes, as in `--browser-mode headless,headed`, run the baseline arms in
the first and the candidate arms in the second, still interleaved. With the
same build on both sides (`--baseline X --candidate X`), every non-`same`
verdict is a difference between the modes.

`result.json` records each mode's version, command line, and GPU devices
and feature status (`chrome://gpu`, through `SystemInfo.getInfo`) under
`environment.browsers`. Each arm records its frame interval and the page's
`devicePixelRatio`, visibility, and focus. The header names the mode and
whether it composites on the GPU or in software, and a note flags arms that
ran at different frame intervals.

Measured on an M1 Max with a ProMotion display (Chromium 159, same build in
both arms):

- **Frame clock.** Both headless modes tick at a synthetic 16.67 ms (sd
  0.06 ms). Headed follows the display: 8.33 ms at 120 Hz, with jitter.
  Waits for a frame halve in headed, while work and loader time do not, so
  frame-quantized metrics (`paint`, `softNav`, `frame`, and loader-after-
  frame commits) shrink by the frame waits they contain and keep their frame
  counts. Here, navigations were mostly frame waits, so warm `paint` went
  from 26.1 to 12.8 ms. The #9064-like A/B was −1 frame in every mode:
  −16.7 to −17.2 ms headless and −7.5 to −8.0 ms headed.
- **Presentation time.** Headless `present` is the compositor commit, about
  1 ms after `paint`. Headed `present` is an estimated display time 11 or
  19 ms after `paint`, and which one depends on the browser launch. Headed
  `present`, `clickDuration`, and `presentationDelay` therefore read higher than
  headless and shift between launches. Don't compare them across modes.
- **Raster path.** New headless and headed composite on the GPU (ANGLE
  Metal) and agree on main-thread metrics. `headless-shell` renders in
  software, its main thread is 6–9% cheaper, its cold loads are about 2×
  slower, and clicks land at a different frame phase.
- **Mode-robust metrics:** `commit` of steps that don't wait for a frame,
  `busy`, `workToCommit`, `inputDelay`, `processing`, the
  `loaderAfterFrame` rate, and chunk timings.
- **Occlusion and the e18e #573 floor.** Playwright's flags keep minimized
  or covered headed windows at full frame rate. The `pushState` presentation
  floor seen on Linux did not appear on macOS in any mode.

Keep the default `headless` for comparisons. Use `headed` as a confirmation
pass at the display's real rate, and report frame-quantized effects in
frames. Don't use `headless-shell` for results.

## Metrics

The origin for route timings is the trusted click's `event.timeStamp`.
`commit`, `paint` and `present` refer to the destination heading, not to every
component on the page. A marker can commit before the page's other layout
effects finish. Painting that marker does not mean the compositor presented it.

| Metric                                          | Definition                                                                                                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paint`                                         | Element Timing `paintTime` of the new route's marker heading: click → route painted                                                                   |
| `commit`                                        | The marker's `useLayoutEffect`: DOM committed (continuous, not frame-quantized)                                                                       |
| `present`                                       | Element Timing `presentationTime` (includes compositor and display)                                                                                   |
| `loaderStart`                                   | When the route loader started                                                                                                                         |
| `loaderAfterFrame`                              | % of clicks where a frame (rAF) ran before the loader started (the #9064 detector)                                                                    |
| `chunkStart`                                    | When the first JS chunk request of the click started (cold and cached states). A late start exposes a waterfall, e.g. behind `beforeLoad`             |
| `chunkEnd`                                      | When the last JS chunk response of the click finished                                                                                                 |
| `staleFrame`                                    | % of clicks where a frame ran before the new route committed                                                                                          |
| `softNav`                                       | `soft-navigation` entry paint − start (browser-native cross-check)                                                                                    |
| `clickDuration`                                 | Event Timing duration of the click event only, reported at ≥ 16 ms in 8 ms steps. Not the longest event in the interaction or page-level INP          |
| `inputDelay`, `processing`, `presentationDelay` | The same Event Timing entry, split into click → handlers, handlers, and handlers → presented frame. `presentationDelay` carries the 8 ms rounding     |
| `frame`                                         | Difference between the first two rAF timestamp arguments after the click. Ordering flags use callback execution time, not those timestamps            |
| `busy`                                          | With `--trace`: renderer main-thread busy time from click to paint, in every asset state                                                              |
| `workToCommit`                                  | With `--trace`: click input delay + click processing + main-thread work until the click's frame commit (adapted from e18e/framework-performance, MIT) |

The diagnostic `workToCommit` ends at Chrome's `commitFinishTime`, **not** the
marker's DOM commit. It can exceed `paint` if the browser is still rendering
that frame, or finish before the destination loads. A trace must contain a
unique matching click and renderer tasks. A missing timestamp is not zero work.

Click duration and soft-navigation paint both miss #9064. Soft-navigation paint is the first contentful paint after the click, often the active-link change. The interaction's first frame is presented quickly;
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

1. For each arm, take the median of each step's clicks (mean for rates), then
   the mean over steps. A diagnostic step with no observation in any one arm
   is excluded from both variants. Coverage reports the retained step count
   and the fraction of all clicks used on each side. For thresholded Event
   Timing, this is a conditional distribution, not all clicks.
2. For each replica, take the mean of the two arms for each variant, then the
   difference candidate − baseline.
3. Across replicas, the result is the mean difference with a Student-t 95% CI.

The verdict uses the noise band
`B = max(--noise-ms 1, --noise-pct 3% × baseline)`, or 5 percentage points
for rates:

- `same`: the whole CI lies within ±B;
- `FASTER` / `SLOWER`: the CI excludes 0 and |Δ| ≥ B;
- `INCONCLUSIVE`: anything else. Add replicas, or check machine load.

Each scenario × CPU × network section has these tables:

1. **Aggregate**: every metric and state, as a mean over steps.
2. **Per step**: candidate value, Δ, and verdict for `paint`, `commit`,
   `loaderAfterFrame`, `busy` (with tracing), and `chunkStart`, per state.
3. **Within build** (scenarios with a `none` control): each step minus the
   control, for each variant. For example, in `split-matrix` this shows what
   splitting itself costs, independent of the A/B comparison.
4. **Timeline**: per step and state, the median time after the click of each
   lifecycle point, baseline → candidate: `navigate` (onBeforeNavigate),
   loader start, chunk request start and end, loader end (when the last
   loader's work resolves, also for async loaders), resolved, commit, rendered, first
   frame, and paint. It shows where the time goes, e.g. that most of a
   navigation passes before the loader starts. It has no verdicts. Columns
   that only some scenarios fill:
   - `preload` and `preload end`: the last preload of the clicked path since
     the previous click (negative: before the click);
   - `prev abort` and `prev end`: for a step that interrupts another
     navigation, when that navigation's loader saw its abort signal and when
     it settled.

A section compares dozens of metrics, so some would look significant by
chance. Verdicts are therefore Holm-adjusted within three families per
section: gating rows (marked `*`), other aggregate rows, and other per-step
rows. A `FASTER`/`SLOWER` whose paired t-test does not survive the
Holm step-down at 5% becomes `INCONCLUSIVE`. Keeping the gating rows in
their own family keeps the diagnostic rows from costing the gate power. Large
effects such as #9064 survive easily; a small real effect may need more
`--replicas`. Cold and cached per-step rows have one click per arm, so they
are the noisiest rows.

When every paired difference is identical and nonzero the t-statistic is
undefined. The displayed interval then describes the observed spread only.
The two-sided exact sign test requires enough independent replicas to
distinguish that agreement from chance. Identical zero differences are `same`.

`selftest` judges its A/A on warm `none.commit` (must be `same`) and requires no
`FASTER`/`SLOWER` per-step verdict. Warm `paint` may be `INCONCLUSIVE` there,
because it is frame-quantized. The known injections check calibration, not
regression significance: the reference step's paint difference interval must
fit within 0.5–1.5 frames for a one-frame wait, and its commit difference
interval within 2–4.5 ms for a 3 ms spin. `selftest --trace` also requires complete
warm `busy` coverage, checks the 3 ms spin against renderer task time and
rejects a frame wait counted as more than half a frame of extra work.

`--fail-on-regression` exits 3 when one of the scenario's primary warm
metrics is `SLOWER` for any step. At 1x those are `paint` and `commit`; with
CPU throttling, and always for `links-heavy`, only `commit`, because `paint`
can flip by a whole frame near a vsync boundary. Network runs gate on the
aggregate `cold.paint` alone, independently of `--trace` diagnostics.

## Machine load

Timings from a busy machine are noise, and the noise is not symmetric between
arms. The CLI samples how busy all CPU cores are (from `os.cpus()` times,
over 1 s) before building and again before every replica, when the
benchmark's own browser is idle. Above `--max-busy` (default 50%), it waits
in 4 s steps up to `--load-wait` seconds (default 120) for the machine to
calm down, then stops with exit 4. Sections finished before that are still
written, under a "Stopped early" note (`stoppedEarly` in `result.json`).
`--allow-load` measures anyway and skips the per-replica check.

The load average is not used: on macOS it stayed around 7–11 on 10 cores
while the CPUs were only 18–40% busy. The busy fraction is recorded per
replica in `result.json` and in the table header ("CPU busy per replica"),
and replicas that ran while more than 75% of the CPUs were busy (including
the benchmark's browser) are listed in the notes.

## Output and exit codes

Results go to `results/<timestamp>/` (gitignored, override with `--out`):

- `result.md`: the tables;
- `result.json`: environment (including the browser modes, the CPU load
  before the run, and the load-gate settings), variants, protocol, build hashes, every raw click
  record with its router lifecycle times and fetches, per-replica CPU busy
  fractions, comparisons, timelines, and verdicts;
- `traces/`: DevTools-loadable traces when `--trace` is set, one per
  scenario, CPU, network, asset state, and variant
  (`<scenario>-cpu<N>-<net>-<state>-<variant>.json`);
- `failure-*.png`: a screenshot of the page when a page or click fails
  (fetch invariants are checked after the arm, without a screenshot).

`run --json` prints `resultDir` and the absolute path to the full report
(`resultJson`). For both `baseline` and `candidate`, `variants` gives the
requested `spec`, resolved `id` and `description`, and `browsers` gives the
actual `version` and `mode`. Compare `builds.layouts.baseline.jsHash` with
`builds.layouts.candidate.jsHash`, for example, to see whether the two
`layouts` builds emitted identical JavaScript.

If the load gate stops a run during measurement, `stoppedEarly` gives the
reason. `builds` lists all prepared scenarios, but `cells` and `regressions`
cover only finished sections, possibly none. A stop before building writes
no report or summary.

| Exit | Meaning                                                                                   |
| ---- | ----------------------------------------------------------------------------------------- |
| 0    | Completed                                                                                 |
| 1    | Build or measurement failure, `selftest` failure, timeout, or interrupt                   |
| 2    | Usage error (unknown scenario or ref, impossible selection, estimate exceeds `--timeout`) |
| 3    | Regression in a primary metric with `--fail-on-regression`                                |
| 4    | The machine stayed too busy to measure (`--max-busy`, `--load-wait`, `--allow-load`)      |

A run fails rather than reporting misleading numbers in these cases:

- page errors or console errors;
- a wrong marker or wrong variant;
- a missing, out-of-order or invalid marker paint on **any** destination
  click. Each step waits up to 10 s for its own Element Timing `paintTime`;
  `renderTime` is not a substitute;
- an interruption without a pending loader at the second click, or an
  interrupted navigation that commits a marker;
- a violated fetch invariant on the worktree build. For example, a cold first
  visit that does not fetch the expected chunks, a warm click that fetches,
  or network emulation that is not active.

The fetch check counts completed Resource Timing `.js` entries started from
the click up to the next click (or collection for the last step). The
`preload-triggers` app instead attributes imports by module URL. Expected
chunks must have finished by the marker commit. In-flight requests with no
Resource Timing entry yet cannot be counted. The manual overlay only knows
about requests completed when it updates.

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

- **`INCONCLUSIVE` everywhere**: the machine is busy (check "CPU busy per
  replica" and the hot-replica note), or there are too few replicas. Close
  apps, use `--replicas 10`, or rerun.
- **Exit 4**: other work kept the CPUs busy. Wait, raise `--max-busy`, or pass
  `--allow-load` and report the recorded load with the results.
- **"the built packages do not match their sources" with `--no-build`**:
  the worktree's `dist/` is stale. Run without `--no-build`.
- **Git ref build fails**: the ref's packages may need dependencies this
  checkout does not have. Install and build that ref in another checkout and
  pass `--baseline path:<dir>`.
- **Stale lock**: locks of dead processes are taken over automatically.
- **Disk usage**: `clean` removes cached trees and builds.

## Adding a scenario

1. Create `scenarios/<name>/` with `index.html`, `src/main.tsx`, `src/routes/*`,
   and `tsconfig.json`; copy them from `split-matrix`.
2. Every route with a loader calls `bench.loader()` in it. For an async
   loader, pass its work: `loader: () => bench.loader(() => delay(20))`, so
   the loader end is recorded when the work settles. Pass the loader context
   as well (`(context) => bench.loader(work, context)`) when the route can be
   preloaded, so a preload is not mistaken for the click's loader, or when
   the loader should record its abort signal. `delay(ms, signal)` rejects on
   abort, like `fetch`.
3. Only leaf routes render a Marker, one per page:
   - `<RoutePage id nonce>` with the loader's nonce, when every navigation
     to the page runs its loader;
   - `<MountedRoutePage id>`, keyed to the click that mounted it, when the
     page can render without a loader run after the click (cached or
     preloaded data, no loader). To measure a change that keeps the page
     mounted, such as a search or hash change, give it a React `key` made
     of what the page renders (see `scenarios/search`). Read the hash only
     while the route is current: the location changes as soon as a
     navigation away starts, and re-keying then would claim that click.

   Include an unsplit `/prime` route, and a `to-prime` link in the root.

4. Add `scenarios/<name>/scenario.ts`. Scenarios are discovered from
   `scenarios/*/scenario.ts`; set `extra: true` to make one opt-in. Clicks
   on links and buttons are measured. Optional step fields:
   - `hoverMs`: hover the element this long before clicking, e.g. so intent
     preloading can start. The real dwell is about one frame longer, because
     the click waits for the element to be stable. Split routes require a
     `splitPreload` expectation and module URL tracking (see `preload-triggers`);
   - `interrupts`: the `data-testid` of a link clicked just before `click`.
     That navigation is not measured and must never render.
5. Run `generate`. `test:types` type-checks every `scenarios/*/tsconfig.json`.

Scenarios are validated at startup, before anything is built: the name must
match the directory, a `/prime` route of kind `prime` must exist, every step's
kind must be in `routes`, step names must be unique and have `click` and
`expect`, primary metrics must be `paint` or `commit`, the scenario's
`chunks` flag must match whether any route has its own chunk, `hoverMs` must
be ≥ 0 and target an unsplit route unless `splitPreload` is specified, and
`interrupts` must name another link.
A broken scenario stops the CLI with exit 2.

The harness code must stay runnable by Node's type stripping: use erasable
syntax only, `import type` for types, and `.ts` extensions in relative
imports.
