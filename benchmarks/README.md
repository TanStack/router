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

`.github/workflows/benchmarks.yml` uses a **dual-series architecture** that
keeps free PR regression gating on every PR while adding bare-metal walltime
tracking for JIT- and syscall-sensitive workloads without ever sharing a
CodSpeed URI between `simulation` and `walltime`:

- **`client-nav` (`simulation` on `ubuntu-24.04-arm`, always on):** Runs on
  homogeneous GitHub ARM64 runners (eliminating mixed AWS/Azure
  `hardware_change` warnings). Interactive jsdom + framework navigation stays
  in deterministic CPU simulation where single-call instrumentation avoids
  browser/timer noise.
- **`memory-client` and `memory-server` (`memory` on `ubuntu-24.04-arm`, always
  on):** See [`memory/README.md`](./memory/README.md).
- **`router-core` and `ssr` — Dual Series (`simulation` always on + `[walltime]`
  on `codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`):**
  - **Free `simulation` (`ubuntu-24.04-arm`, `$0`):** Runs unconditionally on
    every `push` to `main`, every `pull_request` (including unlabeled, draft,
    and fork PRs), and `workflow_dispatch`, keeping the original benchmark names
    and baselines intact so zero PR regression coverage is ever lost.
  - **Bare-metal `walltime` (`codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`,
    `[walltime]` URI series):** SSR workloads hit libuv/Web Streams/crypto/URL
    system calls and benefit heavily from V8 TurboFan/Maglev optimization, while
    pure-JS `@benchmarks/router-core` workloads directly expose JIT and inlining
    effects without Sparkplug-only inflation or single-call Scavenge cliffs.
    Every `@benchmarks/router-core` and `@benchmarks/ssr` benchmark wraps its
    name with `benchName(...)` (`cpu-simulation.ts`), appending ` [walltime]`
    only in `walltime` mode so simulation and walltime URIs remain strictly
    disjoint. `benchmarks-preflight` enforces this invariant unconditionally on
    every CI run via `node benchmarks/check-bench-names.mjs`.

### Walltime gating, budget & operational runbook (Macro Runners)

- **When `benchmarks-walltime` runs (`benchmarks/walltime-gate.mjs`):**
  - **`workflow_dispatch` (`run_walltime: true`):** Allowed on non-default
    branches before enabling `CODSPEED_MACRO_ENABLED` (for serial A/A checks),
    and on any branch once `CODSPEED_MACRO_ENABLED=true`.
  - **`push` to `main` (when `CODSPEED_MACRO_ENABLED=true`):** Runs only when
    the pushed diff touches runtime packages (`packages/**` excluding
    `eslint-plugin-*`, `*-devtools*`, tests, and markdown),
    `benchmarks/router-core/**`, `benchmarks/ssr/**`,
    `benchmarks/cpu-simulation.ts`, or root build/runtime config (`.nvmrc`,
    `.github/workflows/benchmarks.yml`, `pnpm-lock.yaml`, `package.json`,
    `pnpm-workspace.yaml`, `tsconfig.json`), while skipping pure
    `ci: Version Packages` commits that only touch
    `package.json`/`CHANGELOG.md`/`.changeset/**` (note this exemption saves
    ~1–3 runs/month because most version bumps also touch `pnpm-lock.yaml`,
    which stays eligible). Skipped `main` commits still get full `simulation`
    and `memory` baselines; CodSpeed carries forward the last `[walltime]`
    baseline.
  - **`pull_request` (when `CODSPEED_MACRO_ENABLED=true`):** Opt-in on
    non-draft, same-repository PRs carrying the `performance` label. `labeled`
    is intentionally omitted from `pull_request.types` because GitHub Actions
    would otherwise fire on every label of any name and cancel in-flight PR
    runs. Because GitHub Actions re-runs also reuse the original event payload,
    adding the `performance` label requires a new push (an empty commit works)
    or closing and reopening the PR to trigger a PR-attached walltime
    comparison; `workflow_dispatch` runs ad-hoc branch validation rather than a
    PR merge-commit check. Remove the `performance` label once performance
    iteration finishes to conserve credits on follow-up pushes.
- **Unlabeled / draft / fork PR display:** Unlabeled, draft, and fork PRs still
  run the full free `client-nav` (`simulation`), `router-core` (`simulation`),
  `ssr` (`simulation`), and `memory` suites. In the CodSpeed PR comment, the
  121 `[walltime]` benchmarks appear as `skipped` (reusing `main`'s baseline on
  both sides for a `0%` delta, never triggering false regressions). When
  renaming or deleting a dual-series benchmark, archive **both** the simulation
  and `[walltime]` entries in the CodSpeed UI.
- **Billing & OSS credit budget (`$0.064/started-min` on `ryzen-9950x`):**
  - The combined `@benchmarks/router-core` + `@benchmarks/ssr` walltime job
    (including ~63s checkout/setup/45-app build directly on Ryzen 9950X) takes
    ~11.5–12 min → **12–13 started minutes ≈ `$0.77–$0.83/run`**.
  - Historical 3-month `main` volume under `walltime-gate.mjs` (UTC calendar
    windows: Sep 6–Oct 6 / Oct 6–Nov 6 / Nov 6–Dec 7): **27–90 eligible pushes/mo**
    (out of 37–110 workflow-triggering pushes/mo) = **`$20.79–$69.30/mo`** at
    `$0.77/run` (`$22.41–$74.70/mo` at `$0.83/run`), leaving **`~$25–$79/mo`**
    (~30–100 opt-in `performance`-labeled PR runs/mo) inside a `$100/mo` OSS
    credit.
  - **Queueing & cancellation:** Under single-job OSS concurrency, merge bursts
    and labeled PRs queue sequentially (~12 min/job). Because `pull_request`
    uses `cancel-in-progress: true`, pushing rapid follow-up commits to a
    `performance`-labeled PR discards billed started minutes from the cancelled
    run.
- **Pre-activation go/no-go checklist:**
  1. Confirm CodSpeed OSS monthly credit is `>= $100/mo`, verify concurrency /
     credit-exhaustion behavior, and configure a CodSpeed Billing Macro Runner
     spend alert / budget cap below the monthly credit. (If monthly credit is
     below ~$90/mo, narrow `main` walltime cadence to a daily schedule or
     stricter dependency closure before activating.)
  2. Run **3 strictly serial** `workflow_dispatch` (`run_walltime=true`) A/A
     runs on the PR branch (waiting for each run to finish before dispatching
     the next, ~$2.31 total, 3 pairwise comparisons):
     - `@benchmarks/router-core` (19 `[walltime]` benches): `0` alerts `>= 3%`,
       median `|Δmin%| <= 1.0%`.
     - `@benchmarks/ssr` React + Vue (68 `[walltime]` benches): `<= 1` alert
       `>= 3%`, `0` alerts `>= 5%`, median `|Δmin%| <= 1.0%`.
     - `@benchmarks/ssr` Solid (34 `[walltime]` benches): `<= 2` alerts `>= 3%`,
       `0` alerts `>= 5%`, median `|Δmin%| <= 1.5%`. (Note: SolidJS's upstream
       `solid-js/web` server renderer schedules async flush chunks via
       `setTimeout(..., 0)`, adding 1ms OS timer jitter; if Solid exceeds this
       gate on bare-metal Linux while React, Vue, and `router-core` pass, keep
       `ssr:solid` on `simulation` only until upstream `solidjs/solid` replaces
       `setTimeout` with `setImmediate`/`queueMicrotask`.)
     - Total walltime job duration `<= 14 min`, and dual-series coexistence
       (`simulation` + `[walltime]` + `memory`) verified live in CodSpeed.
  3. **Security & branch protection:** Enable GitHub Actions _"Require approval
     for all outside collaborators"_ so fork PRs cannot modify `benchmarks.yml`
     to claim Macro Runners. Before restricting the organization's Default
     runner group to `TanStack/router`, verify no other repository in the org
     depends on self-hosted or Macro runners in that group. Do **not** make
     `benchmarks-walltime` a required branch-protection check.
  4. **Baseline seeding:** Enable `vars.CODSPEED_MACRO_ENABLED=true` before
     merging (so the merge commit seeds `[walltime]` on `main`) or run a manual
     `workflow_dispatch` (`run_walltime=true`) on `main` right after enabling.
     Verify on the first `performance`-labeled PR whose merge-base skipped
     walltime that CodSpeed shows `[walltime]` deltas rather than "new".
- **Kill switch / rollback runbook:**
  1. First, unset `vars.CODSPEED_MACRO_ENABLED` (or set it to `false`) to stop
     new `push` and `pull_request` `benchmarks-walltime` runs immediately with
     zero cross-instrument delta noise (all `[walltime]` URIs are disjoint;
     non-default-branch `workflow_dispatch` with `run_walltime=true` remains
     available for diagnostics).
  2. If an active workflow run is stuck queued on a paused Macro Runner after
     simulation and memory jobs finish (which can delay the combined CodSpeed
     PR report until resolved), cancel the entire workflow run (GitHub Actions
     cancels whole runs, not single jobs) and click **Re-run all jobs** — never
     **Re-run failed jobs**, which reuses `benchmarks-preflight`'s cached
     `run_walltime=true` output.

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
  V8 14.6's default threshold (`3000`) leaves slow isolated SSR benchmark forks
  mid-tier-up at Maglev/Sparkplug during short runs; lowering the threshold to
  `1000` lets hot TanStack Router and TanStack Start SSR paths reach TurboFan
  within the `1.5s` warmup window while keeping V8 GC flags 100%
  production-default. (Provisional tuning validated locally on macOS and gated
  by the 3-run bare-metal Linux Ryzen A/A check before activation, since
  `--perf-prof` / `--perf-basic-prof` emit native profile files on Linux.)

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
  steady-state Tinybench budgets during CodSpeed `walltime` runs (defaulting to
  `warmupTime: 1_500`, `warmupIterations: 10`, `time: 3_500`, `iterations: 40`
  for `@benchmarks/ssr`, and `warmupTime: 500`, `warmupIterations: 10`,
  `time: 1_500`, `iterations: 30` for `@benchmarks/router-core`, preserving
  non-timing flags such as `throws: true`). Because CodSpeed scores walltime on
  `Best` (`min`), longer measurement windows absorb transient OS/GC stalls so
  `Best` converges cleanly below CodSpeed's 3% threshold.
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
# Or validate walltime on Macro Runners before flipping CODSPEED_MACRO_ENABLED:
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
