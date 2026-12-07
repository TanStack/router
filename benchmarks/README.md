# CPU Benchmarks (Simulation & Walltime)

TanStack Router and TanStack Start track CPU performance in CI across three
suites:

- `@benchmarks/router-core` — pure-JavaScript headless TanStack Router core hot
  paths (`route-tree`, `matchRoutes`, `buildLocation`, `searchParams`,
  `replaceEqualDeep`/`deepEqual`, `rewrites`, headless `navigate`/`preloadRoute`).
- `@benchmarks/client-nav` — React/Solid/Vue client navigation, mounting, and
  hydration in Node/jsdom.
- `@benchmarks/ssr` — TanStack Start React/Solid/Vue SSR request loops and
  server functions in Node.

## CI instrument & runner matrix

`.github/workflows/benchmarks.yml` uses free homogeneous `ubuntu-24.04-arm`
`simulation` + `memory` as the always-on CI regression gate (`0 / 219` false
alerts `>= 3%` and `0` `hardware_change` warnings across 3 serial A/A runs in
[PR #9097](https://github.com/TanStack/router/pull/9097)), while keeping
bare-metal Ryzen 9950X `walltime` strictly **manual-only** via
`workflow_dispatch` (`run_walltime: true`) on non-default branches using a
disjoint `[walltime]` URI series:

- **`client-nav` (`simulation` on `ubuntu-24.04-arm`, always on):** Runs on
  homogeneous GitHub ARM64 runners (eliminating mixed AWS/Azure
  `hardware_change` warnings). Interactive jsdom + framework navigation stays
  in deterministic CPU simulation where single-call instrumentation avoids
  browser/timer noise.
- **`memory-client` and `memory-server` (`memory` on `ubuntu-24.04-arm`, always
  on):** See [`memory/README.md`](./memory/README.md).
- **`router-core` and `ssr` — Always-on `simulation` + manual-only
  `[walltime]`:**
  - **Free `simulation` (`ubuntu-24.04-arm`, `$0`, always on):** Runs on every
    workflow-triggered `push` to `main` and `pull_request` (matching the
    workflow `paths` / `paths-ignore` filters, including draft and fork PRs) as
    well as `workflow_dispatch`, keeping the original benchmark names and
    baselines intact.
  - **Manual bare-metal `walltime` (`codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`,
    `[walltime]` URI series):** Runs **only** on manual `workflow_dispatch`
    with `run_walltime: true` on non-default branches, for ad-hoc V8
    TurboFan/Maglev JIT profiling, syscall visibility, and CPU flamegraphs.
    Every `@benchmarks/router-core` and `@benchmarks/ssr` benchmark wraps its
    name with `benchName(...)` (`cpu-simulation.ts`), appending ` [walltime]`
    only in `walltime` mode so `simulation` and `walltime` URIs remain strictly
    disjoint. `benchmarks-preflight` enforces this invariant unconditionally on
    every CI run via `node benchmarks/check-bench-names.mjs`.

### Manual walltime runs & bare-metal A/A findings (Macro Runners)

- **Why `walltime` is manual-only today:** Across 3 strictly serial
  `workflow_dispatch` A/A runs on an unchanged commit in
  [PR #9097](https://github.com/TanStack/router/pull/9097) (each running the
  `ubuntu-24.04-arm` `simulation`/`memory` suites and the bare-metal Ryzen
  9950X `[walltime]` suite; `R1vR2`, `R2vR3`, `R1vR3`; walltime job
  `11m34s–11m38s`, `~$0.77/run` at `$0.064/started-min` out of the CodSpeed OSS
  monthly credit):
  - Always-on `ubuntu-24.04-arm` `simulation` (`171`) + `memory` (`48`):
    **`0 / 219`** false alerts `>= 3%` across all 3 pairs (`0`
    `hardware_change` warnings).
  - Bare-metal Ryzen 9950X `[walltime]` (`121`): **`20 / 16 / 17`** false
    alerts `>= 3%` per pair (with `< 0.5%` signed median host drift), making
    always-on PR walltime alerting too noisy under CodSpeed's `Best` (`min`)
    global `3%` comparison threshold:
    - `@benchmarks/router-core` (`19`): `3 / 2 / 2` alerts (`med |Δmin| = 0.68%–0.95%`),
      including `-9.24%` on `route-tree: construct 100-route nested tree + RouterCore`
      (where CPU profiles confirmed `createMixedRouteTree`/`BaseRoute.init`
      stayed at Maglev `opt=2` with `87.9%` RSD) plus `±3.1%–4.3%`
      cross-process V8 JIT/layout variance on `rewrites` and `searchParams`
      despite `±0.36%–0.42%` within-run RME.
    - `@benchmarks/ssr` React + Vue (`68`): `3 / 7 / 7` alerts (`1 / 2 / 2`
      `>= 5%`, max `-14.73%` React / `-8.14%` Vue on `streaming deferred`, plus
      up to `+6.17%` outside `streaming`).
    - `@benchmarks/ssr` Solid (`34`): `14 / 7 / 8` alerts (`7 / 4 / 4` `>= 5%`,
      `-11.87%` to `+11.81%` in `Best`/`min`), despite rock-solid `mean`
      (`med |Δmean| = 0.62%–0.88%`), because upstream `solid-js/web` schedules
      async SSR flush chunks via `setTimeout(..., 0)` (1 ms OS timer
      quantization against `Best`/3%).
- **How to run ad-hoc walltime profiling safely:**
  - Trigger on any **non-default branch** (wait for each run to finish before
    dispatching the next when running serial A/A or A/B comparisons):
    ```sh
    gh workflow run benchmarks.yml --ref <non-default-branch> -f run_walltime=true
    ```
  - Manual dispatch on the default branch (`main`) intentionally skips
    `benchmarks-walltime` so `main` never accumulates `[walltime]` baselines
    that would show `121` `skipped` rows on every subsequent PR comment.
  - Do **not** add `benchmarks-walltime` as a required branch-protection check.
- **Security & billing controls:**
  - Keep GitHub Actions _"Require approval for all outside collaborators"_
    enabled so fork PRs cannot modify `.github/workflows/benchmarks.yml` to
    claim Macro Runners.
  - Configure a CodSpeed Billing Macro Runner spend alert / budget cap below
    the monthly OSS credit.
  - Optionally restrict the runner group hosting CodSpeed Macro Runners to
    `TanStack/router` (after verifying no other repository in the organization
    depends on self-hosted or Macro runners in that group).
  - When renaming or deleting a dual-series benchmark, archive its simulation
    entry (and any `[walltime]` entry if branch history was recorded) in the
    CodSpeed UI.

## Worker runtime

Every CPU benchmark project includes `cpuSimulationExecArgv()` from
[`cpu-simulation.ts`](./cpu-simulation.ts).

In **CPU simulation** (`simulation` / `instrumentation` modes):

- `@codspeed/vitest-plugin@^6.1.1` supplies `--no-opt`, `--no-maglev`, and
  `--always-sparkplug`. Passing `--no-maglev` and `--always-sparkplug` here
  keeps the contract explicit and protects against older plugin versions: in
  Node 24+, `--no-opt` disables TurboFan only, while `--no-maglev` keeps Maglev
  out of simulation and `--always-sparkplug` compiles baseline code on first
  use so warmup does not leave functions near a tier-up threshold.
- `--no-minor-gc-task` keeps minor GC tied to allocation pressure instead of
  scheduled foreground tasks.
- `--initial-old-space-size=512` fixes the initial/minimum old-generation
  allocation budget at 512 MiB. Removing only this override after worker
  isolation left two Vue SSR scenarios with same-commit spreads above 2% in
  five full-suite repetitions. The paired default-heap comparison with stock
  incremental-marking tasks also exceeded 2%. Runtime comparisons and tested
  alternatives are recorded in [PR #8248](https://github.com/TanStack/router/pull/8248).
- Minor collections (Scavenge) and allocation work remain measured from a fixed
  post-`global.gc()` baseline, so small allocation changes near a
  young-generation watermark can still shift a single-call simulation
  measurement by one Scavenge cycle. `--min-semi-space-size` /
  `--max-semi-space-size` are intentionally omitted because CodSpeed's
  `--predictable-gc-schedule` overrides V8's young-generation schedule.
- CodSpeed's incremental-marking task settings are preserved; the additional
  `--no-incremental-marking-task` from the initial stabilization proposal has
  been removed.

In **CodSpeed walltime** (`walltime` mode):

- `cpuSimulationExecArgv()` supplies `--invocation-count-for-turbofan=1000`
  (concatenated by Vite alongside `@codspeed/vitest-plugin`'s walltime flags).
  V8 14.6's default threshold (`16000` with Maglev enabled; `3000` applies only
  when Maglev is disabled) leaves slow isolated SSR benchmark forks mid-tier-up
  at Maglev/Sparkplug during short runs; lowering the threshold to `1000` lets
  hot TanStack Start SSR forks (and most TanStack Router hot paths) reach
  TurboFan within their walltime warmup windows while keeping V8 GC flags 100%
  production-default.

Both sets of flags are intentionally absent from ordinary local Vitest timing
runs and `memory` runs.

## Benchmark lifecycle and timing options

- **`benchName(name)`** (`cpu-simulation.ts`): appends ` [walltime]` in
  CodSpeed `walltime` mode and returns `name` unchanged in `simulation`,
  `memory`, and local Vitest runs. Required for every `bench(...)` call in
  `@benchmarks/router-core` and `@benchmarks/ssr` (enforced by
  `node benchmarks/check-bench-names.mjs`).
- **`benchLifecycle(scenario)`** (`cpu-simulation.ts`): returns
  `{ beforeEach, afterEach }` during CodSpeed `simulation`, `instrumentation`,
  and `memory` runs, and `{ beforeAll, afterAll }` in `walltime` and plain local
  Vitest runs. Keep stateful scenarios (including baseline `client-nav`) on
  `beforeEach` under `simulation`: `--no-opt --no-maglev` prevents JIT warming
  across warmups anyway, while `beforeAll` leaks history/cache growth across
  warmups into the single measured call. If a scenario needs more work per call,
  increase its step count inside `fn()` rather than leaking warmup state.
- **`benchRunOptions(localOptions, walltimeOverrides?)`** (`cpu-simulation.ts`):
  keeps full local `vitest bench` timing budgets unchanged while applying
  steady-state Tinybench budgets during manual CodSpeed `walltime` runs
  (defaulting to `warmupTime: 1_500`, `warmupIterations: 10`, `time: 3_500`,
  `iterations: 40` for `@benchmarks/ssr`, and `warmupTime: 500`,
  `warmupIterations: 10`, `time: 1_500`, `iterations: 30` for
  `@benchmarks/router-core`, preserving non-timing flags such as `throws: true`)
  to absorb transient OS/GC stalls during walltime profiling.
- **Avoid synthetic pure-JS busy loops:** Under Sparkplug-only simulation,
  multi-iteration LCG/checksum loops inflate ~4×–12.5× and swamp real TanStack
  Router work below CodSpeed's 3% threshold. Use O(1) deterministic hashes or
  precomputed templates while preserving reactive sinks and observable
  assertions.

Changing simulation compiler settings, runner hardware, or workload lifecycles
changes the measurement baseline. Compare repeatability within each
configuration before interpreting performance changes between configurations as
TanStack Router or TanStack Start improvements or regressions.

## Worker isolation

Keep one SSR workload in each `speed*.bench.ts` file. These projects explicitly
enable Vitest isolation and serialize execution with
`--no-file-parallelism --max-workers=1`; CodSpeed uses the forks pool, so every
file receives a fresh worker with no cross-worker CPU contention. Multiple
workloads in one file share the worker's runtime state, even though CodSpeed
collects before each measurement. Later control cases remained noisy after the
runtime flag corrections. Running the React plain dehydration and linked-CSS
controls alone reduced their observed three-run spreads to 0.09% and 0.02%
respectively.

Variant files keep their workload names, request counts, concurrency, payloads
and assertions. CodSpeed includes the file path in a benchmark's identity, so
moved variants start a new history. The first workload keeps `speed.bench.ts`;
the additional variants have descriptive file names alongside it. Type-check
includes cover all of these files.

## Streaming workload

Deferred payloads in the SSR streaming scenario resolve after two task turns on
Node. A real 1 ms timer lets elapsed host time decide which concurrent requests
resolve together. Counted turns preserve the initial loading render and deferred
payloads; the existing HTML assertions check both. These benchmarks execute in
Node and use `setImmediate` directly.

## Repeatability checks

Dispatch the existing `Benchmarks` workflow against an unchanged non-default
branch:

```sh
gh workflow run benchmarks.yml --ref <branch>
# Or run manual bare-metal walltime profiling on a non-default branch:
gh workflow run benchmarks.yml --ref <branch> -f run_walltime=true
```

Wait for each workflow run to finish before dispatching the next repetition at
the same commit. The workflow also runs memory benchmarks; exclude those results
when assessing CPU repeatability. Check that every repetition has all expected
CPU results (`50` `client-nav` + `19` `router-core` + `102` `ssr` simulation,
plus `19` `router-core` + `102` `ssr` `[walltime]` when `run_walltime=true`),
rather than inherited results from an earlier run. Compare each benchmark's
minimum and maximum across repetitions; keep input data, navigation/request
counts, builds, dependencies and Node version fixed when testing runtime
configuration changes.
