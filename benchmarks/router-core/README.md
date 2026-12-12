# Router Core Benchmarks

Pure-JavaScript headless CPU benchmarks for `@tanstack/router-core` (plus
`@tanstack/history` and `@tanstack/store`), with zero DOM, jsdom, or framework
adapter overhead.

## Scope

Each file benchmarks a core TanStack Router hot path through public APIs only:

| File                          | Coverage                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `route-tree.bench.ts`         | `RouterCore` initialization on 100-route mixed and nested route trees                                       |
| `match-routes.bench.ts`       | `router.matchRoutes()` warm cache hits plus cold-miss nested, optional/affix, splat, and not-found matching |
| `build-location.bench.ts`     | `router.buildLocation()` link batches, `retainSearchParams`, output rewrites                                |
| `search-params.bench.ts`      | `defaultParseSearch`, `defaultStringifySearch`, and round trips                                             |
| `structural-sharing.bench.ts` | `replaceEqualDeep` (unchanged and partial updates) and `deepEqual`                                          |
| `rewrites.bench.ts`           | `executeRewriteInput` with `composeRewrites` and `router.parseLocation()`                                   |
| `navigation.bench.ts`         | Headless `RouterCore` `navigate(..., { replace: true })` and `preloadRoute()`                               |

## Runtime Guarantees

- `vitest.config.ts` passes `--conditions=browser` to Node workers, externalizes
  `@tanstack/(router-core|history|store)` via `test.server.deps.external`, and
  sets `ssr.resolve.conditions: ['browser']` so `@tanstack/router-core/isServer`
  resolves to the client export (`isServer === false`) and Node executes the
  built ESM packages directly without Vitest module-runner export-getter overhead.
- `setup.ts` defines `globalThis.self` for Node and throws immediately if
  `isServer !== false` or `process.env.NODE_ENV !== 'production'`.
- `helpers.ts` constructs `RouterCore` with `origin: 'http://localhost'` and
  `scrollRestoration: false`, preserving the default `startTransition` so
  headless navigations never touch DOM APIs.
- All benchmarks wrap their name in `benchName(...)` (enforced by
  `node benchmarks/check-bench-names.mjs` in CI preflight so `simulation` and
  `walltime` CodSpeed URIs never collide) and use `benchRunOptions(...)` from
  `../cpu-simulation.ts` so local runs keep generous Vitest timing budgets while
  manual CodSpeed `walltime` runs use bounded per-benchmark budgets; `test:perf`
  always runs files serially (`--no-file-parallelism --max-workers=1`).

## Run

Run benchmarks and typechecks through Nx:

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/router-core:test:perf --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/router-core:test:types --outputStyle=stream --skipRemoteCache
```

## CI Execution

In `.github/workflows/benchmarks.yml`, `@benchmarks/router-core` runs in an
always-on `simulation` + manual-only `[walltime]` setup (see
`benchmarks/README.md` for 3-run bare-metal A/A findings and Macro Runner
usage):

- **Free `simulation` (`ubuntu-24.04-arm`, always on):** Runs on every
  workflow-triggered `push` to `main` and `pull_request` (matching the
  workflow's `paths` / `paths-ignore` filters — e.g. excluding docs-only
  changes — including draft and fork PRs) as well as `workflow_dispatch`, using
  the original benchmark names.
- **Manual bare-metal `walltime` (`codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`,
  `[walltime]` series):** Strictly manual-only via `workflow_dispatch` with
  `run_walltime: true` on non-default branches, for ad-hoc V8 TurboFan/Maglev
  JIT profiling and CPU flamegraphs without seeding `[walltime]` baselines onto
  `main`.
