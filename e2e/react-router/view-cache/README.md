# View Caching demo and e2e tests

This app tests and demonstrates `@tanstack/react-router/view-cache`. See the [View Caching guide](../../../docs/router/guide/view-caching.md) for the API.

## Run a variant

Start any variant on port 3000:

```sh
pnpm dev:default       # createViewCacheOutlet() + viewCachePrerender(), revisit: 'reuse'
pnpm dev:cold          # Classic Outlet baseline without <Activity>
pnpm dev:fresh         # revisit: 'fresh' (links mount new views, back/forward restore)
pnpm dev:opt-in        # defaultViewCache: false + viewCachePrerender({ mode: 'opt-in' })
pnpm dev:custom-evict  # Custom evict callback + matchCache caps + TanStack Query gcTime: 0
```

`pnpm bench` serves a production build of the default variant on port 3000, which gives more realistic timings than the dev server.

The app shows a telemetry panel with:

- click-to-paint, click-to-ready, and commit timings (click-to-ready is when the dashboard content, including Suspense data, has painted; it is also logged to the console),
- mount and effect counts, the number of live DOM nodes, and the number of cached loader entries,
- a switcher to change the variant at runtime,
- an A/B navigation loop that targets `/heavy` (500, 1500, or 5000 DOM nodes, reporting median click-to-paint) or the `/expensive` dashboard (reporting median click-to-ready).

The `/expensive` route (the "Dashboard" link in the sidebar) measures React rendering cost. Its preset links and search params turn each cost on or off (`0` disables it):

- `components` (default `3000`): components that use hooks and context and render only text.
- `rows` (default `50000`): rows generated, filtered, sorted, and aggregated during render, shown in a chart and a table with filter, sort, zoom, and scroll state.
- `fetchMs` (default `300`): the delay of a `useSuspenseQuery` that fetches on mount, without a route loader.

## E2E tests

Nx builds and tests each variant as its own target (`test:e2e--vite-preview--<variant>`). The tests check behavior such as stale data, restored state, and eviction without asserting timings.

```sh
CI=1 NX_DAEMON=false pnpm nx run-many -p tanstack-router-e2e-react-view-cache -t test:e2e --skipRemoteCache
```

## Benchmark

To benchmark every variant against `cold`, run:

```sh
pnpm bench:e2e
```

It builds the app once, serves it on `E2E_APP_PORT` (default 4173), and selects each variant at runtime, like the switcher. Each replica runs every scenario once per variant, each variant in a fresh browser context, and every other replica reverses the variant order, so machine load affects all variants alike.

For each variant, the report shows the median timing, the median speedup over `cold` in the same replicas with a 95% confidence interval, and the mounts per navigation (0 means a hidden view was shown again). Dashboard rows compare click-to-ready, because without view caching the dashboard first paints a loading fallback. The report is printed and written to `benchmark-results/<rate>x.md`, with the raw samples in `benchmark-results/<rate>x.json`.

The scenarios cover:

- first visits, which show the overhead of view caching,
- revisits and the browser Back button, which show its benefit,
- hovering the dashboard link, which prerenders on hover,
- a 100 ms press on a link that prerenders on `pointerdown`,
- `router.preloadRoute()` on a route with `viewCache: { prerender: true }`.

Options:

- `BENCH_ROUNDS`: replicas, default 10. The confidence interval needs at least 6.
- `BENCH_CPU_RATES`: CPU throttling rates, default `1,4`.
- `BENCH_VARIANTS`: variants to compare, default `cold,default,fresh,opt-in,custom-evict`.

In CI, the benchmark runs a single unthrottled replica only to check that the scenarios still work, and reports no timings.
