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
  CodSpeed `walltime` runs use bounded per-benchmark budgets with serial
  execution (`--no-file-parallelism --max-workers=1`).

## Run

Run benchmarks and typechecks through Nx:

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/router-core:test:perf --outputStyle=stream --skipRemoteCache
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/router-core:test:types --outputStyle=stream --skipRemoteCache
```

## CI Execution

In `.github/workflows/benchmarks.yml`, `@benchmarks/router-core` runs in a
dual-series setup (see `benchmarks/README.md` for full workflow `paths` filters,
eligibility rules, and Macro Runner operational details):

- **Free `simulation` (`ubuntu-24.04-arm`, always on):** Runs on every
  workflow-triggered `push` to `main` and `pull_request` (matching the workflow
  `paths` filters — e.g. excluding docs-only changes — including unlabeled,
  draft, and fork PRs) as well as `workflow_dispatch`, using the original
  benchmark names.
- **Bare-metal `walltime` (`codspeed-macro-x64-ryzen-9950x-ubuntu-24-04`,
  `[walltime]` series):** Runs when gated on by `benchmarks-preflight`
  (`benchmarks/walltime-gate.mjs`: runtime-relevant `main` pushes and
  `performance`-labeled same-repo non-draft PRs once
  `CODSPEED_MACRO_ENABLED=true`, or manual `workflow_dispatch` with
  `run_walltime: true` on a non-default branch; manual dispatch on the default
  branch also requires `CODSPEED_MACRO_ENABLED=true`) so V8 TurboFan/Maglev JIT
  behavior is measured directly.
