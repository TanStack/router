# Browser navigation benchmark harness: plan

Status: v4, converged and implemented. Both reviewers reported CONVERGED after review rounds 1–3 (see §18); implementation notes are in §19.

A local-only, real-Chrome benchmark for TanStack Router client-side
navigation (React only for now). It answers one question: "does this change
make clicking a `<Link>` until the new route is painted faster or slower in a
real browser?". It also explains where the time goes. It complements the
jsdom/CodSpeed suite in `benchmarks/client-nav/`, which cannot see browser
task scheduling, frames, or paint.

Motivating bug: [#9064](https://github.com/TanStack/router/issues/9064). With
`codeSplittingOptions.defaultBehavior: [['loader'], ['component']]`, `lazyFn`
calls `import()` on every navigation. The resolved import is a new task, and
Chrome defers tasks queued during discrete input until after the next frame
(`DeferRendererTasksAfterInput`, default since Chrome 134), so a blocking
loader runs about one frame late and the route paints a frame later. INP can
look fine while this happens.

## 1. Goals and non-goals

Goals:

1. One non-interactive command builds a baseline and a candidate, runs an
   interleaved A/B in headless Chromium, and prints a table plus JSON and
   Markdown results. Exit codes are meaningful.
2. It detects one-frame scheduling regressions (#9064 class) and
   millisecond-scale commit-cost regressions with tight confidence
   intervals. An A/A run reports "same".
   2a. Each click is measured in one of three asset states:
   - **cold**: the chunk comes from the network;
   - **cached**: the chunk is in the HTTP cache but not yet imported in this
     document;
   - **warm**: the module is already imported, the SPA revisit and #9064
     case.

   Runs use CPU (1x, 4x) and network (none, Fast 4G, Slow 4G) emulation.
   Results are reported per route code-splitting kind, both as A/B and
   within one build.

3. `selftest` proves the above on the current machine with injected,
   known effects.
4. A manual mode serves both builds in headed Chrome with DevTools open, a live
   metrics overlay, and User Timing marks.
5. It is simple to maintain: zero-build TypeScript run by Node's native type
   stripping, few dependencies, small files.

Non-goals:

- CI. The harness is never wired into `test:ci`, `test:pr`, `build`, or the
  benchmarks workflow. Wall-clock browser numbers depend on the machine. Its
  type check and pure unit tests may run in CI like any other project.
- Solid and Vue (structure allows adding them later), TanStack Start, SSR,
  hydration, and memory.
- Absolute numbers comparable across machines. Only paired deltas on one
  machine are meaningful.

## 2. Verified facts (probed locally, Dec 2026)

- Playwright is bumped to 1.65.1, the newest stable version available through
  CFS. Its bundled Chromium is 159.0.8154.6. Installed Google Chrome is 158.
- Chromium 159 (both `chrome-headless-shell` and new headless via
  `channel: 'chromium'`) and Chrome 158 support these entry types: `element`,
  `event`, `first-input`, `interaction-contentful-paint`,
  `largest-contentful-paint`, `long-animation-frame`, `soft-navigation`.
- Element Timing works for block elements inserted by an SPA navigation.
  Entries carry `paintTime` (main-thread paint, sub-ms) and
  `presentationTime` (= `renderTime`). It does not fire for an inline `<span>`
  or for a reused element whose attribute or text changes (reviewer G probe).
- `soft-navigation` entries fire for pushState + DOM change after a trusted
  click, with `startTime ≈ click timeStamp`, `paintTime`, `presentationTime`,
  and `interactionId`.
- JS Event Timing drops interactions under 16 ms and rounds `duration` to 8 ms.
- The #9064 mechanism reproduces in every mode. During a trusted
  `locator.click()`, `import()` of an already-loaded module, `setTimeout(0)`,
  and `MessageChannel` all run after the next frame's rAF. In headless mode
  that is about 15 ms at 60 Hz. In headed Chrome on a 120 Hz display it is
  about 7 ms. Every case was 10/10 deterministic.
- With real `@tanstack/react-router` + React 19 and `defaultGcTime: 0`, the
  React commit is synchronous within the click task (`useSyncExternalStore`
  forces SyncLane). With a sync loader, the route paints in frame 1. With a
  split loader (uncached `lazyFn`), it paints in frame 2, about +15 ms
  (reviewer G probe).
- Warm revisits with default caching (`defaultGcTime` 300 s, `staleTime` 0,
  `defaultStaleReloadMode: 'background'`) render the cached match and reload
  in the background. The loader is then off the critical path
  (`load-client.ts` ~L825–866, L1665).
- Playwright's `locator.click()` waits for element stability with rAF, so input
  lands just after a frame starts. Phase is nearly constant: low noise, but
  `paint`/`present` are step functions of main-thread work (a 0.5 ms commit
  paints at about +15 ms).
- JS `event.timeStamp` is coarsened to 100 µs (5 µs when cross-origin
  isolated). Trace `EventTiming.args.data.timeStamp` has 1 µs resolution on
  the same clock, and `ts − timeStamp × 1000` is constant per page.
- Playwright's default Chromium switches include
  `--disable-background-timer-throttling`, `--disable-renderer-backgrounding`,
  `--disable-field-trial-config`, `--disable-ipc-flooding-protection`,
  `--allow-pre-commit-input`, and `--disable-features=PaintHolding,...`. None
  disables `DeferRendererTasksAfterInput`.
- CDP `Tracing.start` is browser-global (a second tab fails).
- CDP `Network.emulateNetworkConditions` applies to loopback requests. A
  50 KB chunk took 589 ms at 300 ms latency and 1.44 Mbps, versus 13 ms
  unthrottled. `responseStart − requestStart` tracks the configured latency
  (562.6 ms at 562.5). It does not apply to HTTP cache hits (`transferSize`
  0, about 14 ms either way) or to in-document module revisits, so network
  presets change only cold clicks.
- Applying emulation after the initial `goto` and ready keeps arm setup fast
  and low-variance (reviewer G: CV < 1% across fresh contexts).
- A new page in the same `BrowserContext` shares the HTTP cache with a fresh
  module map. That is the cached state. A reload could keep the renderer's
  in-memory caches, so it is not used.
- `codeSplittingOptions.splitBehavior({ routeId })` overrides
  `defaultBehavior`, and a result of `[]` means nothing split
  (`router-code-splitter-plugin.ts` ~L144–166). Precedence is per-route
  `codeSplitGroupings`, then `splitBehavior`, then `defaultBehavior`; all
  exist since #3355.
- DevTools network presets (`devtools-frontend` `NetworkManager.ts`):
  - Fast 4G: latency 60 × 2.75 = 165 ms, 9 Mbps × 0.9 down, 1.5 Mbps × 0.9
    up;
  - Slow 4G: latency 150 × 3.75 = 562.5 ms, 1.6 Mbps × 0.9 down,
    750 kbps × 0.9 up.
- Git refs: `pnpm install --offline` and even `pnpm nx` stall or fail in an
  extracted tree, because pnpm verifies the lockfile against the registry. An
  extracted tree with copied `node_modules` symlinks builds the seven router
  packages with direct `vite build` calls in 37 s (§4).

## 2a. Prerequisites

- Node ≥ 24 (native type stripping on by default). The repo pins Node 26 via
  `.nvmrc`. The CLI fails fast if `process.features.typescript` is falsy.
- A root `pnpm install` and `pnpm exec playwright install chromium`. The CLI
  checks that the browser executable exists before building anything.

## 3. Layout

```text
benchmarks/browser-nav/
  HARNESS-PLAN.md          this file
  README.md                methodology, metrics, CLI, manual mode, troubleshooting
  package.json             @benchmarks/browser-nav (private), Nx test:types/test:unit only
  tsconfig.json            Node-side code incl. scenarios/*/scenario.ts (erasable syntax only)
  tsconfig.app.json        scenario apps (DOM, JSX)
  src/
    cli.ts                 entry: parseArgs, subcommands, lock, exit codes
    variants.ts            resolve specs to a router root; archive/overlay/pin; package builds
    build.ts               stage + Vite-build scenario apps, provenance check
    server.ts              node:http static server, one per variant
    run.ts                 Playwright driver, ABBA protocol, per-arm collection
    trace.ts               trace capture + parser (adapted e18e interaction-work, MIT)
    stats.ts               per-step medians, paired t-CIs, verdicts
    report.ts              console table, Markdown, JSON
    manual.ts              headed DevTools mode
    protocol.ts            types shared by Node and the in-page client
    *.test.ts              node:test unit tests (stats, trace parser)
  scenarios/
    shared/bench-client.ts in-page collector, router hook, overlay, selftest injection
    shared/Marker.tsx      route marker component
    <name>/scenario.ts     steps, router-plugin options
    <name>/index.html, src/main.tsx, src/routes/*, src/routeTree.gen.ts
  results/                 gitignored: run JSON/Markdown, traces, failure screenshots
  .cache/                  gitignored (root .gitignore already ignores .cache)
```

The repo root gains `"benchmark:browser-nav": "node benchmarks/browser-nav/src/cli.ts"`.

## 4. Variants and builds

A variant is a router root: a directory with built `packages/*/dist` for the
seven router packages (`history`, `router-core`, `react-router`,
`router-utils`, `virtual-file-routes`, `router-generator`, `router-plugin`).
The scenario apps and in-page collector always come from the current
checkout, so both sides run identical harness code. Only TanStack Router
differs.

| Spec                            | Router root                                                                                                                                                                                           | Package build                                                                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worktree` (default candidate)  | this checkout                                                                                                                                                                                         | Nx: `node node_modules/nx/bin/nx.js run-many -p @tanstack/react-router,@tanstack/router-plugin -t build --skipRemoteCache` with `NX_NO_CLOUD=true NX_DAEMON=false NX_TUI=false` (cached by Nx). `--no-build` skips it |
| `merge-base` (default baseline) | `git merge-base HEAD <first existing of origin/main, upstream/main, main>`, then as a git ref; exit 2 asking for `--baseline` if none exists. The resolved SHA and its commit date are always printed | as git ref                                                                                                                                                                                                            |
| `<git ref>`                     | `.cache/trees/<sha>-<key>/`                                                                                                                                                                           | See below                                                                                                                                                                                                             |
| `pinned:<name>`                 | `.cache/pins/<name>/`                                                                                                                                                                                 | none (`pin <name>` copied built packages earlier)                                                                                                                                                                     |
| `path:<dir>`                    | `<dir>`                                                                                                                                                                                               | none: must already be installed and built (escape hatch, e.g. when a ref changed router package dependencies)                                                                                                         |

Git ref trees, with no pnpm and no Nx:

1. Run `git archive <sha> -- tsconfig.json packages/<seven>` into a temp dir.
2. Overlay `node_modules`. Package-local `node_modules` in this pnpm workspace
   contain only relative symlinks (`../../../router-core` for siblings,
   `../../../node_modules/.pnpm/...` for third-party packages). Copy each
   package's `node_modules` verbatim (`fs.cpSync` with `verbatimSymlinks`;
   skip `.vite*`/`.cache`) and symlink the tree's root `node_modules` to this
   checkout's. Workspace siblings then resolve inside the tree, and
   third-party packages resolve to the installed versions.
3. Assert that each package's `scripts.build` is `vite build`. If one differs,
   fail and suggest `path:`. Warn when a package's `dependencies` differ from
   the installed ones (results then use installed versions).
4. Run `NODE_ENV=production ./node_modules/.bin/vite build` per package in
   topological order: history, router-utils, virtual-file-routes → router-core
   → react-router, router-generator → router-plugin.
5. Atomically rename the temp dir to `.cache/trees/<sha>-<key>`. `key` is a
   hash of `pnpm-lock.yaml` plus the Node major version, so a dependency or
   toolchain change rebuilds the tree. An existing directory is reused.

`pin <name>` (inner loop, like preactjs/benchmarks `local-pinned`) builds
packages in this checkout, then copies `package.json`, `dist`, and
`node_modules` (verbatim symlinks) for the seven packages into
`.cache/pins/<name>/`, with a root `node_modules` symlink. It records git SHA,
a `git diff HEAD` digest, and the lockfile hash. On use it warns if the
lockfile changed and fails with re-pin instructions if any copied symlink
dangles. Typical loop: `pin before`, edit router-core, then
`run --baseline pinned:before`.

Scenario app build (`build.ts`, Vite JS API, `configFile: false`), identical
for all variants:

- Staging: copy `scenarios/<name>` and `scenarios/shared` into a
  per-invocation directory `.cache/builds/<pid>-<time>/<variant-id>/` (same
  relative layout; deleted on exit). Concurrent `manual`/`serve`/`run`
  invocations therefore never share staging. Create
  `node_modules/@tanstack/{react-router,router-core,history}` there as
  symlinks to `<root>/packages/*`. Normal resolution then honors `exports`,
  and the package's own `router-core`/`history` imports resolve from its real
  path inside the variant. `resolve.dedupe: ['react', 'react-dom']` keeps one
  React from the harness package.
- Set `process.env.NODE_ENV = 'production'` before creating the plugin. The
  composed plugin reads it at creation time and would otherwise add HMR code.
  Import `tanstackRouter` from `<root>/packages/router-plugin/dist/esm/vite.js`
  with the scenario's options and absolute `routesDirectory` and
  `generatedRouteTree`.
- Production mode, minified, source maps on (for DevTools).
- Provenance check: every bundled module whose realpath starts with this
  checkout's `packages/` or with `.cache/{trees,pins}/*/packages/` must start
  with `<variantRoot>/packages/`. This is a prefix check, not a substring
  check. Otherwise the build fails, so a leak can
  never turn an A/B into an A/A silently. The runner warns when both
  variants' JS is byte-identical; an A/A then trivially reports `same`.
- Runs never modify tracked files. The committed `routeTree.gen.ts` files
  (needed for type checking) are regenerated explicitly with the `generate`
  subcommand: a worktree app build whose generated trees are copied back.
- Rebuilt every run (a few seconds). Bundle bytes and SHA-256 hashes go into
  the result JSON.

## 5. Serving

One `node:http` static server per variant on `127.0.0.1:0` (separate origins,
so no shared caches or storage). Unknown paths fall back to `index.html`
(SPA). Responses carry COOP `same-origin` and COEP `require-corp`, which
makes the page cross-origin isolated and gives 5 µs timers. `index.html` gets
`Cache-Control: no-cache` and has the variant label injected as
`<meta name="tsr-bench-variant">`, so builds stay byte-identical across
variants. Hashed assets get `immutable`. The runner checks that both servers
are alive before and after a run.

## 6. Scenarios (React)

These are self-contained Vite apps, not reused from `benchmarks/client-nav`.
Those are jsdom library builds tied to CodSpeed history.

Every route has a sync loader `() => bench.loader()`, which records loader
timing and returns `{ nonce }`. It renders `<Marker id nonce>` (§7). All
scenarios use `defaultGcTime: 0`, so every click does a blocking load while
chunks stay warm. Without it, warm revisits render from the SWR cache and the
loader leaves the critical path. This option exists on old refs too.

| Scenario       | Purpose                                                                                   | Router setup                                                                                                                      | Default CPU |
| -------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `split-matrix` | #9064 guard; split kinds compared within and across builds; cold, cached, and warm assets | `autoCodeSplitting: true`, `defaultBehavior: []`, `splitBehavior` from the `kinds` table below                                    | 1x          |
| `links-heavy`  | render/commit cost                                                                        | `autoCodeSplitting: false`; 500 `<Link>`s with active state on each page; `/list-a` ↔ `/list-b`; no route chunks (warm laps only) | 4x          |

`split-matrix` routes all render the same component (Marker plus identical
markup) with the same sync loader. Only the grouping differs. `scenario.ts`
exports one `kinds` table (route → kind, groupings, expected chunk count).
It drives the plugin's `splitBehavior`, the reports, and the fetch
invariants (§7), so labels and groupings cannot drift apart.

| Route                   | Kind        | `splitBehavior` result        | Chunks |
| ----------------------- | ----------- | ----------------------------- | ------ |
| `/` (initial page only) | `index`     | `[]`                          | 0      |
| `/n`                    | `none`      | `[]`                          | 0      |
| `/c`                    | `component` | `[['component']]`             | 1      |
| `/l`                    | `loader`    | `[['loader']]`                | 1      |
| `/s/$id`                | `separate`  | `[['loader'], ['component']]` | 2      |
| `/t`                    | `together`  | `[['loader', 'component']]`   | 1      |

A lap is `/n → /c → /l → /s/1 → /s/2 → /t`: six clicks, with no
return-to-`/` click. The next lap starts by clicking `/n` from `/t`, and the
arm starts on `/`. `/s/1 → /s/2` is a same-route param change. The
first-visit steps (route not yet visited in this document) are `/n`, `/c`,
`/l`, `/s/1`, and `/t`. In cold and cached laps `/s/2` is still clicked, to
keep the lap shape, but explicitly dropped from the samples.

Route chunks are deliberately small. Network presets therefore measure the
round-trip structure of a navigation (how many sequential chunk requests it
needs) plus cache read and evaluation, not transfer volume.

Steps are `{ name, kind, click: testId, expect: markerId }`. `scenario.ts`
declares `primary` warm metrics: `['paint', 'commit']` by default and
`['commit']` for `links-heavy`, because at 4x `paint` can flip by a whole
frame near a vsync boundary.

Follow-ups, not v1: a `.lazy.tsx` route (`route.lazyFn` path), larger
per-route payloads, async loaders, intent preload, pending components, search
params, and view transitions.

## 7. In-page instrumentation and metrics

`scenarios/shared/bench-client.ts` is bundled into each app and is the same
for both variants. It uses public APIs only: `router.subscribe` and standard
performance observers.

`<Marker id nonce>` renders `<h2 key={nonce} elementtiming="<id>#<nonce>">`
with visible, non-empty text near the top of the viewport. The nonce comes
from the committed match's loader data, never from a click counter, so an
outgoing route that re-renders while the next one is pending cannot emit a
premature entry. Every navigation inserts a new element, including
`/items/1` → `/items/2`. `bench.loader()` attaches the nonce to the pending
click record, so the element entry `#<nonce>` maps to exactly one click.

Per click it records (all on the `performance.now()` clock):

- `click`: `event.timeStamp` of the trusted `click` (capture listener on
  `window`), plus one `requestAnimationFrame` registered there (`firstRaf`).
- Router events `onBeforeNavigate`, `onBeforeLoad`, `onLoad`, `onResolved`,
  `onRendered`, and loader start/end from `bench.loader()`.
- `commit`: `useLayoutEffect` of the new `<Marker>`.
- `element`: the marker's Element Timing entry (`paintTime`,
  `presentationTime`).
- Matched at arm end by nearest start time within 0.5 ms of `click`: the
  `soft-navigation` entry and the JS Event Timing `click` entry (only if
  ≥ 16 ms).

Completion: when the marker's `element` entry arrives, the page calls the
Playwright binding `__tsrBenchDone(seq)`. If it has not arrived 1 s after
`commit`, the page reports the click as `missingElement`. That count is
reported, and more than 2% fails the run. Node never polls or calls
`evaluate` between a click and its completion. Per arm there is one
`evaluate` to start and one to collect. After completion Node waits a
cooldown of 50 ms × the CPU throttling rate before the next click, so
trailing post-commit work (passive effects) does not spill into the next
click.

Each record also carries:

- `kind` (from the target route);
- `state`: `cold`, `cached`, or `warm`, from the lap that produced it (§8);
- `js`: Resource Timing entries for `.js` files with `startTime` in
  [click, commit]. Each entry records `transferSize`, plus
  `responseStart − requestStart`.

Fetch invariants come from the `kinds` table, with `N` = the kind's expected
chunk count. A first visit fetches at least `N` new `.js` files. Cold
fetches have `transferSize > 0`, and cached fetches have `transferSize` 0.
A kind with `N = 0` and every warm click fetch nothing. Under a network
preset, every cold fetch has `responseStart − requestStart` of at least
0.9 × the preset latency, which proves emulation is active. A violation
fails the run when it occurs on the `worktree` variant. On other variants it
is reported but does not fail the run, because a ref's plugin may
legitimately split differently.

Metric ids are state-qualified: `warm.paint`, `cached.paint`, `cold.paint`,
and likewise for `commit`, `present`, `loaderStart`, and the rates.

Metrics (ms from `click` unless noted). Primary metrics gate
`--fail-on-regression`.

| Metric                     | Definition                                                                                 | Role                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `warm.paint`               | marker `paintTime − click`                                                                 | **primary**: click → new route painted (frame-quantized)                    |
| `warm.commit`              | marker layout effect − `click`                                                             | **primary**: continuous work to DOM commit                                  |
| `present`                  | marker `presentationTime − click`                                                          | diagnostic (includes compositor/display)                                    |
| `loaderStart`              | first loader start − `click`                                                               | diagnostic; where #9064 lands                                               |
| `loaderAfterFrame`         | share of clicks with a loader where `firstRaf < loaderStart`                               | diagnostic; #9064 detector, N/A without loaders                             |
| `staleFrame`               | share of clicks where `firstRaf < commit`                                                  | diagnostic; a frame was produced before the new route committed             |
| `cached.*`, `cold.*`       | the same metrics for first-visit steps in the cached and cold states                       | diagnostic                                                                  |
| `softNav`                  | soft-navigation `paintTime − startTime`                                                    | diagnostic; coverage shown                                                  |
| `inp`                      | JS Event Timing `duration` (8 ms granularity)                                              | diagnostic; coverage shown, mostly meaningful at 4x                         |
| `busy` (`--trace`)         | union of renderer main-thread `RunTask` from click to marker `paintTime`                   | CPU work versus waiting                                                     |
| `workToCommit` (`--trace`) | e18e: input delay + processing + rendering work until the interaction's first frame commit | INP-style attribution. It covers frame 1 only, so fixing #9064 can raise it |

Strictness: any `pageerror`, console error, wrong variant meta, a marker that
does not match the expected route, or a missing completion within 10 s fails
the run. The runner saves a screenshot and context to `results/` and exits 1.

Selftest injection uses URL parameters that only `selftest` sets, and only
on candidate arms:

- `?inject=frame`: every loader awaits a double `requestAnimationFrame`,
  which delays commit and paint by exactly one frame under any scheduling
  policy;
- `?inject=spin`: every loader busy-waits 3 ms, a known commit cost.

Without a parameter the cost is a single `URLSearchParams` check at startup.
At ready, the page measures the frame interval as the median of 10
rAF-to-rAF deltas and reports it with the arm.

Missing values: clicks without an element entry are excluded from
`paint`/`present` step medians. A step with no valid entry in an arm fails
the run.

## 8. Run protocol

- A machine-wide lock file in `os.tmpdir()` serializes measuring commands
  (`run`, `selftest`, and `pin`) during build and measurement. It waits up to
  `--lock-timeout` (default 10 min), then exits 1. A stale lock whose PID is
  dead is taken over. `manual`, `serve`, and `list` never take the lock.
- One browser per run: Playwright's bundled Chromium in new headless mode
  (`channel: 'chromium'`). `--browser chrome` uses installed Chrome, and
  `--headed` shows windows. Launch args add only `--enable-benchmarking`.
  Never pass `--disable-gpu`, `--run-all-compositor-stages-before-draw`, or
  BeginFrameControl. Viewport 1280×720, device scale factor 1.
- Input is `locator.click()` (trusted CDP input). `el.click()` inside
  `evaluate` is never used: it is untrusted and produces no Event Timing, soft
  navigation, or input-related scheduling.

Emulation is applied through each page's CDP session after `goto` and ready.
It is re-applied on every new page, because emulation is per target.

| `--cpu` | CDP                                           |
| ------- | --------------------------------------------- |
| `1`     | none                                          |
| `4`     | `Emulation.setCPUThrottlingRate({ rate: 4 })` |

For `--net`, `none` makes no call. The other presets call `Network.enable`,
then `Network.emulateNetworkConditions({ offline: false, latency,
downloadThroughput, uploadThroughput, connectionType: 'cellular4g' })`:

| `--net`  | Latency (ms) | Down (B/s) | Up (B/s) |
| -------- | ------------ | ---------- | -------- |
| `fast4g` | 165          | 1 012 500  | 168 750  |
| `slow4g` | 562.5        | 180 000    | 84 375   |

These are the DevTools presets of the same name, so manual mode can use the
DevTools Network panel with identical conditions.

A **run** is one `scenario × cpu × net` combination with R replicas (default
6, even), in ABBA order for even replicas and BAAB for odd ones. Each arm is a
fresh `BrowserContext`.

**Full arm** (`--net none`):

1. `openPage()`: new page, then `goto('/')`, wait for the ready binding (after
   the first `onRendered`), then apply CPU emulation.
2. Lap 0: **cold**. Chunks load from the server. All first-visit steps are
   measured.
3. Lap 1: discarded warmup.
4. Laps 2 to L+1: **warm**, all steps (default L = 5).
5. Close the page, then `openPage()` again in the same context (fresh
   document, shared HTTP cache).
6. One **cached** lap, covering first-visit steps only.

Scenarios without route chunks (`links-heavy`) skip steps 2, 5, and 6.

**Cold-only arm** (`--net` other than none): `openPage()`, apply network
emulation, then lap 0 only. Warm and cached laps are skipped, because network
emulation cannot change them.

Run selection:

- `--cpu` and `--net` take comma lists. Defaults are the scenario's CPU and
  `none`.
- `--matrix` means `--cpu 1,4 --net none,fast4g,slow4g`.
- Combinations that measure nothing (`--net` other than none on a scenario
  without route chunks) are pruned with a printed note. If an explicit
  selection prunes to nothing, the CLI exits 2.

Before building, the CLI prints the run plan and an estimated runtime. The
estimate assumes about 0.2 s per click at 1x and 0.4 s at 4x, about 1 s per
`openPage()`, and the preset latency times the sequential fetches per cold
click. `--timeout` defaults to the larger of 30 min and 2 × the estimate.
Only an explicitly passed `--timeout` that is smaller than the estimate exits 2. `--dry-run` prints the plan and exits 0.

Environment metadata: Chrome version, headless mode, OS, CPU model, core
count, `os.loadavg()` before and after, Node version, and git SHAs. The
harness warns when the 1-minute load average exceeds half the core count.

`--quick` sets 4 replicas and 3 laps.

Time budget (to verify, and the estimator constants are tuned during
validation):

- `split-matrix` at defaults: 24 arms × (6 × 8 clicks + 2 page opens) ≈
  5 min;
- `links-heavy` (4x, warm only): ≈ 5 min;
- `--quick` for both: ≈ 5 min;
- each cold-only network run: ≈ 2–3 min;
- `--matrix`: ≈ 30 min.

## 9. Statistics and verdicts

Replicas are the independent samples. Clicks inside an arm are correlated.

- Per arm and state: for each step, take the median over that step's clicks.
  Cold and cached have one click per first-visit step. The aggregate value is
  the mean over steps. Rates are per-arm proportions over eligible clicks.
- Per replica: each variant's value is the mean of its two arms, and
  `d_r = candidate − baseline` (ms, or percentage points for rates).
- Across replicas: mean of `d_r` with a Student-t 95% CI (df = R − 1;
  critical value table for df 1 to 30). The relative change is shown as
  `mean d / mean baseline` and as N/A when the baseline is ≤ 0.
- Verdict with noise band
  `B = max(--noise-ms (default 1), --noise-pct (default 3) % × baseline)`.
  Rates use 5 percentage points.
  1. `same`: the whole CI lies inside [−B, +B].
  2. `faster` / `slower`: the CI excludes 0 and |mean d| ≥ B.
  3. `inconclusive`: anything else (suggest more replicas).
- **Per kind:** the same machinery is applied to each step on its own, giving
  per-kind A/B values with CIs and verdicts.
- **Within build:** for each variant, kind, and state, compute
  `w = value(kind) − value(none)` per arm. Average the two arms per replica
  and take a t-CI across replicas (df = R − 1). The result is informational
  and never gates.
- Zero-variance metrics (for example `loaderAfterFrame` 100% vs 0% in every
  replica) give a degenerate CI, which is correct.
- Outliers: warm clicks with `paint` above 500 ms are counted and listed,
  never dropped. Cold clicks under network emulation legitimately exceed
  500 ms.
- `--fail-on-regression` gates per kind on the scenario's `primary` warm
  metrics (warm medians over L laps are nearly deterministic with phase-locked
  clicks). Cold-only network runs gate on the aggregate `cold.paint`.
- Cached and cold metrics never gate per kind. With one click per kind per
  arm, about six tests at a 1 ms band would make A/A runs fail too often.

## 10. Output and exit codes

- The console shows a header (browser, replicas × laps, baseline and
  candidate with SHAs and dates), then one section per
  `scenario × cpu × net`:
  1. an aggregate table (metric, baseline, candidate, Δ [95% CI], Δ%,
     verdict): primary metrics first, then other warm metrics, then cached
     and cold;
  2. a per-kind table: `paint` and `commit` for warm, cached, and cold, with
     Δ, CI, and verdict;
  3. for `split-matrix`, a within-build table: Δ versus `none` per kind, for
     each variant.
- `results/<timestamp>/result.json` holds environment, variants, protocol,
  raw per-click records, summaries, and verdicts. `result.md` holds the same
  tables in Markdown. The CLI prints both paths.
- `--json` prints a JSON summary to stdout; logs go to stderr. Agents use
  `pnpm -s benchmark:browser-nav ... --json` or
  `node benchmarks/browser-nav/src/cli.ts ... --json`.
- Exit codes: 0 completed; 1 harness, build, or measurement failure; 2 usage
  error; 3 regression in a primary metric with `--fail-on-regression`.
  `selftest` exits 1 when an expected effect is not detected.
- Every await has a timeout. A global `--timeout` (default 30 min) aborts
  with exit 1. Browser, servers, and lock are released on every exit path,
  including SIGINT.

## 11. CLI

```sh
pnpm benchmark:browser-nav [run] [options]   # automatic A/B (default subcommand)
pnpm benchmark:browser-nav selftest          # A/A + injected frame + injected 3 ms spin
pnpm benchmark:browser-nav pin <name>        # snapshot built packages of this checkout
pnpm benchmark:browser-nav manual [options]  # headed Chrome + DevTools, both variants
pnpm benchmark:browser-nav serve [options]   # build + serve, print URLs
pnpm benchmark:browser-nav list              # scenarios, pins, cached trees
pnpm benchmark:browser-nav generate          # regenerate committed routeTree.gen.ts files
pnpm benchmark:browser-nav clean [--pins]    # delete cached trees and builds (and pins)

--baseline <spec>      default merge-base (with origin/main, upstream/main, or main)
--candidate <spec>     default worktree
--scenario a,b         default all (manual: split-matrix)
--cpu 1,4              default per scenario
--net none,fast4g,slow4g   default none (non-none runs are cold-only)
--matrix               all cpu × net combinations (pruned)
--dry-run              print the run plan + estimated runtime, exit 0
--replicas N --laps N --quick
--browser chromium|chrome   --headed
--trace                trace measured laps (busy/workToCommit) and save one trace per variant
--no-build             skip worktree package builds
--fail-on-regression   --json   --out <dir>   --timeout <min>
--noise-ms N --noise-pct N
```

`selftest` builds `worktree` once and runs on `split-matrix` with
`--quick --cpu 1 --net none`. It checks the unsplit `none` step:

1. an A/A, expecting `paint` and `commit` to be `same`, and no per-kind
   `slower` (a warning that the JS is identical is expected);
2. candidate `?inject=frame`, expecting `paint` `slower` with Δ between 0.5
   and 1.5 × the measured frame interval;
3. candidate `?inject=spin`, expecting `commit` `slower` with Δ between 2 and
   4.5 ms.

Any other outcome exits 1 and prints the table.

## 12. Manual / DevTools mode

`manual` builds and serves both variants like `run`, for one scenario
(default `split-matrix`). It then launches headed installed Chrome
(`--browser chromium` to override) with `--auto-open-devtools-for-tabs` and
`viewport: null`, in one context, with a tab per variant. An init script sets
`window.__TSR_BENCH_OVERLAY__ = true`, which enables:

- a small fixed overlay with the variant label. After each navigation
  completes it shows `paint`, `commit`, `present`, `loaderStart`, and the
  frame flags, plus running medians;
- `performance.measure('tsr:click→paint' ...)` and phase measures per
  navigation, visible in the DevTools Performance panel Timings track;
- one `console.table` per navigation.

`--cpu 4` throttles both tabs. For network conditions, pick DevTools'
"Fast 4G" or "Slow 4G" in the Network panel; they match `--net`. The overlay
also shows each navigation's `kind` and fetch state. Opening the variant URL
in a new tab gives the cached state. Recording is done with the DevTools
Performance panel itself; there is no CDP tracing in manual mode. Run traces
come from `run --trace`. The process exits when the browser closes or on
Ctrl+C. `serve` only prints both URLs; the overlay is enabled with
`?overlay`.

## 13. Tracing

`--trace` wraps each arm's measured laps in CDP `Tracing.start`/`end` with
DevTools' timeline categories (`devtools.timeline`,
`disabled-by-default-devtools.timeline`, `...timeline.frame`, `toplevel`,
`blink.user_timing`, `latencyInfo`, `loading`, `v8.execute`). Only one page
is traced at a time.

Each in-page record maps to a trace `EventTiming` begin event (`ph: 'b'`,
`args.data.type === 'click'`, renderer pid) by nearest
`args.data.timeStamp` within 0.5 ms. Trace time maps to page time with
`ts − timeStamp × 1000`. `trace.ts` adapts e18e's `interaction-work.ts` (MIT,
attribution header) for `workToCommit` and adds `busy`. The first replica's
arms are saved as DevTools-loadable trace files. Tracing perturbs both
variants equally, which is why it stays opt-in and off for headline numbers.

## 14. TypeScript and Node

- Node-side files are `.ts`, run directly by Node's type stripping. They use
  erasable syntax only (no enums, namespaces, parameter properties, or
  decorators), `import type` for types, and `.ts` extensions in relative
  imports. `tsconfig.json` sets `erasableSyntaxOnly`,
  `allowImportingTsExtensions`, `verbatimModuleSyntax`, `module`/
  `moduleResolution: nodenext`, and `noEmit`.
- App code (`scenarios/**`) is compiled by Vite and type-checked with
  `tsconfig.app.json` (bundler resolution, JSX). `scenario.ts` files are
  imported by Node, follow the Node rules, and import nothing from TSX.
- Dependencies: `@playwright/test` (catalog, for `chromium`), `vite`,
  `@vitejs/plugin-react`, `react`, `react-dom`, `@tanstack/react-router`
  (workspace, types), `@tanstack/router-plugin` (workspace), `@types/*`, and
  `typescript`. No tsx, swc, or ts-node.

## 15. Repo integration

- `package.json` Nx targets: `test:types` (both tsconfigs, `dependsOn:
['^build']`) and `test:unit` (`node --test src/*.test.ts`,
  `dependsOn: []`). There is no `build`, `test:perf`, or `test:e2e` target,
  so CI never launches a browser.
- `.gitignore`: add `benchmarks/browser-nav/results/` (`.cache` is already
  ignored).
- Add a row to the `benchmarks/AGENTS.md` table.
- The skill is `skills/browser-nav-benchmark/SKILL.md`, with an
  `.agents/skills/browser-nav-benchmark` symlink (same pattern as
  `bundle-size-optimization`; validated by `intent validate`). It covers:
  - what the harness measures;
  - when to use it: scheduling, frame, paint, and chunk-loading changes. For
    pure CPU, client-nav applies;
  - agent commands (`--scenario`, `--quick`, `-s`, `--json`, exit codes,
    `selftest`);
  - how to read verdicts;
  - links to `README.md`.
- No changeset (private package).

## 16. Validation plan

1. Unit tests: stats (CI, verdicts, degenerate variance, N/A guards) and the
   trace parser (small fixture trace).
2. `selftest` passes (bounds in §11).
3. #9064-like A/B on `split-matrix`: baseline `HEAD`, candidate the worktree
   plus an uncommitted patch that caches `lazyFn`'s import result. Expected:
   - for kinds `loader`, `separate`, and `together`: `loaderAfterFrame`
     100% → 0% and warm `paint` faster by about one frame;
   - for `none` and `component`: `same`;
   - the within-build table for the baseline shows `loader`, `separate`, and
     `together` about one frame slower than `none`, which is the #9064
     signature;
   - every fetch invariant holds.
     3a. Cache states, as `paint` medians per split kind:
   - under `--net slow4g`/`fast4g`: `cold` > `cached` ≥ `warm`;
   - at `--net none`: `cold` ≈ `cached` ≥ `warm` (loopback is sub-frame);
   - on split kinds, `--net slow4g` cold `paint` exceeds `--net none` by at
     least one latency. Cold-only arms record no warm or cached metrics.
     3b. `--dry-run` estimates fall within ±30% of actual runtime for the default
     run. If not, adjust the estimator constants.
4. The same comparison through `pin` (baseline `pinned:`).
5. A/A runs: `HEAD` versus an unmodified worktree, and `pinned:` versus
   worktree. Primary verdicts should be `same`.
6. A headed manual-mode smoke test with a screenshot of the overlay and
   DevTools.
7. Save result Markdown and screenshots as session artifacts. Do not commit
   the patch.

## 17. Risks and open questions

- The overlay assumes router package dependency specifiers rarely change
  between refs. The harness warns when they do, and `path:` is the escape
  hatch.
- Throttled 4x CPU on Apple Silicon is emulated (task slowdown). Treat it as
  a magnifier.
- Phase-locked clicks keep noise low but quantize `paint`. That is why
  `commit` is also primary. `--click-jitter` is a possible later option.
- Shared laptops: the machine lock, ABBA order, and load warnings mitigate
  interference. Repeat runs taken under high load.
- The cached state is a second load of the chunk: an HTTP cache hit with full
  parse and compile, but no V8 code cache yet. A third visit in a real
  browser can be cheaper.
- The loopback server speaks HTTP/1.1. Emulated latency is paid per request,
  with at most 6 connections; HTTP/2 overlaps requests better. Network deltas
  therefore show round-trip structure, not absolute production timings.

## 18. Review log

Round 1, reviewers G (`gemini-4-neon`, xhigh) and C (`claude-opus-5.5`, xhigh),
independent reviews followed by a cross-review. Changes in v2:

- G#1 (blocker, both agreed): warm revisits rendered from the SWR cache, so
  the loader was off the critical path. Loader scenarios now use
  `defaultGcTime: 0` and a loader on every route.
- G#4/C#2: no pnpm or Nx in git-ref trees. They use an archive of the seven
  packages, a `node_modules` overlay, and direct topological `vite build`
  (author verified: 37 s). Worktree Nx runs with `CI=1 NX_DAEMON=false
--skipRemoteCache`. Cache keys include the lockfile hash and Node major.
- G#4/C#6: all variants are staged (with `shared/`). `@tanstack/react-router`
  resolves through a staged `node_modules` symlink, honoring `exports`.
  `NODE_ENV` is set before plugin creation. Plugin paths are absolute. A
  provenance check covers module ids. The variant label is injected by the
  server instead of `define`.
- G#6/C#3: Marker is a block element keyed per navigation. Completion is
  signalled by the Element Timing entry. The fallback is never mixed into
  `paint`.
- G#5/G#7/C#4: primary metrics are warm `paint` and `commit`. Aggregation is
  a median per step, then a mean across steps. Rates exclude ineligible
  clicks, and missing values show as N/A.
- C#1: the default baseline is the merge-base with `origin/main`.
- G#3/C#7: trace and soft-navigation matching uses nearest timestamps within
  0.5 ms, with the per-page clock offset.
- G#2/C#10: CDP recording was removed from manual mode. Manual mode runs one
  scenario with `viewport: null`, and the overlay updates after completion.
- C#5: added the `selftest` ground truth (injected frame and spin). G's probe
  shows the commit is synchronous (`useSyncExternalStore`), so the #9064 paint
  delta is expected. It stays a validation check.
- C#8: machine-wide run lock. C#9: `pnpm -s` documented. C#11: COOP/COEP for
  5 µs timers. G#8: dropped interaction-contentful-paint, preflight browser
  check, `test:unit` without `^build`, and documented the `workToCommit`
  caveat.

Round 2. C reported CONVERGED with minor points. G reported NOT CONVERGED
with two major points. Changes in v3:

- G#1 (major): the Marker key is a loader nonce from the committed match, not
  a click counter. An outgoing route re-rendering while the next one is
  pending would otherwise emit a premature Element Timing entry.
- G#2 (major): per-scenario `primary` metrics, default `paint` + `commit`.
  `links-heavy` (4x) gates on `commit` only.
- G#3: runs never modify tracked files; there is an explicit `generate`
  subcommand for committed route trees.
- G#4: staged symlinks for react-router, router-core, and history. A dangling
  pin fails with re-pin instructions. Missing `paint` is excluded, and an
  empty step fails the run.
- C#1: the selftest frame injection is a double rAF (policy-independent), with
  numeric pass bounds. The spin bound is a Δcommit of 2 to 4.5 ms.
- C#2: the provenance check uses path prefixes, not substrings.
- C#3: the lock covers only `run`, `selftest`, and `pin`. Staging
  directories are per invocation.
- C#4 / G#4: the merge-base remote fallback is origin/main, then
  upstream/main, then main; otherwise exit 2. The resolved SHA and date are
  printed.
- C#5: the cooldown scales with the CPU throttling rate.
- C#6: Nx runs with `NX_NO_CLOUD`/`NX_DAEMON`/`NX_TUI` instead of `CI=1`.
- C suggestion: a `clean` subcommand prunes cached trees and builds.

Round 3 covers the user-directed scope addition: CPU and network throttling,
cached and uncached JS assets, and mixed code splitting. The user's words and
the coordinator's recommendation went to both reviewers, who drafted
independent proposals, cross-reviewed each other's, and merged. The author
settled the last four splits for simplicity. Changes in v4:

- All three asset states are measured inside every full arm. Cold comes from
  lap 0. Warm comes from laps 2 and later. Cached comes from one lap on a new
  page in the same context. Arms under a network preset are cold-only, since
  emulation does not affect cache hits (author probe). There is no `--cache`
  dimension (G conceded).
- `--cpu` and `--net` flags plus `--matrix` and `--dry-run` replace named
  profiles. The plan and estimate are always printed. The CLI exits 2 if the
  estimate exceeds the timeout or an explicit selection prunes to nothing.
- One `split-matrix` scenario replaces `code-split-loaders` and
  `sync-loaders`. Its routes cover `none`, `component`, `loader`, `separate`,
  and `together`, driven by one `splitBehavior` `kinds` table, plus a
  `/s/1 → /s/2` param step and no return-to-`/` click.
- Deferred to follow-ups: the `.lazy.tsx` route and 20 KB per-route
  payloads. The reviewers swapped positions on both, and the author chose the
  simpler option.
- Kind-aware fetch invariants from Resource Timing, plus an emulation-active
  check (`responseStart − requestStart ≥ 0.9 × latency`; G verified). They
  are enforced on `worktree` and reported on other variants.
- DevTools-exact Fast 4G and Slow 4G presets (C verified in
  `devtools-frontend`); `rtt-100` dropped. Manual mode uses the DevTools
  Network panel for the same presets.
- Per-kind A/B tables. `--fail-on-regression` gates per kind on warm
  primaries only, and cold-only network runs gate on aggregate `cold.paint`.
  Cached and cold metrics never gate per kind. Within-build comparisons are
  paired across replicas and informational.
- `--baseline none` dropped, because the within-build table is printed in
  every run. Emulation is applied after the initial `goto` and ready, and
  re-applied per page.
- Final check (both reviewers CONVERGED on v4). Non-blocking notes adopted:
  - the `--timeout` default scales with the estimate (C);
  - `/s/2` is excluded from cold and cached samples (C);
  - cache-state ordering is strict only under network presets (G);
  - the first run must confirm that `separate` fetches 2 chunks and the other
    split kinds 1 (C).

## 19. Implementation notes and validation results

Deviations found while implementing:

- **Priming navigation.** The first click in a document pays one-time
  costs: an unsplit route's first click painted at about 54 ms, against
  about 15 ms warm. Every page therefore starts with one unmeasured click to
  an unsplit `/prime` route. A click on a link to the current location (`/`)
  is not usable: with an async loader it does not re-run the loader.
- **Overlay flag.** `?overlay` and `?inject` are read once at startup,
  because link navigations drop the query string.
- **Staged builds.** They get their own minimal `tsconfig.json`, since the
  scenario tsconfigs extend paths that do not exist under the staging
  directory. Each scenario has its own tsconfig, because every app augments
  `Register`.
- **Runtime estimator.** Constants are fitted to measured runs: 0.7 s per page
  open, and 0.05 s + 0.05 s × the CPU rate per click.

Validation (Apple M1 Max, macOS, Chromium 159 new headless, shared machine
with load average 7–11 on 10 cores):

- Unit tests (`node --test`): statistics and trace parser.
- `selftest` passes:
  - A/A: `none` step `paint` Δ +0.15 ms [−0.62, +0.91], `same`.
  - Injected frame: `paint` +17.2 ms, about one 16.7 ms frame.
  - Injected spin: `commit` +3.06 ms [3.02, 3.09].
- Git-ref trees and pins produce JavaScript byte-identical to the worktree
  build of the same sources. A/A runs (`HEAD` vs worktree at default
  settings; `pinned:` vs worktree with `--quick`) report every primary metric
  `same` and no `FASTER`/`SLOWER` verdict. `links-heavy` at 4x under load 11
  was `INCONCLUSIVE` for `commit` (+0.96 [−0.06, +1.98] ms).
- #9064-like A/B (an uncommitted patch caching `lazyFn`'s import), baseline
  `HEAD`:
  - Warm `loader`, `separate`, `separate (param)`, and `together` steps:
    `paint` −16.8 ms [−17.1, −16.5], `FASTER`. `loaderAfterFrame` went from
    100% to 0%, and `commit` was −14.9 ms.
  - `none` and `component`: `same`. Cold and cached: `same`, since the first
    import is still a task. `links-heavy`: `same`.
  - Within build, the baseline's split loaders cost +16.7 ms over `none`; the
    candidate's cost about 0.
  - The same result reproduced against `pinned:` and with `--trace`. Under
    `--trace`, `busy` was 2.4 → 1.9 ms and `workToCommit` about equal (the
    baseline was waiting for a frame, not working).
- Soft-navigation paint stayed about 15 ms on both sides of the #9064 A/B. It
  records the first contentful paint after the click (the active-link
  change), not the new route's content, so like INP it misses one-frame route
  delays.
- Network presets: the emulation-active invariant held on every cold click.
  Split routes cost about one latency more than `none` (about +158 ms at
  Fast 4G). `separate` (two chunks) cost the same as `together` (one chunk),
  because the chunks load in parallel.

## 20. Implementation review log

Round 1 (after validation): C reported CONVERGED with minor points, G reported
NOT CONVERGED with four major points. All were fixed:

- **INP threshold.** The Event Timing observer lacked `durationThreshold: 16`,
  so Chrome's 104 ms default dropped every navigation and `inp` coverage was
  0%. Coverage is now 100%, and partial-metric coverage uses the aggregated
  steps.
- **Lock, child processes, and signals.**
  - The lock now guards against ENOENT and an empty (in-progress) file.
  - Build children run in their own process group and are killed on cleanup.
  - Cleanup is memoized.
  - Playwright's own signal handlers are disabled. An interrupt test showed
    they call `process.exit(130)` mid-cleanup, leaving the lock and staging
    directory behind.
- **Validation.** `manual` and `serve` validate input and clean up the
  browser. The CLI validates `--browser`, integer `--replicas`/`--laps`,
  `--timeout`, and `--matrix` combined with `--cpu`/`--net` (exit 2).
- **Output.** The `--json` summary carries every decision field (primary
  metrics, coverage, per-step comparisons, within-build deltas, issues). The
  overlay shows fetch state and per-route medians. Tables are printed once.
- **Gating, measurement, and races.**
  - With CPU throttling, only `commit` gates (`paint` can flip a frame at 4x,
    which C also flagged).
  - Every loader nonce of a click maps to its record.
  - A rename race on git-ref trees is tolerated.
  - An arm fails fast when a measured step has no paint.
  - Signal waiters never leave unhandled rejections.
- **Dependencies.** `@typescript/native` was added like `client-nav`.

Round 2: both reviewers reported CONVERGED. Non-blocking follow-ups adopted:
an atomic stale-lock takeover by rename, and a note that `--dry-run` also
checks that the browser is installed.

## 21. Trial fixes

A separate session used the harness, with no hints, to hunt for navigation
performance problems. Its report listed nine harness bugs (H1–H9) and six
blind spots (B1–B6). Changes:

- **Load gate (new).** The trial machine's load average was 5–55 on 10
  cores. On macOS the load average does not track CPU contention (about 7–11
  while 18–40% of the CPUs were busy), so the gate samples the busy fraction
  of all cores over 1 s from `os.cpus()`. It runs before building and before
  every replica, while the benchmark's browser is idle. Above `--max-busy`
  (50%) it waits up to `--load-wait` (120 s), then exits 4, keeping the
  sections already finished in a partial result. `--allow-load` overrides
  it. The busy fraction is recorded per replica and printed in the
  header, and replicas above 75% are noted. Verified on this machine: eight
  busy loops (100%) exit 4 after the wait; a 10 s spike is waited out and the
  run then completes; normal runs pass with 39–50% busy, including the
  benchmark's own browser.
- **H1 (A/A selftest fails under load).** The A/A check now requires warm
  `commit` to be `same` and no `FASTER`/`SLOWER` per-step verdict. Warm
  `paint` may be `INCONCLUSIVE`, since it is frame-quantized. The PASS/FAIL
  lines print the CPU busy fraction per replica.
- **H2 (false verdicts from about 100 comparisons).** Paired t-test p-values
  (regularized incomplete beta) with a Holm step-down at 5%, applied within
  three families per section: the aggregate table, the gating per-step rows
  (warm primary metrics), and the other per-step rows. Verdicts that do not
  survive become `INCONCLUSIVE`; #9064-sized effects (t ≈ 100) survive.
- **H3 (unknown step kind crashes after building).** Scenarios are validated
  at startup; problems exit 2 before anything is built.
- **H4 (`--no-build` measures a stale build).** After each harness build, a
  stamp records each package's source hash and the newest modification time
  in its `dist/`. `--no-build` and `pin --no-build` exit 2 when the sources
  no longer match. A `dist/` changed since (built outside the harness) is
  checked by modification time; a missing or empty `dist/` is stale.
- **H5 (`loaderEnd` wrong for async loaders).** `bench.loader(work)` records
  the end when the work resolves.
- **H6 (`--trace` covers warm laps only).** Traces cover the cold, cached,
  and warm laps; `busy` and `workToCommit` are reported for every state, and
  one trace file is written per state and variant.
- **H7 (no chunk request timings).** Fetch records hold request start and
  response end; new metrics `chunkStart` and `chunkEnd`. `chunkStart` is in
  the per-step table.
- **H8 (scenarios registered by hand).** `scenarios/*/scenario.ts` is
  discovered; `test:types` loops over every scenario tsconfig.
- **H9 (pnpm banner).** Docs and `--help` name
  `node benchmarks/browser-nav/src/cli.ts` as the cleanest invocation.
- **Timeline table (suggested).** Per step and state, the median time after
  the click of each lifecycle point, baseline → candidate. It shows where a
  navigation spends its time, which the A/B tables hide.
- **Blind spots.** B1: `bench.mount()` and `MountedRoutePage` key a Marker to
  the click that mounted it, and the opt-in `swr` scenario uses default
  caching. B2: the opt-in `traverse` scenario covers history back/forward.
  B6: the opt-in `probe` scenario covers async loaders, `beforeLoad`
  (including a 50 ms guard over split chunks), `head`, search params, and
  deep nesting. The opt-in `links-fetch` scenario adds 20 ms loaders to
  `links-heavy`. Opt-in scenarios (`extra: true`) run only when named.

Not fixed, with reasons:

- **B3 (interrupted navigations), B4 (preloading on hover), B5 (hash-only
  or search-only changes without a loader).** Each needs a new step type
  (double click, hover dwell, or a Marker keyed to the location) plus a
  scenario. These are new features rather than fixes; §22 adds them.
- **`router.navigate()`, redirects, and form submits** (rest of B2): same
  reason.
- **`pin --patch`** (apply a patch, build, pin, revert): it would modify the
  working tree, and `pin` plus `git apply`/`git checkout` already covers it.
- **`links-static`** (a sizing control for `links-heavy`): not needed for
  any verdict.

### Trial-fixes review log

Round 1:

- C reported CONVERGED, with three suggestions.
- G reported NOT CONVERGED. Points both reviewers raised are listed once.

All findings were fixed:

- **Holm families.** The 12 gating rows (warm primary metrics per step)
  shared a Holm family with 44–110 diagnostic rows. At df = 5 that raised
  the |t| a regression needs to fail the gate from about 5 to about 7. The
  gating rows now form their own family, and `tTestP(NaN)` returns 1 instead
  of 0.
- **Build freshness.** The stamp compared an integer `Date.now()` with
  fractional file modification times, and accepted an empty `dist/`. It now
  stores each package's newest `dist/` modification time and compares it
  exactly. An empty `dist/` is stale, and a corrupt stamp counts as absent.
- **Scenario loading.**
  - A scenario without `export const scenario` crashed at import; it is now
    reported with exit 2.
  - Invalid scenarios are dropped from the scenario list.
  - `/prime` must be unsplit.
  - All routes of one kind must declare the same chunk count.
- **Options.**
  - `--max-busy` is limited to 1–100.
  - The load-gate options are validated before `--dry-run` returns.
  - `--allow-load` skips the per-replica sample.
- **Busy machine mid-run.** Exit 4 discarded finished sections. They are now
  written under a "Stopped early" note, and `result.json` records
  `stoppedEarly`.
- **Minor.** `loaderEnd` is the last loader to finish. `MountedRoutePage`
  documents that a same-route param change gets no new Marker.

Round 2: both reviewers reported CONVERGED. C's nits were adopted:
`stoppedEarly` in the `--json` summary, gating cells marked `*` in the
per-step table, and the SKILL's Holm wording.

## 22. Navigation coverage

The README's former "Not covered yet" list, plus `loaderDeps` re-runs that
depend on search params, now has four opt-in scenarios. The step model
gained two optional fields, both validated at load time:

- **`hoverMs`.** Hover the element, wait, then click, so intent preloading
  can start.
- **`interrupts`.** A link clicked just before the step's click. That
  navigation is not measured, and the run fails if it renders.

The collector records clicks on buttons as well as links. `bench.loader`
takes the loader context, which gives it three things:

- **Preloads.** Loader runs with `context.preload` are not attributed to a
  click. The last preload of the clicked path is reported as `preload` and
  `preload end`, relative to the click.
- **Aborts.** It records when the loader's abort signal fired while the
  loader was running.
- **Settling.** It records the loader end when the work settles, including
  a rejection.

`delay(ms, signal)` rejects on abort, like `fetch`. The timeline gains
columns that are shown only when filled: `preload`/`preload end`, and
`prev abort`/`prev end` for the superseded navigation of an interrupting
step.

Scenarios. All are unsplit and use `defaultGcTime: 0`:

- **`search`.** `/v` has no loader, and its Marker is keyed to the search
  param and the hash. `/s` has `loaderDeps: { a }`, and its Marker is keyed
  to the loader run, `b`, and the hash. Steps: enter, search change, and
  hash change on `/v`; enter, `a` change, `b` change, and hash change on
  `/s`. The location updates as soon as a navigation away starts, before
  the old route unmounts. A page that re-keyed on the hash would then mount
  a Marker that claims the next click; this was seen in testing. The hash
  is therefore read only while the route is current
  (`src/route-hash.ts`). Result: the loader runs on enter and on the `a`
  change only.
- **`interrupt`.** `/slow` has a 200 ms loader that honors the abort
  signal. The `interrupted` step clicks `/slow` and then `/c`; `target` is
  the same route without the interruption. Result: the superseded loader's
  signal fires 0.6 ms after the second click, and it settles at 0.8 ms. The
  interrupted navigation paints like `target`.
- **`preload`.** Five identical routes with a 100 ms loader, reached with:
  no preload (300 ms hover), intent with no dwell, intent with 100 ms and
  300 ms dwells, and viewport. The viewport Link lives on `/n`, so it
  remounts and preloads every lap. Result: paint was 103, 103, 35, 15, and
  15 ms. The intent preload started 50 ms into the hover.
- **`entry`.** A Link, `router.navigate()` from a button, redirects thrown
  in `beforeLoad` and in a loader, and a form submit (`useNavigate`). Each
  painted in one frame.

Preloading moves chunk fetches before the click, which the fetch
invariants do not expect, so validation rejects `hoverMs` on split routes.

Validation (shared machine, CPUs 23–84% busy):

- A/A, HEAD against the worktree, on the four scenarios: every aggregate
  and per-step verdict was `same`.
- `selftest`: PASS.
- Unit tests: 18 pass.
- Type check: the harness and all ten scenarios pass.

### Navigation coverage review log

Round 1:

- C reported CONVERGED, with four suggestions.
- G reported NOT CONVERGED.

Both reviewers' findings were adopted:

- **Spurious abort times.** After a completed navigation, TanStack Router
  aborts the controller of a match it drops, which stamped an abort on
  finished clicks. `bench.loader` now listens only while the loader runs,
  and handles a signal that was already aborted; so does `delay`. A smoke
  run confirmed that no measured click carries an abort, while `prev abort`
  for interrupted navigations is unchanged.
- **Hover on split routes.** Validation now rejects `hoverMs` on split
  routes.
- **Hover dwell.** The README notes that the real dwell is about one frame
  longer than `hoverMs`.
- **Runtime estimate.** The estimator counts interrupting clicks.

Round 2: both reviewers reported CONVERGED. C's nits were adopted: the
`?inject=frame` path also settles rejected work, and the wording above was
corrected. `selftest` passed again.

## 23. Browser modes

The question was whether headless and headed Chrome paint differently.
`--browser-mode A[,B]` runs the baseline arms in one mode and the candidate
arms in another, still interleaved, so that a run with the same build on
both sides measures only the mode.

The modes:

- `headless` (default): new headless, Chrome for Testing with `--headless`;
- `headless-shell`: Playwright's `chrome-headless-shell`;
- `headed`.

`result.json` records, for each mode:

- the version;
- the command line;
- the GPU devices and feature status, from `SystemInfo.getInfo` (the
  programmatic form of `chrome://gpu`).

Each arm records:

- its frame interval;
- the page's `devicePixelRatio`, visibility, and focus.

New metrics:

- `frame`: the frame interval right after each click;
- the Event Timing split into `inputDelay`, `processing`, and
  `presentationDelay`.

`selftest` checks the `--candidate` build, so it can run on any build. A
note flags arms that ran at different frame intervals.

Experiment setup: an M1 Max with a ProMotion display, Chromium 159, the same
build in both arms, and the load gate on. All three mode pairs were run, plus
the #9064-like A/B and `selftest` in each mode. The 12 claims from the
literature research were checked. The report and all result tables are in the
session's `browser-modes/` folder.

Results:

- **Frame clock.**
  - Both headless modes tick at a synthetic 16.67 ms (sd 0.06 ms).
  - Headed follows the 120 Hz display at 8.33 ms (sd about 0.9 ms).
  - Frame-quantized metrics halve in headed but keep their frame counts.
  - The #9064-like A/B gave `loaderAfterFrame` 100% → 0% and a warm paint
    of −1 frame in every mode: −16.7 to −17.2 ms headless and −7.5 to
    −8.0 ms headed.
  - `selftest` passed in all three modes.
- **Presentation time.**
  - Headless `presentationTime` is the CoreAnimation commit, about 1 ms
    after paint.
  - Headed reports an estimated display time, 11 or 19 ms after paint,
    fixed per browser launch.
  - So headed `present`, `inp`, and `presentationDelay` are higher, and not
    comparable across modes or launches.
- **Raster path.**
  - New headless and headed both composite on the GPU (ANGLE Metal) and
    agree on main-thread metrics.
  - `headless-shell` renders in software (SwiftShader) and has a 6–9%
    cheaper main thread.
  - Its cold loads are about 2× slower, and its clicks land at a different
    frame phase, which makes a spurious ≈1 ms paint difference.
- **Confirmed absent on macOS.**
  - Occlusion throttling with Playwright's flags.
  - The e18e #573 `pushState` presentation floor.
  - The Chrome 158 cold-load stalls.
- **Untested.** Headed at 60 Hz or in Low Power Mode.

Decision:

- Keep new headless as the default.
- Use headed as a confirmation pass, reporting frame-quantized effects in
  frames.
- Never use `headless-shell` for results.
