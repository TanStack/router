# SSR Benchmarks

Cross-framework SSR request-loop benchmarks for:

- `@tanstack/react-start`
- `@tanstack/solid-start`
- `@tanstack/vue-start`

Most benchmarks build a TanStack Start app with file-based routes and run Vitest against the built server handler.
The [held React document case](./scenarios/streaming/react/speed.held.bench.ts) renders and drains a multi-chunk page for a bot without hydration. It prepares the element tree, request and router outside timing and checks the full response afterward.
The [React postamble case](./scenarios/streaming/react/speed.postamble.bench.ts) prepares a suspended article and keeps hydration pending until renderer EOF. It times releasing the article and draining the response, including React's patch and the late data before the document close.
The [React split-close case](./scenarios/streaming/react/speed.split-close.bench.ts) instead feeds 64 patch scripts directly to the built TanStack Router SSR transform. Each `</script>` is split after `</`. The `beforeEach` hook prepares a fresh router and pending serializer outside timing; the timed drain finishes serialization at renderer EOF.
The [hydration-owner case](./scenarios/streaming/react/speed.hydration-owner.bench.ts) runs once in the React suite. It times only the drain of 4,095 flat 4 KiB sources plus the completion marker from the built TanStack Router owner. An untimed preflight checks the output against the [streaming worker](../../packages/router-core/benchmarks/ssr-streaming/worker.ts).
Keep one `ssrBench` per `speed*.bench.ts` file, with sanity checks outside the callback. The [registration helper](./bench.ts)
preserves `test('ssr', ...)` and applies the [CodSpeed naming and timing policy](../README.md#manual-walltime-profiling).
Both aggregate and framework-specific targets run isolated files serially.

During CodSpeed analysis, nested React layouts wait one event-loop turn
before setting up each router. Split-close drains instead collect before
preparing the next stream. CodSpeed already collects just before measurement,
but not between warmups. These setup steps are outside timing and do not run
in local sampling or walltime mode. In [six fresh processes per revision](https://app.codspeed.io/TanStack/router/runs/6b29787e019791ae1b641339),
the two 16-match renders and the split-close drain each varied by less than
0.35% across both revisions.

## Layout

- `react/` - React Start baseline benchmark + Vitest config
- `solid/` - Solid Start baseline benchmark + Vitest config
- `vue/` - Vue Start baseline benchmark + Vitest config
- `vitest.react.config.ts`, `vitest.solid.config.ts`, `vitest.vue.config.ts` - per-framework aggregate configs that run the baseline first, then scenario projects
- `scenarios/<scenario>/<framework>/` - isolated scenario apps

Scenario app layout:

```text
scenarios/<scenario>/<framework>/
  vite.config.ts
  speed.bench.ts
  tsconfig.json
  src/
    router.tsx
    routes/
    routeTree.gen.ts
```

Each scenario uses one app per framework instead of sharing routes in the baseline app. This keeps route-tree size, middleware, Start options, and generated route trees isolated so one scenario cannot shift another scenario's numbers. The existing baseline apps and bench names stay stable for CodSpeed continuity.

The [router construction benchmark](./react/speed.router-construction.bench.ts) reuses the React baseline's generated route tree and primes the server cache before timing. Each batch creates 32 fresh routers and calls `router.update()` on each with a new server history, the request origin and TanStack Start options. It excludes route-tree construction, HTTP handling, loading and rendering.

## Scenario Responsibilities

Each scenario isolates one Start server-side responsibility so benchmark changes can be attributed to a specific feature area.

| Scenario                                 | Start server-side responsibility                                                                                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react/`, `solid/`, `vue/` baseline apps | Document SSR for nested file routes, route matching, search parsing, and full-page HTML response generation.                                                                                                              |
| `assets`                                 | Per-request asset pipeline work: CSS inlining, CDN asset URL transforms with uncached manifest resolution, and response `Link` header collection for early hints.                                                         |
| `before-load`                            | Nested `beforeLoad` execution: sequential per-match context building, context merging across matches, and context consumption by loaders during document SSR.                                                             |
| `control-flow`                           | Loader-thrown `redirect`, `notFound`, plain errors, unmatched routes, and route `headers()` emission, including HTTP status selection, redirect `location` headers, route error boundaries, and not-found HTML rendering. |
| `global-middleware`                      | Global `createStart` middleware registration: request middleware wrapping document SSR, server-function, and server-route requests, plus global function middleware on server functions.                                  |
| `head`                                   | Nested route `head` evaluation, title/meta/link serialization, and head-entry deduplication during SSR.                                                                                                                   |
| `loaders`                                | Nested route loader execution, loader deps from search params, router context reads, and dehydrated loader payload generation.                                                                                            |
| `query-integration`                      | TanStack Start SSR with TanStack Query integration (`setupRouterSsrQueryIntegration`): loader `ensureQueryData` prefetching, staggered `<Suspense>` query streaming, query-stream dehydration, and per-request cleanup.   |
| `rewrites`                               | Composed location rewrites from router `basepath` plus locale input/output rewrites; unprefixed URLs redirect to `/app/*` when the basepath output rewrite canonicalizes them.                                            |
| `serialization`                          | Dehydration and RPC serialization of rich non-plain-JSON types: seroval native types in loader payloads, custom serialization adapters, and shallow-error serialization.                                                  |
| `selective-ssr`                          | Route-level `ssr` modes: rendered server HTML with `ssr: true`, dehydrated data without HTML with `ssr: 'data-only'`, and client-only omission with `ssr: false`.                                                         |
| `server-fn-transport`                    | Non-JSON server-function transport: multipart/FormData request decoding, raw `Response` returns, and `RawStream` streamed responses through the binary frame protocol.                                                    |
| `server-fns`                             | `createServerFn` GET/POST request handling, thrown redirect/notFound results, sendContext serialization, SSR-time direct calls, middleware context, input validation, and URL discovery.                                  |
| `server-routes`                          | File route `server.handlers` dispatch for parameterized JSON API routes without document HTML rendering.                                                                                                                  |
| `server-routes-middleware`               | Server route request middleware chains, middleware-provided context merging, and handler access to accumulated context.                                                                                                   |
| `streaming`                              | Deferred loader data, `Await`/Suspense fallback output, larger streamed HTML body scanning, streamed HTML ordering, and later dehydration payload emission.                                                               |

The [static Early Hints case](./scenarios/assets/react/speed.static-early-hints.bench.ts) runs the shared TanStack Start collector in the React assets project. Each batch delivers script and CSS links to `onEarlyHints` for 32 fresh collectors using the same matched routes and manifest. It excludes rendering, asset transforms and HTTP 103 transmission.

The [static hydration benchmarks](./react/static-hydration.tsx) render 12 `visible()` or `load()` boundaries in separate cases. Each builds the element tree before timing and checks the HTML against plain `div` and `Suspense` wrappers afterward.

## React Links

The regular React CodSpeed shards include [12 isolated Link workers](./scenarios/links/react)
using the production TanStack Router server build. They reuse the
[React Link workloads](../client-nav/README.md#opt-in-react-link-performance-suite)
and check rendered anchors before timing. Compare rows within the same group:

- **Fresh:** four requests per sample, each creating history and a router,
  loading, rendering 200 Links and four legacy controls, then destroying history.
  Legacy and future active Links both exercise 40 repeated destinations, 200
  unique destinations, and active/inactive props with structured search and
  render children. The full 13-case comparison is available via the linked targets.
- **Loaded:** one `renderToString` of 200 Links on an already loaded router.
  Native anchors and forwarding hosts compare legacy intent with future active
  Links using a hoisted plan. Native anchors also cover inline plan construction
  and a plain future Link with no matching or preload. Only the plain row omits
  active output. Server rendering does not install triggers or fetch destinations.

These measure neither TanStack Start request handling nor hydration. Select a
single worker with `pnpm benchmark:ssr scenarios/links/react/speed.unique-active.bench.ts`.
Revision comparisons of this project require `/future` and `/triggers` in both builds.

## Nested React layouts

The default React suite also measures TanStack Router's `renderRouterToString`,
including HTML response creation, without hydration or TanStack Start request
handling. Each pair renders the same nested sections at 4, 8, 16 or 32
matches, including the root. Every non-leaf renders
an `Outlet`. `nested-outlets` reads each breadcrumb directly from the route's
static data. `nested-matches` calls `useMatches()` at every level, including
the leaf, and indexes the list once for that level's breadcrumb.
At depth eight, `nested-from` and `nested-nearest` render the same breadcrumbs
via `useMatch` with an explicit route ID and `useMatch({ strict: false })`
respectively.
`nested-bound` and `nested-bound-selected` use `getRouteApi(from).useMatch`
at those same eight levels, without options and with a breadcrumb selector.

Each render gets a fresh server router loaded once before timing. Afterward,
the benchmark checks the match count and all rendered breadcrumbs in order.
Each scenario and depth has its own file and worker. For example:

```bash
pnpm benchmark:ssr react/speed.nested-outlets-16.bench.ts
pnpm benchmark:ssr react/speed.nested-matches-16.bench.ts
```

## Run

The [local CPU runner](../README.md#local-cpu-benchmarks) builds through Nx
before running all apps, one framework or a single benchmark file:

```bash
pnpm benchmark:ssr
pnpm benchmark:ssr --framework react
pnpm benchmark:ssr react/speed.router-construction.bench.ts
pnpm benchmark:ssr scenarios/loaders/vue/speed.bench.ts
pnpm benchmark:ssr scenarios/assets/react/speed.static-early-hints.bench.ts
```

Build framework-specific benchmark apps:

```bash
pnpm nx run @benchmarks/ssr:build:react --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/ssr:build:solid --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/ssr:build:vue --outputStyle=stream --skipRemoteCache
```

PR checks select each changed app's `test:types` target. It depends on the
same `test:types:ssr` task as the full suite, so Nx runs the compiler once
per app without building or timing the benchmark. When adding an app, keep
both targets and include `speed*.bench.ts` in its `tsconfig.json`.

Inspect the PR task graph for one benchmark without running any tasks:

```bash
pnpm test:pr --files=benchmarks/ssr/scenarios/assets/react/speed.assets-linked-css-control.bench.ts --graph=stdout
```

Typecheck the entire SSR suite:

```bash
pnpm nx run @benchmarks/ssr:test:types --outputStyle=stream --skipRemoteCache
```

Run one scenario app manually through Nx:

```bash
pnpm nx run @benchmarks/ssr-<scenario>-<framework>:build:ssr --outputStyle=stream --skipRemoteCache
pnpm nx run @benchmarks/ssr-<scenario>-<framework>:test:types:ssr --outputStyle=stream --skipRemoteCache
```

Use `react`, `solid`, or `vue` for `<framework>`. The baseline projects use `@benchmarks/ssr-<framework>` without a scenario segment.

## Request Conventions

- Document GET loops use `accept: text/html`, matching the baseline request shape.
- Server-function loops must include `sec-fetch-site: same-origin` so the default CSRF middleware accepts the request.
- Loops that expect non-200 responses pass a custom `validateResponse` to `runRequestLoop`.
- Bench loops must build deterministic requests from the seeded random helper and consume response bodies through `runRequestLoop` or `runSsrRequestLoop`.
- Keep payload construction out of the way of serialization. The streaming fixture prepares 96 templates of 192 characters once, and the `query-integration` fixture prepares its summary and section item templates once, then stamps fresh per-request payloads with the request ID. Compare runs with the same fixtures: removing data-generation work changes the baseline, not the speed of TanStack Start.

## Optional React Link workloads

The [opt-in Link suite](../client-nav/README.md#opt-in-react-link-performance-suite)
adds focused standalone React Router SSR coverage for params/updaters,
inheritance, search middlewares, optional/splat segments, encoding, masks,
rewrites, and active props. Each timed batch creates four fresh routers and
renders their Links to HTML; it does not measure Start HTTP/streaming overhead.

```bash
CI=1 NX_DAEMON=false pnpm nx run @benchmarks/react-link-performance:test:perf:ssr --outputStyle=stream --skipRemoteCache -- --run
```

These cases are excluded from this directory's aggregate projects and normal
CodSpeed dependency graph; they only run through the dedicated target above.
