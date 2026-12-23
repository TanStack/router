# Client Navigation Benchmarks

Cross-framework client-side CPU benchmarks for:

- `@tanstack/react-router`
- `@tanstack/solid-router`
- `@tanstack/vue-router`

The benchmarks run in jsdom against production builds of real apps, and are
tracked in CI by CodSpeed (simulation mode).

> **Scope:** these benchmarks cover the client router. The hydration
> scenarios also cover DOM hydration and the Router state-restoration path
> used by Start. Start-specific entry-point initialization, streamed payload
> arrival and client server-function calls are not included. Server request work
> is covered by `benchmarks/ssr`.

## Layout

- `react/`, `solid/`, `vue/` - baseline benchmark (mixed navigation loop) + Vitest config
- `baseline-setup.ts` - the ten-step mixed navigation lap and its warm-up assertions, shared by all three frameworks
- `vitest.react.config.ts`, `vitest.solid.config.ts`, `vitest.vue.config.ts` - per-framework aggregate configs that run the baseline first, then scenario projects
- `scenarios/harness.ts` - shared scenario runner (mount, link-click steps, `onRendered` synchronization)
- `scenarios/<scenario>/shared.ts` - framework-agnostic scenario definition (workload data, step sequence, assertions, bench options)
- `scenarios/<scenario>/<framework>/` - isolated scenario apps

Scenario app layout:

```text
scenarios/<scenario>/<framework>/
  vite.config.ts
  speed.bench.ts
  speed.flame.ts
  setup.ts
  project.json
  tsconfig.json
  src/
    main.tsx
    routeTree.gen.ts
    routes/
```

Navigation scenario apps use file-based routing (`@tanstack/router-plugin`) with a
generated `routeTree.gen.ts`, like a regular user app. Each scenario uses one
app per framework instead of sharing routes in the baseline app. This keeps
route-tree size and router options isolated so one scenario cannot shift
another scenario's numbers. The existing baseline apps and bench names stay
stable for CodSpeed continuity.

## Scenario Responsibilities

Each scenario isolates one client-side responsibility so benchmark changes can
be attributed to a specific feature area.

| Scenario                                 | Client-side responsibility                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `react/`, `solid/`, `vue/` baseline apps | Mixed navigation loop: path params, search params, route context, and `useParams`/`useSearch`/`useLoaderData` selector subscriptions.                                                                                                                                                                                                |
| `async-pipeline`                         | The router's async pipeline via counted 0ms timer hops: async loaders (transition-held navigation), async `beforeLoad` context, and parallel nested async loaders. Component-level `Await`/Suspense is excluded: React 19 throttles Suspense reveals by ~300ms wall-clock, which is inherently non-deterministic to benchmark.       |
| `control-flow`                           | Loader-thrown `redirect` (including a 2-hop chain), `notFound()` with `notFoundComponent`, loader errors with `errorComponent`, and boundary reset on recovery navigation.                                                                                                                                                           |
| `create-link`                            | Custom Links made with `createLink` around a plain anchor component: each step mounts 300 on the index route, updates them in place with fresh but equal `params` and `search`, or unmounts them. The update takes each adapter's equal-props path: React's memo bail-out, Solid's reactive props, Vue's attrs patch.                |
| `head`                                   | `HeadContent` per-navigation work: nested route `head()` evaluation, title/meta/link dedupe across matches, and head tag DOM updates during navigation.                                                                                                                                                                              |
| `history`                                | History push/replace/back/forward traversal, location masking, registered-but-never-blocking `useBlocker`, and `useCanGoBack`/`useLocation` subscriptions.                                                                                                                                                                           |
| `hydration`                              | Initial DOM hydration: execute the SSR payload, restore `beforeLoad` context and loader data, and hydrate 192 ordinary and eight hash-sensitive Links through their follow-up effects in React and Solid.                                                                                                                            |
| `link-churn`                             | Links that depart, stay and mount: 30 `/hub` layout Links stay while 100 `/hub/list` leaf Links leave (alone, or with the layout to `/other`) and remount on return; a search-only change rebuilds updater and `to="."` Links. Unlike `links`, whose root-layout Links never depart.                                                 |
| `link-mount`                             | Link setup and teardown without navigation: each step synchronously mounts or unmounts 300 Links on the index route, half plain `to="/about"` and half `to="/posts/$postId"` with `params`, `search` and `activeProps`. Runs with the default `defaultPreload: false` and again with `'intent'`, which attaches the intent handlers. |
| `links`                                  | Per-navigation cost of ~200 mounted `<Link>`s: link prop building, active-state recompute across `activeOptions` variants, `activeProps` swaps, and `useMatchRoute` probes (the `MatchRoute` component is avoided: vue-router's implementation leaks one subscription per render).                                                   |
| `loaders`                                | Client loader dispatch: always-stale re-runs (`staleTime: 0`), cached revisits (reloaded in the background once per lap after the `invalidate` step, and published within the step), `loaderDeps`-keyed caching, `router.invalidate()`, and `useLoaderData` selectors.                                                               |
| `mount`                                  | Cold start: `createRouter` (route-tree processing) + first render + initial `router.load()` + unmount, with a fresh router per mount.                                                                                                                                                                                                |
| `nested-params`                          | Deep nesting (8 dynamic levels): per-level `params.parse`/`stringify`, `beforeLoad` context accumulation across matches, and per-level `useParams`/`useRouteContext` subscriptions. Param values include characters requiring percent-encoding (as do `route-tree-scale`'s), so segment encode/decode paths run on every navigation. |
| `preload`                                | Intent preloading from hover events, programmatic `router.preloadRoute`, deterministic preload cache behavior (`defaultPreloadStaleTime: 0`), and commit-time cache maintenance.                                                                                                                                                     |
| `rewrites`                               | Composed client-side location rewrites: router `basepath` plus a locale input/output rewrite pair, running on every href build and location parse (the client analog of the SSR `rewrites` scenario).                                                                                                                                |
| `route-tree-scale`                       | Route matching and link-target resolution on a wide (~40 route) tree mixing static, dynamic, prefixed-param, splat, pathless-layout, and route-group paths, with `autoCodeSplitting` enabled so navigations also resolve lazy route chunks.                                                                                          |
| `search-params`                          | `validateSearch` execution, search middlewares (`retainSearchParams`/`stripSearchParams`), functional search updaters, structural sharing, and `useSearch` selector subscriptions.                                                                                                                                                   |

## Conventions

The hydration scenario has the separate lifecycle described below. The other
scenarios follow these navigation/mount conventions:

- Apps are built with `NODE_ENV=production` (`minify: false`) into `dist/app.js`; benches import the built bundle, so production package builds and production JSX output are measured, not dev transforms.
- Navigation uses real `<Link>` clicks unless a step measures the imperative API. The harness supplies fresh memory history except for `history`, which exercises browser history. It caches persistent links at mount and queries route-local links marked `transient` on each click.
- Each benchmark iteration advances a fixed, circular sequence of steps; every navigation awaits the router's `onRendered` event, so render work is included and steps cannot overlap. A navigation that leaves work running after `onRendered`, such as the background reload of a stale cached match, also takes a fixed number of event-loop turns (`settleHops`), as `hover`, `preload` and `invalidate` steps do. Otherwise the next step races that work, and router revisions that differ by a few microtasks do different work per lap. Steps that leave the location unchanged, like `link-mount`'s, resolve once their render has committed instead. No two consecutive steps may target the same location. `finishBatch` allows four event-loop turns for follow-up effects at the end of each batch.
- Setup runs one warm-up lap through the sequence and asserts each step's observable output (e.g. `document.title`), so a scenario that silently stops doing its work fails instead of reporting a fast time.
- Keep selectors cheap but sensitive to the inputs that change during a lap. Read the selected values in Solid render effects and Vue render functions so the subscriptions stay active. Avoid synthetic checksum loops in selectors and loaders.
- Baselines and navigation scenarios use `benchLifecycle` (`benchmarks/cpu-simulation.ts`) outside timing. CodSpeed simulation and memory modes mount a fresh app per invocation, including warmups. Plain `vitest bench` keeps one app per warmup/run phase. Teardown removes the router's `scroll`, `pagehide`, and `pageshow` listeners and disposes the history. Bench functions must be `async` functions, because CodSpeed's Vitest 5 provider awaits only `AsyncFunction`s.
- Determinism: no wall-clock timers (async work is resolved promises or counted `setTimeout(0)` hops), `staleTime`/`gcTime` only ever `0` or effectively-infinite, no `Math.random`/`Date.now` in the measured loop. Scroll restoration uses `getScrollRestorationKey: (location) => location.pathname` so its cache stays bounded (the default random per-entry key grows one cache entry per push navigation). The `mount` scenario opts out of `scrollRestoration` entirely and destroys its history on unmount — both register page-lifetime globals that would leak across its mount/unmount loop.
- Push-only step laps grow jsdom's session-history entry list over a run (jsdom never truncates entries behind the current index). Per-push cost stays O(1) so timings are unaffected; only the `history` scenario needs — and has — a lap that is depth-stationary.
- Calibration: pick per-iteration step counts so a bench's `vitest bench` run stays roughly between 8 and 30 seconds (long enough to average out, short enough for CI).

## Run

The [local CPU runner](../README.md#local-cpu-benchmarks) builds through Nx
before running all apps, one framework or a single benchmark file:

```bash
pnpm benchmark:client-nav
pnpm benchmark:client-nav --framework react
pnpm benchmark:client-nav scenarios/loaders/solid/speed.bench.ts
```

Run framework-specific flame benchmarks (10 second loop, profiled with `@platformatic/flame`, forced to `NODE_ENV=production`):

```bash
# baseline
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav:test:flame:react --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav:test:flame:solid --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav:test:flame:vue --outputStyle=stream --skipRemoteCache
# scenarios
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav-<scenario>-<framework>:test:flame --outputStyle=stream --skipRemoteCache
```

Typecheck benchmark sources (baseline + scenarios):

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav:test:types --outputStyle=stream --skipRemoteCache
```

## Hydration

`scenarios/hydration/{react,solid}` provide the same initial-hydration
workload: 192 ordinary Links, eight hash-sensitive Links, and three matched
routes with three `beforeLoad` contexts and two loader results. The server URL
has no fragment; the client URL has `#details`, matching half of the hash-sensitive Links.

```bash
pnpm benchmark:client-nav scenarios/hydration/react/speed.bench.ts
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav-hydration-react:test:unit --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/client-nav-hydration-react:test:types:client --outputStyle=stream --skipRemoteCache
```

Replace `react` with `solid` to run the other adapter.

The build generates static HTML and its real Router SSR bootstrap scripts once
with `createRequestHandler` and the adapter's streaming renderer. Generation
fully consumes the response and runs outside the CodSpeed action. The measured
worker only reads these artifacts; it does not import a server renderer or start a server.

Each invocation uses a fresh jsdom window and a fresh evaluation of the complete
production client bundle in that window's realm. HTML parsing, bundle evaluation,
and the initial document lifecycle finish in untimed setup. This resets module
state as well as the DOM, avoiding cached hydration promises and cross-realm
payload objects. The bundle and bootstrap scripts are compiled once, so this
measures a fresh application with warm code, not JavaScript download/parse cost.

The timed region executes the serialized payload, creates the router and its
small code-based route tree, calls the public client `hydrate` API, and hydrates
the existing DOM with the framework's native renderer:

- **React:** a separate completion component signals from its post-hydration
  effect, after the same snapshot transition as hash-sensitive Links. The harness
  awaits that signal and two idle React scheduler turns, then checks the expected
  active links. The window's `performance.now()` is frozen, so React's
  scheduler yields only to paint after commits, not after 5 ms of wall time, which CPU
  instrumentation stretches by a runner-dependent factor. Each sample therefore
  uses the same number of scheduler tasks. `Date.now()` is unchanged. A
  60-second watchdog fails a sample that never settles.
- **Solid:** execute the native hydration bootstrap and retain the server's
  component/key hierarchy. Wait for mount, the router's rendered event, active-link
  effects, and two idle turns. DOM identity assertions include every workload
  element so template fallback cannot silently replace server nodes.

Solid bounds settlement to 100 turns. Ending at the hydration call or the
first mount would miss post-hydration Link updates.
Timer turns use `setImmediate`; scrolling is a no-op
because this is CPU simulation rather than browser layout/paint measurement.

Untimed assertions verify restored contexts and every loader row, zero client
`beforeLoad`/loader calls, expected hrefs/active state, original DOM-node identity,
working event handlers, and absence of hydration errors. Root unmount, pending
task cancellation, and window disposal also run outside measurement. Diagnostic
tests count Link renders or reactive evaluations and check they stop before the
measured region ends; counting is disabled in the timed workload.

The bench's own `beforeEach`/`afterEach` hooks prepare and dispose every
sample outside timing, in both CodSpeed and ordinary Vitest runs. Per-phase
setup would let later iterations reuse an already hydrated document. The
hydration unit tests cover repeated fresh-state setup.

Each scenario is included in its framework's aggregate build and CodSpeed run.
Land the benchmark independently to establish main's baseline before comparing a
hydration optimization. Regenerate each revision's artifacts with identical
fixture data and dependencies; do not pin an old hydration wire format forever.

The React project also renders a smaller document with 32 memoized `useMatch`
readers. These cases hydrate through `RouterClient` in a fresh realm, unlike
the mixed-Link case which calls `hydrate` directly. The `from` and `nearest`
cases select the same team ID from the parent and current match respectively.
A React-only control hydrates the same markup
and handlers with fixed data and a Suspense boundary, without bootstrap scripts
or a router. It provides a reference for the whole fixture, not the cost of a
single hook. Unit tests count renders; the benchmarks check the loaded selection,
click handlers and original DOM nodes after timing.

The `bound` cases use `getRouteApi(...).useMatch()` for the same parent,
with a selector and, for hydration only, without options.
Render cases measure five first display-mode changes per invocation. Setup
hydrates five independent documents before timing. Each click updates all 32
rows and settles before the next document's click. This keeps the first update
on every tree while reducing the impact of one-off costs in a single simulation
sample. The `5 fresh documents` results are batch totals, not comparable to
the previous single-click series.
Update cases instead change the leaf's `loaderDeps` or navigate to a sibling
with the same component, keeping the selected team ID unchanged. The nearest
readers can render again when the sibling changes their route context. A
separate test changes the team ID to check that all readers still update.

The lazy cases preload `lazyRouteComponent` on the server and check its HTML
against the eager render. The client holds a fresh import for four scheduler
turns. Unit tests also cover a pre-resolved wrapper and fresh zero- and
one-turn imports. One benchmark waits for the document shell's layout effect,
then finishes and verifies leaf hydration outside timing. The other includes
the leaf layout effect and scheduler settlement. React may commit both before
the first benchmark resumes. These cases don't measure download time or paint.

## Isolated route-tree construction

`scenarios/route-tree-scale` measures navigation over an existing tree, not
construction. `scenarios/mount` includes construction but also rendering and
loading. To isolate initialization, use the core construction benchmark:

```bash
CI=1 NX_DAEMON=false pnpm nx run @tanstack/router-core:test:unit --outputStyle=stream --skipRemoteCache -- bench tests/route-tree-construction.bench.ts --run --testNamePattern=1000.routes --reporter=json --outputFile=/tmp/route-tree-construction.json
```

It covers 100, 1,000, and 10,000 static, dynamic, nested, or mixed routes.
The processing-only case creates fresh route objects in an untimed
`beforeEach`, then measures `processRouteTree` and `route.init`. A separate
case includes route-object creation. Neither case measures first interpolation
or navigation. Remove the name filter to run all sizes. Compare identical
benchmark sources in separate checkouts and repeat fresh processes; a cached
router or repeatedly initialized tree is not a construction baseline.

## React Link matrix in CodSpeed CI

`link-mount`, `link-churn` and `links` each run four additional React
workers against `@tanstack/react-router/future`. The existing workers,
including string intent mount, keep their benchmark names and original
inline props. Churn and grid also run a legacy `defaultPreload: 'intent'`
worker. Compare legacy off with `future active` and legacy intent with
`future active-intent`. Plain and intent-only do less work: they have no
active matching, so they aren't equivalent replacements for those controls.

| Worker suffix          | Active behavior                                 | Preload                   |
| ---------------------- | ----------------------------------------------- | ------------------------- |
| `future plain`         | None                                            | Off                       |
| `future active`        | Hoisted `activeLink` matching the row's options | Off                       |
| `future intent`        | None                                            | Hoisted 50 ms intent plan |
| `future active-intent` | Same as active                                  | Same as intent            |

The production builds use the same route sources. Vite resolves the
original Link in `dist/app.js`, and specializes the experimental JSX in
`dist/plain/app.js` and `dist/active/app.js`. Each worker loads one app,
selects its router default before mounting and runs the original lap.
Keep each case in its own `*.bench.ts` file to isolate JIT feedback.
Warm-up checks the selected build, hrefs, active output and focus/blur
dwell scheduling and cancellation. Timings cover **binding and teardown**,
not waiting for intent or running a speculative loader.

Run the matrix locally with the same file selection as CI, using walltime
on hosts without simulation:

```sh
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/client-nav-link-mount-react @benchmarks/client-nav-link-churn-react @benchmarks/client-nav-links-react -t build:client --skipRemoteCache
cd benchmarks/client-nav
node ../with-machine.ts build -- env NODE_ENV=production WITH_INSTRUMENTATION=1 codspeed run -m walltime -- ./node_modules/.bin/vitest bench --run --mode benchmark --config ./vitest.react.config.ts --no-file-parallelism scenarios/link-mount/react scenarios/link-churn/react scenarios/links/react
```

For paired revisions, select an original `speed.bench.ts` or filter to
legacy test names when comparing against a revision without the experimental
module. A future comparison requires that module in both revisions. The
runner pins the workload but builds each revision's own Link.

## Opt-in React Link performance suite

`link-performance/` contains the full client-navigation and SSR workloads for
focused Link work. The [React SSR CodSpeed job](../ssr/README.md#react-links)
also runs a subset in isolated workers. Use the dedicated targets below for
all 13 destinations, or `-t` to narrow both SSR implementations to the same cases.

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/react-link-performance:test:perf:client --outputStyle=stream --skipRemoteCache -- --run
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/react-link-performance -t test:perf:ssr test:perf:ssr-future --parallel=1 --skipRemoteCache -- --run

# Select a feature and save the normal Vitest JSON report.
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/react-link-performance:test:perf:client --outputStyle=stream --skipRemoteCache -- --run -t "updater|optional|splat" --reporter=json --outputFile=/tmp/link-perf.json
```

The cases cover repeated versus unique destination params, updater functions,
relative/inherited values, search middleware chains, param stringification,
optional and splat segments, encoding, masks, basepath/rewrites, and active
props with structured search. These exercise different costs: cache hits and
misses, parameter cloning, callbacks, middleware traversal, URI encoding,
building masked/public locations, active-state comparisons, and prop merging.
Existing preload, mount, and route-tree-scale scenarios remain responsible for
those separate workloads.

- **Client:** 200 persistent measured Links, four control Links, and eight
  completed navigations per timed batch. The existing client harness checks
  hrefs and active state during its untimed warm-up lap. Control navigations
  replace the history entry, keeping history size constant. Post-measurement
  assertions also check that the measured anchors stayed mounted.
- **SSR:** four fresh-router requests per timed batch, each rendering 200
  measured Links through `RouterProvider` and `renderToString`. Router creation,
  `router.load()`, rendering, and history cleanup are included. This isolates
  Router SSR Link work, not Start HTTP handling, dehydration, or streaming.
  HTML assertions run outside the timed batch. `test:perf:ssr` keeps the
  legacy `SSR Links:` rows. `test:perf:ssr-future` runs `SSR future active Links:`
  in a separate process with matching active classes and `aria-current`.
  The four navigation controls always use legacy Link. The active-props case
  keeps legacy callbacks and reuses five corresponding `activeLink` behaviors.
- Both use the same code-based workload definitions and production JSX/library
  builds. The regular Vitest entry points use at least 100 warm-up iterations,
  one second of warm-up time, and five-second measurement windows. The client
  and server bundles assert their resolved `isServer` environment. React and
  React DOM remain external so comparisons can share the same renderer runtime.
  These bundles are Node-hosted (jsdom for client mode), not browser deployments.

Run the gate tests and typecheck separately:

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/react-link-performance:test:unit --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/react-link-performance:test:types --outputStyle=stream --skipRemoteCache
```

For before/after comparisons, use identical benchmark files and dependencies
on both refs, build each ref through its Nx targets, and alternate fresh
Vitest processes. Report the actual refs, per-case means and relative margins
of error; rerun noisy or borderline results with `-t` rather than interpreting
a small difference as a proven speedup. Client and SSR times have different
batch units and should not be compared directly.

### React Link preload reconciliation

`client-preload` times two synchronous rerenders of 200 mounted React Links
without navigating. Changing `data-pass` forces every Link past memoization.
Compare disabled preloading with a hoisted `preloadPlan`, an equivalent inline plan,
and an inline plan alternating the idle timeout between 1 and 2 seconds.
All plans use a 50 ms hover delay. Untimed checks verify the same anchors
updated in place and one shared idle wakeup stays pending (none if disabled).
Only a changed timeout replaces the wakeup. The rerender harness never delivers idle
callbacks and checks that unmount cancels the last one.

`idle product code dispatch` separately measures the synchronous work of
delivering all pending idle callbacks for 100 distinct product URLs sharing
one split loader. Each iteration mounts fresh Links and a fresh router before
timing. The untimed preflight lets imports settle; each iteration checks
for one import and no loader executions. This excludes browser scheduling, network time and promise
settlement; it is not a measure of the main thread's available idle time.

The parent-only control leaves all other Link props stable and counts
renders with a stable child function. Untimed checks require only the initial
200 renders for disabled, prepared and equivalent inline plans. This
isolates plan construction and the memo bailout from forced reconciliation.

```bash
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/react-link-performance -t test:perf:client-preload --skipRemoteCache -- --run
```

### React Link preload SSR

The separate `ssr-preload` entry times one render of 200 Links on a loaded
router. The legacy Link and `createLink` controls use `false` or `'intent'`.
The future Link and forwarding `as` host use disabled, inline or hoisted
`preloadPlan({ code: idle(), data: hover() })`. Disabled turns off preloading,
not active matching. The separate CI plain control turns both off. Each case checks hrefs and
current-page counts before timing and stable HTML afterward. The original
`ssr` entry needs no trigger exports.

Build only this entry, then run its ten cases with CodSpeed:

```bash
node benchmarks/with-machine.ts build -- env CI=1 NX_DAEMON=false pnpm nx run-many -p @benchmarks/react-link-performance -t build:ssr-preload --skipRemoteCache
(
  cd benchmarks/client-nav
  node ../with-machine.ts build -- env NODE_ENV=production WITH_INSTRUMENTATION=1 NODE_OPTIONS=--disable-wasm-trap-handler codspeed run --mode simulation -- ./node_modules/.bin/vitest bench --run --mode benchmark --config ./link-performance/vite.ssr-preload.config.ts
)
```

For the existing `shared-params` baseline and candidate use `build:ssr`,
`vite.ssr.config.ts` and append `-t 'Shared string params'` to Vitest.
Compare those results only to each other: they include four complete requests.

### Paired Link catalog (CodSpeed walltime)

Use this for rendering changes, not click-to-paint or full requests. Build
`build:client` and `build:ssr` with the **same benchmark sources** on both
revisions. Neither imports experimental triggers. Also build `build:client-preload`
on the candidate for a separate hoisted `intent({ delay: 50 })` plan. Copy the
baseline `client` and `ssr` output directories into `dist/original/` under
the candidate's `link-performance/` so all bundles share one production React.

```bash
cd benchmarks/client-nav
for replica in 0 1 2 3; do
  for side in ssr client; do
    node ../with-machine.ts build -- env NODE_ENV=production WITH_INSTRUMENTATION=1 \
      LINK_BASELINE="$PWD/link-performance/dist/original" LINK_REPLICA="$replica" \
      codspeed run -m walltime -- ./node_modules/.bin/vitest bench --run \
      --mode benchmark --config "./link-performance/vite.$side.config.ts" || exit 1
  done
done
```

Each process loads the original twice (`base` and independent `control`)
and the candidate's original Link (`current`). The fourth arm is the
future Link with matching enabled and a prepared plan or disabled
preloading on the client, or an independent candidate control on the server.
The four orders balance positions. Compare the same operation and mode **within** each process.
Use `summarizeRatios` in `statistics.ts` on the four current/base ratios,
control/base for A/A and prepared/current for opt-in versus legacy intent.
Report which CodSpeed statistic you used. A/A drift limits what small
differences can mean; an interval crossing zero does not prove parity.

The catalog renders ten product Links with distinct search and loader
dependencies. SSR measures `renderToString` on a loaded router. Client
cases time a mount into an empty root, a parent update with fresh JSX and
one changed label, replacement of five of the ten products, and focus or
blur on the second anchor. Each case resets outside the timed region.
The harness checks hrefs, markup, anchor retention, cancellation and one
load after a 50 ms dwell. Focus measures scheduling, not the delay, loader
or navigation. SSR has no live prepared bindings.

Repeat the client `-t 'update intent'` comparison with `LINK_INLINE=1`
to replace the prepared arm with an equivalent plan constructed inside
each row. This measures both construction and reconciliation. Keep the
same four replica orders for each comparison.

Use `LINK_TEXT=1` for stable text children instead of fresh JSX. Keep the
same setting for all arms and run each comparison in a fresh process.
Stage prior builds under the same installation, just like the baseline.

To compare two plan implementations against the same main and A/A controls,
also set `LINK_PRIOR` to the previous production `dist` directory containing
`client-preload/app.js`. This replaces the client `current` arm with `prior`,
using its own prepared plan (or `prior-inline` for `LINK_INLINE=1` updates).
Use `-t 'update intent'` to include all four arms. Compare each process's
candidate median to its own prior and main medians before summarizing ratios;
the many rounds within a process are not independent replicas.

### Stable paired comparisons

For regression decisions, prefer the paired runner over a whole-file Vitest
run. It starts a fresh process for every case and repetition, avoiding JIT
feedback from earlier cases. Inside each process, both revisions share the
same production React installation but have separate router/app modules and
router instances. Initialization order alternates between repetitions.
Built snapshots are staged under `node_modules/.cache` so the TypeScript
harness loader does not transpile their emitted JavaScript a second time.

```bash
# Build the baseline using these same benchmark sources in its own checkout.
# --baseline points to that checkout's link-performance/dist directory.
pnpm nx run @benchmarks/react-link-performance:test:perf:stable -- \
  --baseline /path/to/baseline/benchmarks/client-nav/link-performance/dist \
  --outputJson /tmp/paired-links.json

# Narrow a comparison, or increase independent process repetitions.
pnpm nx run @benchmarks/react-link-performance:test:perf:stable -- \
  --baseline /path/to/baseline/benchmarks/client-nav/link-performance/dist \
  --mode ssr -t "middleware|unique-params" --repeats 6 \
  --outputJson /tmp/paired-links-ssr.json
```

The runner requires Node with `process.threadCpuUsage` (Node 24 works).
It fixes V8 random/hash seeds, warms each variant for at least two seconds
and 100 batches, then alternates ABBA/BAAB blocks calibrated to roughly 500 ms.
Both variants do exactly the same number of batches per block. It records
main-thread CPU time, wall time, and whole-process CPU time; GC during
measurement is not disabled or discarded.

The default is four independent process repetitions. Reported 95% intervals
use their paired log-ratios, not the many correlated batches as independent
samples. A faster/slower verdict requires CPU and wall intervals to agree.
Intervals overlapping zero or disagreeing metrics are inconclusive; narrow
intervals entirely inside +/-2% are reported separately.

An A/A calibration uses the current `dist` directory as `--baseline`. Its
intervals should contain zero before trusting similarly sized A/B differences.
Shared-machine contention can still make small changes unresolved. Do not
interpret a point estimate alone, or an inconclusive result, as proof that
a workload is unchanged.
