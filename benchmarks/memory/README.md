# Memory Benchmarks

Dedicated memory benchmarks for TanStack Router / Start, measured with the
CodSpeed **memory instrument** (`mode: memory` in
`.github/workflows/benchmarks.yml`). The workflow runs on every
push to `main` except docs/examples/e2e-only pushes: CodSpeed compares a PR
against the run on its merge-base commit, and a main commit without a run makes
CodSpeed silently fall back to an older base — a single outlier base run then
flags phantom regressions on every PR until the next run lands. (Falling back
across a docs-only commit is safe: the previous run's benchmark-relevant code
is identical.) Two separate benchmarks:

- `server/` (`@benchmarks/memory-server`) — React/Solid/Vue Start apps, requests against
  the built server handler (`handler.fetch`), Node environment.
- `client/` (`@benchmarks/memory-client`) — router-only React/Solid/Vue apps in jsdom.

These deliberately do **not** reuse the CPU scenarios in `benchmarks/ssr` and
`benchmarks/client-nav`: memory benches need their own iteration counts,
payload sizes, and route shapes, and tuning those must never shift the CPU
baselines. Each scenario keeps a framework level (`react/`, `solid/`, `vue/`)
so framework ports can be added without renames.

## Layout

```text
benchmarks/memory/<server|client>/
  package.json                  Nx targets: build:<framework>, test:perf:<framework>, test:flame:<framework>, test:types
  bench-utils.ts                seeded LCG (+ sequential request loop and native benchmark options on the server side)
  vitest.<framework>.config.ts  aggregates scenarios/*/<framework>/vite.config.ts
  scenarios/<scenario>/<framework>/
                                one isolated app per scenario + setup.ts + memory.bench.ts + memory.flame.ts
```

One app per scenario; apps and bench names are stable once landed (CodSpeed
continuity). Never grow an existing scenario for a new case — add a scenario.
`setup.ts` imports the built app and exports the concrete workload;
`memory.bench.ts` registers it with Vitest's `bench` test fixture, and
`memory.flame.ts` runs the same workload through the Flame profiler.

## What is measured

Most scenarios measure the **JavaScript heap that is still in use after their
work**. [`retainedBench`](./retained.ts) collects garbage before and after the
workload and takes the difference:

- Client: from before the app opens until the scenario is over. The app is still
  open.
- Server: from before the first request until the last one was answered. Most
  responses were read, but the last clients still have to read theirs.

A result therefore contains an open app or some open requests, and everything
that the finished work left behind. Compiled code does not count.

CodSpeed only sees memory from `malloc`, which V8 does not use for JavaScript
objects. The workload runs in `beforeEach`, and the measured call allocates one
buffer that is as large as the retained heap. CodSpeed reports the size of that
buffer, and its flame graph shows nothing else. To find the cause of a change,
run the benchmark on both revisions, call `writeHeapSnapshot()` of `node:v8` at
the end of `beforeEach`, and compare the snapshots.

The three `peak` scenarios measure native memory instead: the highest amount of
live `malloc` memory while the server answers one large request. Buffers and
native strings count, JavaScript objects barely move it.

## How a benchmark runs

- CodSpeed calls a benchmark seven times to warm up and measures the eighth
  call. Every call starts with a new app, or with new requests to the same
  handler. Module-level counters and random generators keep generated URLs unique
  across calls.
- The measured function and the workloads must be `async` functions. CodSpeed's
  Vitest 5 provider awaits only `AsyncFunction`s; a plain function that returns
  a promise would be measured only up to its first suspension.
- Timers and the event loop get time to run before every collection. Solid
  completes a response from a timer, React keeps a finished request until the
  event loop has turned, and promise chains can keep `WeakRef` targets alive
  through a collection in the same job.
- Do not force GC inside a workload or poll `heapUsed` to choose how much work
  to do.
- A result needs a large enough base, or a few hundred bytes already look like a
  regression. Redirects and server functions keep little memory, so these
  benchmarks make more requests and leave more of them open.
- Error-path cases use separate isolated workers so one case's module and
  allocator history cannot contaminate the next case.
- Keep each `peak` benchmark under **~1.5M allocations** (instrument overhead
  grows past 2M).

## Worker settings

CI runs the memory suites on `ubuntu-24.04-arm`. In memory mode, CodSpeed
6.1.1 supplies `--always-sparkplug`, `--no-maglev` and `--no-minor-gc-task`
on Node 26. Together with [`memoryConfig`](./runtime.ts), which also applies to
local runs, the effective profile includes the following flags:

- `--expose-gc`
- `--invocation-count-for-feedback-allocation=4` (only `retained`)
- `--minor-ms` (only `peak`)
- `--no-maglev`
- `--no-flush-bytecode`
- `--no-minor-gc-task`
- `--no-incremental-marking`
- `--initial-old-space-size=512`

`--invocation-count-for-feedback-allocation=4` compiles Node's own functions
during the warmup, like in the [CPU benchmarks](../README.md#worker-runtime).
Without it, some processes compiled one more function in the measured call.

The rest of this section is about native memory, which all scenarios measured
when these figures were recorded. Now only the `peak` ones do.

CodSpeed counts all processes of a run together, including Vitest's main process.
V8 marks garbage there in small steps, also while the process is idle because a
worker is measured. That takes 260–780 KiB: in
[a controlled run](https://app.codspeed.io/TanStack/router/runs/6b26783870bd5b0d9d48a530),
one collection during the measured call raised a peak from 131 to 403 KiB.
`memoryConfig` sets `--no-incremental-marking` for the main process, too. V8 then
only collects there when that process needs memory itself, for example while it
loads the modules of the next worker.

`--minor-ms` replaces V8's default young-generation Scavenger with mark-sweep.
With the Scavenger, CI runs of identical code put many peaks on one of a few
levels 4–27% apart (for example `mem server error-paths error (vue)` at 129.7
or 135.0 KiB, `mem client mount-unmount (solid)` between 100 and 127 KiB). The
level was picked per process, even on the same machine, and CodSpeed compares
one run against one baseline run, so unrelated PRs averaged about three false
memory flags each. With `--minor-ms` and the concurrent redirect batch, five CI
runs on six CPU models kept every peak within 1.3%. It also raises absolute
peaks, because the collector's marking state is malloc'd.

The `retained` scenarios do without the flag: the Scavenger also removes the
forwarding objects that V8 creates for equal strings. With `--minor-ms`, those
stayed alive in some processes, which moved `preload-churn` by up to 3%.

`--jitless` was removed after repeated CI comparisons. Ten unchanged-commit
repetitions with the last four flags kept all 48 peak-memory results within 1%
(worst spread: 0.834%). With JIT enabled, all 16 subsets of the four flags were
tested. Removing bytecode, minor-GC-task, incremental-marking, or heap-budget
overrides from this profile produced worst client peak spreads of 6.616%, 2.714%,
2.109%, and 10.669%, respectively. Smaller combinations also exceeded 1% in at
least one tracked metric. This supports retaining the four-flag profile; it does
not establish that every override is required in every individual scenario.

A server-only heap-budget profile initially passed five repetitions, but further
confirmation produced a 24.46% server peak outlier. That configuration was
rejected. Allocated bytes and allocation counts remain imperfectly repeatable:
a client confirmation with the retained four flags showed a 6.77% allocated-byte
spread and a 5.91% allocation-count spread. Client peaks remained within 0.834%
across all 15 observations with the retained profile. Experiment details and CI runs are recorded in
[PR #8260](https://github.com/TanStack/router/pull/8260).

These settings trade production GC behavior for repeatable regression signals.
They suppress bytecode reclamation and change collection scheduling. The 512 MiB
initial/minimum old-generation allocation budget can postpone automatic full
collections. This does not preallocate 512 MiB, and the smallest sufficient budget
was not determined. Results describe this controlled worker profile, not a
production application's absolute memory footprint.

CodSpeed's `--no-opt` only disables TurboFan on Node 24 (V8 13); Maglev still
compiles. Under CodSpeed's `--predictable` there is no background compilation,
so Maglev compiles run synchronously inside whichever request triggers them, and
the forced GC before the measured call can discard optimized code so recompiles
land inside the measured window. Maglev's malloc'd Zone scratch (32 KiB
segments) then dominates allocation metrics, and its size depends on
per-process feedback state. `--no-maglev` was added for this: the bimodal
+32,792 B / +1 allocation in `mem server error-paths unmatched (react)` was one
Maglev Zone segment allocated while compiling React Fizz's per-request stream
`write` closure, and compiler scratch made up ~97% of that bench's allocated
bytes. Retained-object measurements are unaffected because Zone memory is freed
after each compile. The repeatability figures above predate this flag.

## Local SSR route-cache diagnostic

From the repository root, build the workspace packages and run the probe:

```sh
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/router-core -t build --skipRemoteCache
node benchmarks/with-machine.ts memory -- node benchmarks/router-core/ssr-cache.ts
```

Each row pair compares unique `/items/$id` paths with one repeated path in
separate production Node processes. `load` uses a fresh server router per
request, one shared route tree and the same changing query in both runs.
`match` isolates the three pathname lookups on one router without loading
or rendering.

`difference` subtracts repeated-path growth from unique-path growth in
post-GC `heapUsed` bytes during cache fill (480–800) and after multiple
turnovers (3,000–8,000). After sampling, the paths from requests 1 and
3,000 should miss only in the unique runs; the newest should still hit.
Growth concentrated in the first window is consistent with bounded cache
fill. Repeat noisy runs before investigating sustained late growth with
heap snapshots. These are observations, not a leak test or CodSpeed native
peak measurements.

## Scenarios

### Server

| Scenario                | Measures | Exercises                                                 |
| ----------------------- | -------- | --------------------------------------------------------- |
| `request-churn`         | retained | cross-request retention in document SSR (unique URLs)     |
| `server-fn-churn`       | retained | retention in the server-function RPC path                 |
| `error-paths`           | retained | redirect/notFound/error/unmatched paths pinning contexts  |
| `aborted-requests`      | retained | dangling streams/listeners after mid-stream client aborts |
| `peak-large-page`       | peak     | per-request peak scaling with page size                   |
| `streaming-peak`        | peak     | streaming buffering O(document) instead of O(chunk)       |
| `serialization-payload` | peak     | double-buffering / string-copy blowups in dehydration     |

### Client

| Scenario                  | Measures | Exercises                                                |
| ------------------------- | -------- | -------------------------------------------------------- |
| `navigation-churn`        | retained | per-navigation retention at steady state                 |
| `unique-location-churn`   | retained | unbounded href/search-keyed caches (never-repeated URLs) |
| `preload-churn`           | retained | preload-cache eviction not releasing memory              |
| `loader-data-retention`   | retained | departed routes' loader data staying pinned (gcTime 0)   |
| `mount-unmount`           | retained | router instances not collectable after dispose           |
| `interrupted-navigations` | retained | superseded navigations retaining closures/contexts       |

## Conventions

- Strictly sequential work: at most one request/navigation in flight. A server
  response is fully consumed before the next request, except for the last ones,
  which stay open. Pairing a single navigation with its render signal via
  `Promise.all([navigate, rendered])` is fine — never overlap distinct work
  items.
- Randomness only via the seeded LCG in `bench-utils.ts`. Deferred streaming
  uses counted zero-delay timer hops to stage work. Timers still depend on the
  event loop, so validate repeatability on CI instead of assuming deterministic
  ordering from a zero delay alone.
- Sanity assertions run once at module load and throw on wrong
  status/markers, so a bench can never silently measure the wrong thing.
- Server requests follow `benchmarks/ssr` conventions: document GETs send
  `accept: text/html`, server-fn requests send `sec-fetch-site: same-origin`
  with bodies precomputed at module level.
- Client apps export `mountTestApp` from `app.tsx`; benches import the built
  `dist/app.js`; navigations use `replace: true`; unmount does full teardown
  (framework root, `__TSR_ROUTER__`, `history.destroy()`); large loader payloads
  are never rendered into the DOM.
- `NODE_ENV=production` everywhere (the Nx targets set it).

## Local SSR retention diagnostic

Run `pnpm benchmark:memory:server:retention` from the repo root. It reserves the
machine, builds the React `request-churn` app through Nx and starts a separate
Node process with `--expose-gc`. This runs outside CodSpeed and CI. It writes
no heap snapshots and reports only counts, request numbers and one heap size.

The diagnostic observes the request's router during dynamic Early Hints and
checks that SSR cleanup settled after the workload drained the responses.
Each row shows how many tracked objects survived several collections across
event-loop turns and the oldest surviving request number. The first row
deliberately holds router #1; the second releases it without sending more
requests. Compare the next two batches for growth. If only the latest object
survives, the last row shows whether one more untracked request displaced it.

The line below the table is the heap each request leaves behind while only
minor collections run. V8 allocates getters of object literals and functions
assigned to a property in the old generation, so everything they hold stays
until the next major collection. Compare it between two builds.

Missing observations or cleanup invalidate the run. Survivors are clues, not
a pass/fail signal: GC timing varies and the table only covers these objects
in successful React document requests, not retained bytes or native peaks.

## Run

The local flame scripts [reserve the machine](../README.md#coordinating-local-work).
On a shared machine, prefix direct Nx smoke tests and profiles with
`node benchmarks/with-machine.ts memory --` from the repository root.

Run the benchmarks and typecheck the scenarios. The `retained` benchmarks print
their result, so you can compare two revisions without CodSpeed. An absolute
number can differ from the one in CI. The `peak` benchmarks only show that they
work.

```bash
pnpm nx run @benchmarks/memory-server:test:perf:react --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-server:test:perf:solid --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-server:test:perf:vue --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-client:test:perf:react --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-client:test:perf:solid --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-client:test:perf:vue --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-server:test:types --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-client:test:types --outputStyle=stream --skipRemoteCache
```

PR checks select each changed app's `test:types` target, which depends on its
`test:types:client` or `test:types:ssr`. When adding an app, keep both targets.

Local attribution profiling, without CodSpeed CLI/login/sudo/upload, uses
`@datadog/pprof` heap sampling and `@platformatic/flame` only to render the
captured pprof files as HTML/Markdown. These targets rebuild the scenarios with
`--sourcemap true` so the generated profile reports can point back to source;
the normal CodSpeed benchmark builds are unchanged. Local aggregate scripts run
with `--parallel=1`, and scenario `test:flame` targets opt out of Nx parallelism
so profiling workloads do not overlap and bias each other. The Vitest aggregate
configs also set `fileParallelism: false` so benchmark files run sequentially
inside `test:perf:react`.

```bash
pnpm benchmark:memory:server:flame
pnpm benchmark:memory:client:flame
pnpm benchmark:memory:server:flame:solid
pnpm benchmark:memory:client:flame:solid
pnpm benchmark:memory:server:flame:vue
pnpm benchmark:memory:client:flame:vue
```

To profile one scenario, run its `test:flame` target directly:

```bash
pnpm nx run @benchmarks/memory-server-request-churn-react:test:flame --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/memory-client-navigation-churn-react:test:flame --outputStyle=stream --skipRemoteCache
```

Flame writes reports under the scenario's ignored `.profiles/<timestamp>/`
directory, including `heap-profile-*.html` and `heap-profile-*.md`. The
`memory.flame.ts` entrypoints run the same workload shape as `memory.bench.ts`
but manually start profiling after sanity/setup work and stop it after the
measured workload. Treat these profiles as diagnostic heap-sampling attribution;
they are not CodSpeed memory metrics such as peak memory, allocated bytes, or
allocation counts. The heap sampler is stopped before profile conversion and
Flame report generation, so Flame/pprof report-generation work should not appear
as part of the captured workload. Flame runs do not force GC before profiling;
doing so would perturb the workload and still would not make heap sampling
equivalent to CodSpeed memory metrics.

Clean local Flame profile output with:

```bash
pnpm --filter @benchmarks/memory-server clean:profiles
pnpm --filter @benchmarks/memory-client clean:profiles
```

Client memory benches are useful for regression tracking of router/React/jsdom
integration behavior and native allocation activity. They are not pure
browser-memory measurements, and local Flame attribution can include jsdom,
React DOM, and profiler shutdown frames.

Real memory measurement, locally (requires the CodSpeed CLI, `codspeed setup`
once to install the memory executor, and sudo; **uploads results to the
CodSpeed dashboard** — local runs do not affect PR baselines):

```bash
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-server:test:perf:react
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-server:test:perf:solid
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-server:test:perf:vue
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-client:test:perf:react
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-client:test:perf:solid
WITH_INSTRUMENTATION=1 codspeed run --mode memory -- pnpm nx run @benchmarks/memory-client:test:perf:vue
```

Run the benchmark workflow on an experiment branch:

```bash
gh workflow run benchmarks.yml --ref <experiment-branch>
```

Repeat at the same commit, using distinct branch names if runs should overlap
(the workflow serializes runs on the same ref). Compare all 48 fresh memory
results: 18 client and 30 server. Exclude CPU simulation results, inherited
CodSpeed results, and failed or incomplete repetitions. For each workload, calculate
`100 * (max / min - 1)` across runs for peak bytes, allocated bytes, and
allocation counts; aggregate averages hide unstable cases.

Observed spreads below 1% establish repeatability in the tested sample, not a
bound on future runs. Changes to worker flags or workload lifecycles establish
new measurement baselines.
