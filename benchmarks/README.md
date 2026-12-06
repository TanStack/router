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

`.github/workflows/benchmarks.yml` splits execution by workload characteristics
and never mixes `simulation` and `walltime` for the same benchmark URI on a
commit:

- **`client-nav` (`simulation` on `ubuntu-24.04-arm`):** Runs on homogeneous
  GitHub ARM64 runners (eliminating mixed AWS/Azure `hardware_change` warnings).
  Interactive jsdom + framework navigation stays in deterministic CPU
  simulation where single-call instrumentation avoids browser/timer noise.
- **`memory-client` and `memory-server` (`memory` on `ubuntu-24.04-arm`):** See
  [`memory/README.md`](./memory/README.md).
- **`router-core` and `ssr` (`walltime` on `codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`
  when `vars.CODSPEED_MACRO_ENABLED == 'true'`, otherwise `simulation` fallback
  on `ubuntu-24.04-arm`):** SSR workloads hit libuv/Web Streams/crypto/URL
  system calls and benefit heavily from V8 TurboFan/Maglev optimization, while
  pure-JS `@benchmarks/router-core` workloads directly expose JIT and inlining
  effects without Sparkplug-only inflation or single-call Scavenge cliffs.
  Mutually exclusive job `if:` guards keep simulation active until Macro
  Runners are enabled (and provide an instant rollback path).

### Coverage & rollout prerequisites (Macro Runners)

- **Fork & draft PRs after enabling `CODSPEED_MACRO_ENABLED=true`:** To avoid
  exposing Macro Runners to untrusted forks or spending credits on draft PRs,
  `benchmarks-walltime` runs only on `main` pushes and non-draft PRs from this
  repository. Once `CODSPEED_MACRO_ENABLED=true`, fork and draft PRs run
  `client-nav` (`simulation`) and `memory` only (never falling back to
  `simulation` for `router-core`/`ssr`, which would mix instruments against a
  `walltime` `main` baseline). To measure `router-core` + `ssr` on a fork PR,
  a maintainer can push the branch to the upstream repository and dispatch
  `Benchmarks` with `run_walltime=true` (or open an upstream PR).
- **Branch protection & runner-group setup:** Ensure the GitHub organization's
  CodSpeed Macro Runner group allows public repositories before activating. Do
  **not** add `benchmarks-walltime` as a required branch-protection check
  because it is intentionally skipped on fork and draft PRs.
- **OSS plan budget:** CodSpeed Macro Runners on the OSS plan have low queue
  priority, single-job concurrency, and credit metering (~$0.064/min on
  `ryzen-9950x`; ~8–10 min per combined `router-core` + `ssr` walltime run).
- **Activation & cleanup:** Before flipping `CODSPEED_MACRO_ENABLED=true`, run
  serial A/A repeatability checks by dispatching `Benchmarks` on a non-default
  branch with `run_walltime=true` (waiting for each run to finish). After
  enabling `CODSPEED_MACRO_ENABLED=true`, archive the retired
  `@benchmarks/router-core` and `@benchmarks/ssr` simulation series in the
  CodSpeed UI after the first `main` walltime run so they do not appear as
  skipped.

## Worker runtime

Every CPU benchmark project includes `cpuSimulationExecArgv()` from
[`cpu-simulation.ts`](./cpu-simulation.ts). It augments CodSpeed's worker flags
only during CPU simulation, including the legacy `instrumentation` mode.

The benchmark CodSpeed integration (`@codspeed/vitest-plugin@^6.1.1`) supplies
`--no-opt`, `--no-maglev`, and `--always-sparkplug` in analysis mode. Passing
`--no-maglev` and `--always-sparkplug` here keeps the contract explicit and
protects against older plugin versions: in Node 24+, `--no-opt` disables
TurboFan only, while `--no-maglev` keeps Maglev out of simulation and
`--always-sparkplug` compiles baseline code on first use so warmup does not
leave functions near a tier-up threshold. `--no-minor-gc-task` keeps minor GC
tied to allocation pressure instead of scheduled foreground tasks.

`--initial-old-space-size=512` fixes the initial/minimum old-generation
allocation budget at 512 MiB. Removing only this override after worker isolation
left two Vue SSR scenarios with same-commit spreads above 2% in five full-suite
repetitions. The paired default-heap comparison with stock incremental-marking
tasks also exceeded 2%. Runtime comparisons and tested alternatives are recorded in
[PR #8248](https://github.com/TanStack/router/pull/8248).

This is a GC-policy tradeoff. Minor collections (Scavenge) and allocation work
remain measured from a fixed post-`global.gc()` baseline, so small allocation
changes near a young-generation watermark can still shift a single-call
simulation measurement by one Scavenge cycle. `--min-semi-space-size` /
`--max-semi-space-size` are intentionally omitted because CodSpeed's
`--predictable-gc-schedule` overrides V8's young-generation schedule. Instead,
moving `@benchmarks/router-core` and `@benchmarks/ssr` to CodSpeed `walltime`
on Macro Runners eliminates both Sparkplug distortion and single-call Scavenge
cliffs.

The configuration preserves CodSpeed's incremental-marking task settings; the
additional `--no-incremental-marking-task` from the initial stabilization proposal
has been removed.

The flags are intentionally absent from ordinary Vitest timing and walltime runs.

## Benchmark lifecycle and timing options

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
  bounded Tinybench budgets during CodSpeed `walltime` runs (preserving
  non-timing flags such as `throws: true`).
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
CPU results (50 `client-nav` + 19 `router-core` + 102 `ssr`), rather than
inherited results from an earlier run. Compare each benchmark's minimum and
maximum across repetitions; keep input data, navigation/request counts, builds,
dependencies and Node version fixed when testing runtime configuration changes.
