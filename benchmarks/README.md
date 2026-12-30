# CodSpeed benchmarks

The [Benchmarks workflow](../.github/workflows/benchmarks.yml) runs these
checks on `ubuntu-24.04-arm` for eligible main pushes, PRs and manual runs.
Pinning the OS and architecture keeps the runner environment consistent.

| Suite                                                 | Workload                                           | Instrument |
| ----------------------------------------------------- | -------------------------------------------------- | ---------- |
| [router-core](./router-core/README.md)                | Headless TanStack Router hot paths                 | Simulation |
| [client-nav](./client-nav/README.md)                  | Navigation, mounting and hydration in Node/jsdom   | Simulation |
| [ssr](./ssr/README.md)                                | TanStack Start requests and nested React rendering | Simulation |
| [memory-client and memory-server](./memory/README.md) | Client and server allocations and retention        | Memory     |

The framework suites run separately for React, Solid and Vue. Every
simulation job starts four Vitest shards, one per core, inside a single
CodSpeed run. Each shard runs its files serially. Simulation counts
instructions per process, so a busy core doesn't slow a measurement down.
The load can still change the order of events in a worker, and with it
when V8 cleans up memory. [V8 flags and a wrapper of `gc`](#worker-runtime)
keep that work out of the measurement.
Memory, local and walltime runs are unsharded. One job runs both memory
suites of a framework, one after the other. If either one fails to build or
run, the job fails and uploads neither result.
Each eligible main push gets its own baseline run; a new commit to a PR
cancels its superseded run.

## Read a result

CodSpeed estimates the time of a CPU benchmark from its instructions and cache
misses.

- The same code gives almost the same result in every run. An unrelated change
  can still move it by a few percent, because it moves code and data in memory,
  which changes the cache misses.
- The flame graph on CodSpeed shows instructions and cache misses separately. If
  only the cache misses changed, the code does not do more work.
- V8 does not optimize functions in this measurement, so a change that only helps
  optimized code does not show up. [Compare both revisions locally](#comparing-two-revisions-locally)
  to see it.
- Creating objects counts, collecting them does not.

## Add a benchmark

- Measure something that a real app does, with a realistic amount of data. Do not
  add a second benchmark for the same question. If every framework runs the same
  code, measure it in one of them.
- Check outside of the measured call that the work was done. Otherwise a
  benchmark that does nothing looks like an improvement.
- CodSpeed identifies a benchmark by its path and name. After a change of either,
  its history starts again, and an admin of the organization has to
  [archive](https://codspeed.io/docs/features/archiving-benchmarks) the old one.
- Look at the [worker runtime](#worker-runtime) and [worker isolation](#worker-isolation)
  for what keeps a result stable.

## Coordinating local work

Run a **read-only preflight** from the repository root:

```sh
node benchmarks/local-cpu-doctor.ts   # works without node_modules
pnpm benchmark:doctor                 # with a workspace install
```

The doctor checks Node and pnpm pins, install records, manifests and links
for the CPU suites and browser-nav, tool paths, bundled Chromium, free
space and contention. Use `--json` for individual results. A failed check
exits 1. The 1 GiB disk floor and short CPU sample are warnings about
readiness, not guarantees. A missing browser affects browser-nav only.
The doctor never runs pnpm, starts Nx or Chromium, stages builds or takes
the lock. If it cannot identify a pnpm shim from local metadata, run it
through the pinned pnpm after installation.

Check the machine from any checkout, even before installing dependencies:

```sh
node benchmarks/with-machine.ts status
# With dependencies installed:
pnpm -s benchmark:status
```

Status prints one JSON object without acquiring or repairing the lock.
`cpuBusy` is the fraction of all cores busy over a short sample. `state` is
`idle`, `running` or `stale`. For an owner, check `workload`, `pid`,
`elapsedSeconds`, the checkout's `revision` (HEAD, or `null` outside Git)
and `progress` when available. The wrapper never records the command line.
If CPU counters are missing or don't advance, status and measurements exit
4 with a diagnostic instead of reporting an idle CPU. `--allow-load` only
relaxes the limit for valid samples.

On macOS and Linux, local browser-nav runs, CPU suites, bundle builds and
variant tools, and memory flame scripts share one reservation across
checkouts under the same home directory. The owner holds it through build
and measurement. Bundle queries, diffs, history, analysis of existing files,
and browser `list` and `--dry-run` don't wait. Interactive `manual` and
`serve` sessions don't reserve the machine. CI and CodSpeed jobs do not
need a reservation.

Raw install, build, Nx and direct measurement commands don't participate
automatically. On a shared machine, wrap heavy work explicitly. Pass an
executable and separate arguments after `--`, not a shell command string.
For example, with GitHub CFS:

```sh
node benchmarks/with-machine.ts install -- env CI=1 gh cfs -- pnpm install --frozen-lockfile
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false gh cfs -- pnpm nx run-many -p @tanstack/router-core -t build --skipRemoteCache
node benchmarks/with-machine.ts memory -- gh cfs -- pnpm nx run-many -p @benchmarks/memory-client -t test:perf:react --skipRemoteCache
```

Without CFS omit `gh cfs --`. Set `CI=1` on the **child**, as above:
the wrapper skips coordination when it runs in CI. Nested commands reuse
the outer reservation. Use one foreground job at a time, not a shell that
launches parallel or background tasks.

Local wrappers queue in arrival order. An older checkout without queue
support still respects the same lock, but can jump ahead between polls.
`--lock-timeout` takes **minutes** (default 10). Pass `--lock-timeout 0`
before `--` to fail immediately if the lock is held or someone is already
waiting. While waiting, stderr shows the current workload, PID, phase when
available, seconds held and seconds waited. Between holders it identifies
the earlier waiter by PID. The next contender skips dead or expired waiters.
Each new holder is reported on the next poll. Phase updates are limited to
once every 15 seconds, with a reminder after a minute without an update.
A handoff doesn't restart the timeout. If it expires, the error identifies
the holder at that point. The next run reclaims a stale reservation in
`~/.cache/tanstack-router/benchmark.lock` once the owner and its tracked
process group are gone.

## Checking an isolated fixture

From the project root, compare a standalone benchmark fixture's `package.json`
and `pnpm-lock.yaml` with the project's current files:

```sh
node benchmarks/local-cpu-fixture.ts /path/to/fixture
```

The script uses its own checkout's Nx YAML reader, not the fixture's
`node_modules`. Use pnpm 12 two-document locks, the same `packageManager`
pin and one fixture importer with exact registry versions or exact `npm:`
aliases. Root peers, links, ranges and catalogs aren't supported.
For repeated names, pnpm uses `optionalDependencies` before `dependencies`
and `dependencies` before `devDependencies`.

The manager documents must match. So must every reachable package and
peer-specific snapshot, including SHA-1 or SHA-512 integrity and optional
binaries for all platforms. A project override can change a package's peer
range even when its integrity matches. Missing, changed or unused fixture
entries fail the check; unrelated project entries don't matter.

This checks lock metadata only. It doesn't install packages, check workspace
policy, validate installed files or postinstall binaries, or replace the
installation checks for a CPU comparison.

## Local CPU benchmarks

Run from the repository root. Omit filters to run a whole suite. These suites
use production builds. Don't compare their timings with package-local source
benchmarks, where Vitest's module export getters can add overhead.

```sh
pnpm benchmark:router-core benchmarks/router-core/navigation.bench.ts -t 'blocking reload \(16 navigations\)'
pnpm benchmark:client-nav --framework solid
pnpm benchmark:ssr scenarios/loaders/react/speed.bench.ts --outputFile /tmp/ssr.json
```

Pass one exact `.bench.ts` file relative to the repository or suite root.
For client-nav and SSR, the file selects the app; `--framework react|solid|vue`
selects a framework across all apps. `-t` (`--testNamePattern`) matches the
Vitest **test name**, not the benchmark label. SSR tests are all named `ssr`,
so use the file to select an SSR workload.

The scripts run the production builds through Nx, then invoke the suite's
Vitest directly. This keeps regex arguments out of Nx's shell commands and
measurements out of its summary logs. A failed command or empty selection
exits nonzero. `--outputFile` also saves Vitest 5's JSON report, including
`testResults[].assertionResults[].benchmarks[].tasks[]`, relative to the
repository root. Vitest 5 does not support `--outputJson`.

Each row shows mean and maximum latency per invocation, relative margin of
error (RME) and sample count. A large maximum or RME can mask a small
difference. Repeat noisy runs on an idle machine before drawing conclusions.

Like browser-nav, these commands accept `--lock-timeout` in minutes and
sample CPU use before building and again before measuring. Above `--max-busy`
(default 50 percent) they wait up to `--load-wait` seconds (default 120),
then exit 4. `--allow-load` reports the load but permits noisy measurements;
it does not bypass the lock. Progress and load messages go to stderr.

### Comparing two revisions locally

```sh
pnpm benchmark:compare router-core --baseline origin/main --candidate HEAD --filter navigation --replicas 6
pnpm benchmark:compare client-nav --framework solid -t '^client-loaders$'
pnpm -s benchmark:compare ssr scenarios/loaders/react/speed.bench.ts --outputFile /tmp/ssr-pair.json --json
```

Use trusted Git refs (defaults: `origin/main` and `HEAD`) with the same
lockfile and toolchain. The **committed HEAD** supplies the workload for
both builds; uncommitted changes aren't measured. `--filter` is an alias for
`-t` / `--testNamePattern`, not a file or benchmark label filter. Select a
file first for expensive suites: six replicas launch **24 Vitest processes**,
each running the whole selection. This command is local only.

One [reservation](#coordinating-local-work) covers preparation and every
measurement. The same load options apply before building and before each
process. Each replica runs baseline, candidate, candidate, baseline (ABBA),
reversing to BAAB on alternate replicas. Use an even `--replicas` count
of at least two (default six). The runner matches the suite-relative file,
test, benchmark group and task across all processes. Missing, duplicate,
unmatched or invalid measurements fail the run without publishing a comparison.

Each row compares **latency per invocation** in ms, not CodSpeed instructions
or browser paint time. Average the two process means for each revision in
each replica. The reported change and paired 95% Student-t interval use
the replica differences (candidate minus baseline). Inner sample counts
and relative margins of error are diagnostics, never weights or replicas.

- `same`: the whole interval fits within 3% of the baseline mean. There is
  no absolute 1 ms floor for small CPU workloads.
- `faster` / `slower`: the interval excludes zero, the mean change reaches
  3%, and the result survives Holm correction across the selected cases at
  5%. Identical nonzero differences use an exact sign test.
- `inconclusive`: neither a direction nor equivalence was established.
  Repeat with more replicas on a quiet machine; keep the original result.

Exit 0 means the comparison completed, not that the candidate improved.
The JSON report under `artifacts/benchmarks/` includes refs, commit and
build identities, selectors, host and run metadata, process order, pre-run
CPU busy fractions, raw task latencies and comparisons (unadjusted `p`,
adjusted verdict). `--outputFile` selects a new path; `--json` also prints
the report on stdout. Progress and warnings go to stderr.

### Calibrating local CPU comparisons

```sh
pnpm benchmark:compare router-core --selftest
```

Use this on a new host or after changing the runner. Both arms use the
same committed HEAD production build in separate workspaces. Each Vitest
process measures two local-only controls: the same search parsing batch
on both arms (A/A), then a batch with **twice the work** on the candidate.
The usual paired intervals, 3% band and Holm correction apply. Calibration
passes only for `same` and `slower`, respectively. A failed or inconclusive
calibration exits nonzero and keeps the measured report. Check contention
and the intervals before repeating with more even `--replicas`; keep all
results. Calibration neither adjusts timings nor proves a speedup.

Separate **synthetic** checks present a verified archive under the wrong
build key, pair mismatched cases, and inject alternating differences that
must remain inconclusive. They do not measure the host or change the cache.
Use the usual `--json` and `--outputFile` options. Workload and revision
overrides, `--allow-load` and CPU limits above 50% are not accepted.

### Preparing two revisions locally

`withCpuRevisions` is a preparation API, not a comparison command. Run the
caller from the repository root under **one** [machine reservation](#coordinating-local-work)
covering both preparation and all measurements. For example, in a Node module
started by `node benchmarks/with-machine.ts build -- node …`:

```ts
import { readFileSync } from 'node:fs'
import { withCpuRevisions } from './benchmarks/local-cpu-revisions.ts'
import { runJobs } from './benchmarks/with-machine.ts'

await withCpuRevisions(
  {
    suite: 'router-core',
    file: 'navigation.bench.ts',
    baseline: 'origin/main',
    candidate: 'HEAD',
  },
  async ({ harness, workload, baseline, candidate }) => {
    console.log({
      harness,
      workload,
      baseline: baseline.sha,
      candidate: candidate.sha,
    })
    const job = candidate.measurement()
    const code = await runJobs('router-core', [job])
    if (code !== 0) {
      throw new Error(`Measurement failed (${code})`)
    }
    return JSON.parse(readFileSync(job.outputFile, 'utf8'))
  },
)
```

Both arms use the **committed HEAD** suite, configs, reporter and timing
helpers. `file`, `framework` and `testNamePattern` follow the local CPU
runner's selection rules. The refs supply the runtime packages and their
production build configs. Use trusted commits: Vite plugins and runtime code
execute locally. Dirty and untracked files aren't part of either arm.
Preparation requires the pinned Node version and a matching frozen pnpm
installation. It checks the lockfile against the committed catalogs and
overrides for the harness and both revisions, and verifies the selected
importers, dependency snapshots and installed links. It copies verified
third-party packages once
per pair and links only their locked dependencies, not the checkout's hoists.
It never installs packages or runs a revision's package scripts. Use compatible
revisions with the same root TypeScript config and lockfile.

Each call to `measurement()` returns a fresh Vitest job and JSON path, not
a build. Read the report inside the callback. Each arm has its own workspace,
including for identical refs; both are removed when the callback finishes.
Only production outputs are cached under `~/.cache/tanstack-router/cpu`.
`arm.build.key` identifies the inputs, `arm.build.digest` checks the cached
archive and `arm.build.hit` reports reuse. Preparation clears abandoned
workspaces and expires builds after seven days. Remove the named cache entry
if verification reports corruption.

## Manual walltime profiling

For JIT and CPU profiles, opt in on a **non-default branch**:

```sh
gh workflow run benchmarks.yml --ref <branch> -f run_walltime=true
```

This adds a paid Ryzen 9950X Macro Runner job for router-core and SSR. It runs
the two suites serially, with all three frameworks in the aggregate SSR target.
Walltime varies across runs, so it is not a PR gate. The workflow excludes
tags and the default branch to avoid seeding walltime baselines that ordinary
PRs would report as skipped.

Register cases with `coreBench`, `navigationBench` or `ssrBench`. They use
[`cpuBenchmark`](./cpu-simulation.ts) to append ` [walltime]` only to the
benchmark label in walltime mode. The file path, enclosing Vitest test name
(`ssr` for SSR) and label together identify a CodSpeed series. Keep all three
stable when editing a workload.

| Suite       | Local Tinybench budget          | Walltime warmup                | Walltime sampling             |
| ----------- | ------------------------------- | ------------------------------ | ----------------------------- |
| router-core | 250 ms warmup, 1.5 s run        | 500 ms, at least 10 iterations | 1.5 s, at least 30 iterations |
| ssr         | 100 warmup iterations, 10 s run | 1.5 s, at least 10 iterations  | 3.5 s, at least 40 iterations |

Tinybench must meet both the time and iteration minimums. Simulation and
memory instead measure a single invocation after warmups. CodSpeed awaits
only `AsyncFunction` callbacks in those modes, so SSR registration wraps
promise-returning loops in an async function. Synchronous core cases stay
synchronous.

## Worker runtime

In CI, Nx builds each suite's production dependencies and apps before
CodSpeed starts. The ARM jobs then launch the package's Vitest binary
directly so the simulator doesn't run pnpm or rebuild the Nx project graph.
Keep the working directory, config and flags in sync with `test:perf`.

Simulation sets `NODE_OPTIONS=--disable-wasm-trap-handler` for Vitest and
its workers. Under Valgrind, reserving a large virtual address range for
each WebAssembly memory can fail during startup, before worker settings
apply. [Node's inline bounds checks](https://nodejs.org/api/cli.html#--disable-wasm-trap-handler)
avoid those guard regions. This setting does not apply to production builds,
memory benchmarks or walltime profiles.

In simulation (including legacy `instrumentation` mode), the
[CodSpeed 6.1.1 integration](https://github.com/CodSpeedHQ/codspeed-node/blob/v6.1.1/packages/core/src/introspection.ts)
supplies `--no-opt`, `--no-maglev`, `--always-sparkplug` and `--no-minor-gc-task`
on Node 26. These disable optimizing compilers, compile benchmark and package
code to baseline on first use and keep minor GC tied to allocation pressure.
`cpuSimulation()` adds the flags below. In a benchmark's config it has to come
after `codspeedPlugin()`, which appends its own flags: V8 uses the last value of
a flag.

`--invocation-count-for-feedback-allocation=4` compiles Node's own functions
during CodSpeed's seven warmup calls. Node ships them as bytecode, which
`--always-sparkplug` skips, and by default V8 compiles them after about eight
calls. One that runs once per benchmark call, such as `setTimeout` in the React
split-close case, could therefore compile in the measured eighth call, depending
on the file order. Reversing that order moved the case by 8.8%, and by 0.01%
with this flag.

V8 collects no garbage in a measured call. CodSpeed's `--predictable-gc-schedule`
sets the young generation to 4 MB, so V8 collected in the measured call of 98 of
the 191 benchmarks. A change of a few KB could move a collection into the call or
out of it, or let it find more live objects. `--no-predictable-gc-schedule` and a
young generation of 64 MB avoid that. The largest benchmark, `ssr head (solid)`,
creates 50 MB of objects per call; a new one should not create more.

Creating objects still counts in the CPU results, but collecting them does not.
The [memory benchmarks](./memory/README.md) show what a change retains.

`--initial-old-space-size=512` fixes the initial/minimum old-generation
allocation budget at 512 MiB. Removing only this override after worker isolation
left two Vue SSR scenarios with same-commit spreads above 2% in five full-suite
repetitions. The paired default-heap comparison with stock incremental-marking
tasks also exceeded 2%. Runtime comparisons and tested alternatives are recorded in
[PR #8248](https://github.com/TanStack/router/pull/8248).

The flag does not preallocate 512 MiB; the existing 4096 MiB maximum remains.
See [V8's initial/minimum heap configuration](https://github.com/nodejs/node/blob/v24.8.0/deps/v8/src/heap/heap.cc#L5071).

CodSpeed collects garbage right before the measured call. Even with
`--no-concurrent-sweeping`, V8 can leave pages for a later allocation to
sweep, and then the measured call pays for them. With four shards, that moved
16 of 384 results of short React SSR benchmarks by more than 3%. Every worker
therefore loads [a wrapper of `gc`](./finish-gc.mjs) that finishes the sweep
first, and none moved that far. Remove it once a CodSpeed release contains
[codspeed-node#130](https://github.com/CodSpeedHQ/codspeed-node/pull/130).
Memory runs don't use it: the strings of the extra module made V8's string
table grow inside the measured call of three Vue benchmarks, which added 1 MiB
to each.

`--memory-pool-timeout=0` stops V8 from returning unused pages to the system
on a timer. That task runs on the worker's event loop, so it could land in a
measured call that awaits. In one of four rounds with four shards, the React
case `update useMatch from on loaderDeps` made 250 system calls instead of 15
and moved by 3.2%. With the flag, all 528 results of the React client-nav
suite were within 0.6% of their median.

Walltime workers instead use `--invocation-count-for-turbofan=1000` so hot
functions can tier up in short-lived workers. Ordinary local runs get neither
override.

Changing simulation compiler settings changes the measurement baseline. Compare
repeatability within each configuration before interpreting performance changes
between configurations as router improvements or regressions.

## Worker isolation

Keep one SSR workload in each `speed*.bench.ts` file. These projects explicitly
enable Vitest isolation and run one file at a time. CodSpeed uses the forks
pool, so every file receives a fresh worker. Multiple workloads in one file share the worker's runtime state,
even though CodSpeed collects before each measurement. Later control cases
remained noisy after the runtime flag corrections. Running the React plain
dehydration and linked-CSS controls alone reduced their observed three-run spreads
to 0.09% and 0.02% respectively.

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

Dispatch the existing `Benchmarks` workflow against an unchanged branch:

```sh
gh workflow run benchmarks.yml --ref <branch>
```

Wait for each workflow run to finish before dispatching the next repetition at
the same commit. The workflow also runs memory benchmarks; exclude those results
when assessing CPU repeatability. Check that every repetition has all expected
CPU results, rather than inherited results from an earlier run.
Compare each benchmark's minimum and maximum across repetitions; keep input data,
navigation/request counts, builds, dependencies and Node version fixed when
testing runtime configuration changes.
