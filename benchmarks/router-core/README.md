# Headless TanStack Router benchmarks

These 33 cases isolate CPU work in `@tanstack/router-core`. They use memory
history and reactive `@tanstack/store` atoms, without a DOM or framework adapter.
Use [client-nav](../client-nav/README.md) for rendering workloads.

```sh
pnpm benchmark:router-core
pnpm benchmark:router-core navigation.bench.ts -t 'blocking reload \(16 navigations\)'
CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/router-core -t test:unit test:types --skipRemoteCache
```

The [local CPU runner](../README.md#local-cpu-benchmarks) builds the workspace
dependencies through Nx first. Vitest runs one file at a time in
isolated Node workers. Both Vite and Node select the `browser` condition; Node
loads the built ESM packages directly. Setup supplies `self` and fails unless
`isServer === false` and `NODE_ENV === 'production'`.

Use `coreBench` for synchronous cases and `navigationBench` for the
async workloads. The [CodSpeed registration policy](../README.md#manual-walltime-profiling)
keeps the original test name in both modes. Only manual walltime profiles
add a suffix to the benchmark label. Navigation and preload keep their
per-invocation hooks in every mode.

| File                          | Work per invocation                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `route-tree.bench.ts`         | Construct eight fresh 100-route trees and routers, either mixed or nested.                                                                                      |
| `match-routes.bench.ts`       | Match 64 warm paths or 64 cold paths with nested params, optional and affixed params, or encoded splats and misses.                                             |
| `param-copies.bench.ts`       | Read 64 warm paths with two dynamic params through `getMatchedRoutes`, which returns fresh public params even on cache hits.                                    |
| `optional-matching.bench.ts`  | Match 16 cold paths where a static route competes with a parsing sibling with eight optional segments. Cover static, mixed, optional and tied-suffix winners.   |
| `route-selection.bench.ts`    | Match 16 cold paths: optional params without a match, affixed siblings, nested parsers. Compare 32 links with the current URL or build them with route masks.   |
| `build-location.bench.ts`     | Build 32 links four times: static and dynamic, Unicode and spaces, search middleware, or basepath and output rewrites. Fresh options avoid identity-cache hits. |
| `search-params.bench.ts`      | Parse 256 empty queries, parse or stringify 256 mixed inputs, or run 128 round trips.                                                                           |
| `structural-sharing.bench.ts` | Run 512 unchanged or partially changed `replaceEqualDeep` calls, or 512 mixed `deepEqual` calls.                                                                |
| `rewrites.bench.ts`           | Apply 512 composed input rewrites or parse 256 locations with a basepath and rewrite.                                                                           |
| `navigation.bench.ts`         | Await 16 replace navigations, 16 preloads, or 16 navigations that alternate layout 404s with a valid page.                                                      |

## Cache and loader behavior

Warm matching uses a separate router. Cold routers start with a full
1,000-entry SIEVE cache of throwaway paths. The `matchRoutes` cases rotate
through 32 batches of 64 paths. The optional competition cases rotate through
128 batches of 16 paths, changing a shared store ID to keep the same route
shapes cold. The mixed batch has 12 static and four optional winners. In the
last case every successful optional combination can tie on the final static
segment. All cases check the expected winners outside the measured loop.
For retained heap across server requests, see the
[local SSR route-cache diagnostic](../memory/README.md#local-ssr-route-cache-diagnostic).

Navigation visits all eight destinations before timing. Each lap starts and
ends at `/orgs/globex/projects/delta` and visits every destination twice.
Cached matches are immediately stale (`defaultStaleTime: 0`), and reloads
block navigation (`defaultStaleReloadMode: 'blocking'`). Each lap must finish
with one history entry, 16 loader calls and the last project's successful
loader result. No background reload carries into the next sample.

Preload starts on a separate item. The `beforeEach` hook clears the route
cache **before every invocation**, including warmups and repeated Tinybench
samples. Preloaded results stay fresh indefinitely. After each invocation,
the hook checks both passes: eight successful loads in order, then the same
eight results with no additional loader calls. Neither validation nor history
cleanup is timed.

The not-found lap alternates a `beforeLoad` miss and a loader miss with visits
to a valid sibling, below a layout that has a `notFoundComponent`. After each
lap, the harness checks that the layout kept its loader data on all 16
navigations and carried a not-found error only for the two missing posts.

## Local SSR promise counts

From the repository root, build the dependencies on each revision, then run
the probe in a fresh Node process without the `browser` or `development` condition:

```sh
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/router-core -t build --skipRemoteCache
NODE_ENV=production node benchmarks/router-core/ssr-promises.ts
```

The JSON reports V8 promise creations (`init`) and reaction jobs (`before`)
per `router.load()`, **after subtracting** the reported `externalAwait`
control (awaiting an already resolved promise). Depth counts routes below
the root. Compare no loaders, a synchronous leaf loader and alternating
sync/async loaders on the same Node version.

Each case warms up once, then checks 100 fresh routers against one shared
tree. Setup, validation and cleanup are outside the hooks. Counts must agree
across requests; unrelated promise activity in the isolate can skew them.
This is a diagnostic, not a timing benchmark or a CodSpeed series.
