# @tanstack/solid-start

## 2.0.0-rc.13

### Patch Changes

- [#9178](https://github.com/TanStack/router/pull/9178) [`3f70417`](https://github.com/TanStack/router/commit/3f7041762cda41d11be79c0ff32c8b4976e3e57d) - Reuse loaded entry modules across Solid Start server function requests while keeping each request's router, middleware and serialization options independent.

- Updated dependencies [[`9fb18f9`](https://github.com/TanStack/router/commit/9fb18f9c764b8e5039428769d34bfe4ccbc40761), [`7e5c0fc`](https://github.com/TanStack/router/commit/7e5c0fcd5111fd7bed6a8dfadecd9095953e2572), [`082036b`](https://github.com/TanStack/router/commit/082036bfec80bf92b6a10c14a1690611c5e2049e)]:
  - @tanstack/solid-router@2.0.0-rc.13
  - @tanstack/solid-start-client@2.0.0-rc.13
  - @tanstack/solid-start-server@2.0.0-rc.13

## 2.0.0-rc.12

### Patch Changes

- [#8973](https://github.com/TanStack/router/pull/8973) [`db63251`](https://github.com/TanStack/router/commit/db632514f52d6e78c966c4a633d3a87dbbccb8e8) - Stop importing `@tanstack/start-server-core/request-scope`, which no published `@tanstack/start-server-core` exports. The server-function handler now uses `createServerEntry` and `handleStartError` from `@tanstack/start-server-core/request-response`.

- Updated dependencies [[`850c460`](https://github.com/TanStack/router/commit/850c460e4b5ea9013c64bf7971dff19bd9941230)]:
  - @tanstack/solid-router@2.0.0-rc.12
  - @tanstack/solid-start-client@2.0.0-rc.12
  - @tanstack/solid-start-server@2.0.0-rc.12

## 2.0.0-rc.11

### Patch Changes

- [#8946](https://github.com/TanStack/router/pull/8946) [`b81b955`](https://github.com/TanStack/router/commit/b81b95577dd27afe62718fe1fc81d7622bed16f0) - Bump solid-js and @solidjs/web to ^2.0.1 and @solidjs/vite-plugin to ^3.0.1, @tanstack/solid-query and @tanstack/solid-query-devtools to ^6.0.0-rc.6 across the monorepo (with @solidjs/babel-plugin 2.0.1 for the webpack path and the `@rsbuild/plugin-solid` compiler overrides), and raise the Solid packages' solid-js / @solidjs/web peer floors to 2.0.1.

- [#8885](https://github.com/TanStack/router/pull/8885) [`04e5e4d`](https://github.com/TanStack/router/commit/04e5e4d9e2a5bf92a5b6d81bf84ac3a033acc962) - Bump solid-js and @solidjs/web to ^2.0.0-rc.21 and @solidjs/vite-plugin to ^3.0.0-next.57 across the monorepo (with @solidjs/babel-plugin 2.0.0-rc.21 for the webpack path and the `@rsbuild/plugin-solid` compiler overrides), and raise the Solid packages' solid-js / @solidjs/web peer floors to 2.0.0-rc.21.

- Updated dependencies [[`b81b955`](https://github.com/TanStack/router/commit/b81b95577dd27afe62718fe1fc81d7622bed16f0), [`04e5e4d`](https://github.com/TanStack/router/commit/04e5e4d9e2a5bf92a5b6d81bf84ac3a033acc962)]:
  - @tanstack/solid-router@2.0.0-rc.11
  - @tanstack/solid-start-client@2.0.0-rc.11
  - @tanstack/solid-start-server@2.0.0-rc.11

## 2.0.0-rc.10

### Patch Changes

- [#8837](https://github.com/TanStack/router/pull/8837) [`887caaf`](https://github.com/TanStack/router/commit/887caaf00c137dd32a067dffe7f3de85662f7b17) - Bump solid-js and @solidjs/web to ^2.0.0-rc.20 and @solidjs/vite-plugin to ^3.0.0-next.54 across the monorepo (with @solidjs/babel-plugin 2.0.0-rc.20 for the webpack path and the `@rsbuild/plugin-solid` compiler overrides), and raise the Solid packages' solid-js / @solidjs/web peer floors to 2.0.0-rc.20.

- Updated dependencies [[`887caaf`](https://github.com/TanStack/router/commit/887caaf00c137dd32a067dffe7f3de85662f7b17)]:
  - @tanstack/solid-router@2.0.0-rc.10
  - @tanstack/solid-start-client@2.0.0-rc.10
  - @tanstack/solid-start-server@2.0.0-rc.10

## 2.0.0-rc.9

### Patch Changes

- [#8751](https://github.com/TanStack/router/pull/8751) [`acd08ef`](https://github.com/TanStack/router/commit/acd08ef685fc164c836ec85b9cde940a4580b0b9) - Bump solid-js and @solidjs/web to ^2.0.0-rc.16 and @solidjs/vite-plugin to ^3.0.0-next.51 across the monorepo (with @solidjs/babel-plugin 2.0.0-rc.16 for the webpack path and the `@rsbuild/plugin-solid` compiler overrides), and raise the Solid packages' solid-js / @solidjs/web peer floors to 2.0.0-rc.16. @solidjs/vite-plugin 3.0.0-next.51 peer-requires rc.16 and no longer adds a `$$moduleUrl` export to SSR entry chunks, which Cloudflare Workers rejected (solidjs/solid-vite-plugin#423).

  Bump @tanstack/solid-query to ^6.0.0-rc.5 and move @tanstack/solid-query-devtools off its exact 6.0.0-rc.1 pin to ^6.0.0-rc.5; every solid-js export the rc.5 devtools import exists in rc.16.

  `<Await>` no longer renders its children with `undefined` data while hydrating a streamed deferred promise. seroval has already settled the promise by then, but `defer()` only records the result in a `.then` callback, so `<Await>` now reads seroval's synchronous status markers when the deferred state is still pending.

- [#8467](https://github.com/TanStack/router/pull/8467) [`0dc3a9e`](https://github.com/TanStack/router/commit/0dc3a9e3a56f589578d8bae994171211f7b148c6) - Bump solid-js and @solidjs/web to ^2.0.0-rc.9 and @solidjs/vite-plugin to ^3.0.0-next.44 across the monorepo (with @solidjs/babel-plugin 2.0.0-rc.9 for the webpack path). @solidjs/vite-plugin 3.0.0-next.44 peer-requires solid-js ^2.0.0-rc.9 and ships the rc.9 compiler.

  rc.9 changed `serverFunctionUrl` to describe a `GET()` reference's own call (`serverFunctionUrl(fn, ...args)`) and moved the id-based form-post address to `serverFunctionActionUrl` / `parseServerFunctionActionUrl` (solidjs/solid#3440); @tanstack/solid-start's server-function handler now uses those.

  Rsbuild apps: `@rsbuild/plugin-solid@2.0.0-rc.0` hard-pins the rc.6 compiler, which emits the old delegated-event key (`el.$$click`) that the rc.9 runtime no longer reads (`_$$click`), so delegated handlers never fire. Until the plugin ships an rc.9-based release, override its `@solidjs/compiler` and `@solidjs/babel-plugin` to 2.0.0-rc.9 (the monorepo does this in `pnpm-workspace.yaml`).

- [#8569](https://github.com/TanStack/router/pull/8569) [`665e9d8`](https://github.com/TanStack/router/commit/665e9d86a4c6fb630684677eb371b359d57c2efa) - Bump solid-js and @solidjs/web to ^2.0.0-rc.13 (and @solidjs/vite-plugin to ^3.0.0-next.46), and raise the Solid peer floors to 2.0.0-rc.13.

  @tanstack/solid-router moves off Solid's internal `sharedConfig` and the raw `_$HY` registry onto the public hydration API rc.13 ships (solidjs/solid#3718): `useHydrated` reads `isHydrating()`; the native SSR match transfer writes through `getHydrationWriter()` gated on `isHydratable()`, so it now respects `<NoHydration>`; and the client boot takes each match's entry with `takeHydrationValue()`.

- Updated dependencies [[`acd08ef`](https://github.com/TanStack/router/commit/acd08ef685fc164c836ec85b9cde940a4580b0b9), [`0dc3a9e`](https://github.com/TanStack/router/commit/0dc3a9e3a56f589578d8bae994171211f7b148c6), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`1015223`](https://github.com/TanStack/router/commit/10152238ab8cdc993ace477f19ca19d4d3ce3a61), [`665e9d8`](https://github.com/TanStack/router/commit/665e9d86a4c6fb630684677eb371b359d57c2efa), [`81ee38e`](https://github.com/TanStack/router/commit/81ee38eee5695cfdeb623f085f7e54b0e1ef2fe5)]:
  - @tanstack/solid-router@2.0.0-rc.9
  - @tanstack/solid-start-client@2.0.0-rc.9
  - @tanstack/solid-start-server@2.0.0-rc.9

## 2.0.0-rc.8

### Patch Changes

- [#8348](https://github.com/TanStack/router/pull/8348) [`8981eb7`](https://github.com/TanStack/router/commit/8981eb78775ef3ff3701b51189e2d9dff34b488f) - Bump solid-js and @solidjs/web to ^2.0.0-rc.8 and @solidjs/vite-plugin to ^3.0.0-next.43 across the monorepo (with @rsbuild/plugin-solid ^2.0.0-rc.0 and @solidjs/babel-plugin ^2.0.0-rc.8 for the rsbuild/webpack paths). rc.8 is ESM-only and declares `engines.node >= 22.12`. @solidjs/vite-plugin 3.0.0-next.43 is the first release that honors `resolve.noExternal` patterns when it externalizes the dependencies of packages that consume the Solid runtime (solidjs/solid-vite-plugin#360); on next.41 and next.42, `vite dev` fails for TanStack Start apps with "Package import specifier '#tanstack-router-entry' is not defined".

- Updated dependencies [[`8981eb7`](https://github.com/TanStack/router/commit/8981eb78775ef3ff3701b51189e2d9dff34b488f), [`465d15a`](https://github.com/TanStack/router/commit/465d15a15d82ff583adb7deba3f3e83dac98a6b8), [`d46b8ee`](https://github.com/TanStack/router/commit/d46b8ee00b942855cef525d83d2e28b6d31b41b7), [`9de3573`](https://github.com/TanStack/router/commit/9de3573f7f838dfcc2f0992300497fe7e442b12b), [`bf7f924`](https://github.com/TanStack/router/commit/bf7f924b602061c73edd4fb6d0535cc0d727098e)]:
  - @tanstack/solid-router@2.0.0-rc.8
  - @tanstack/solid-start-client@2.0.0-rc.8
  - @tanstack/solid-start-server@2.0.0-rc.8

## 2.0.0-rc.7

### Patch Changes

- Updated dependencies [[`a09b50c`](https://github.com/TanStack/router/commit/a09b50cac19250236455cce0ce76e2551a0afe59)]:
  - @tanstack/solid-router@2.0.0-rc.7
  - @tanstack/solid-start-client@2.0.0-rc.7
  - @tanstack/solid-start-server@2.0.0-rc.7

## 2.0.0-rc.6

### Patch Changes

- Updated dependencies [[`cc25e82`](https://github.com/TanStack/router/commit/cc25e8227829a938aa3ff7b67648a45f84f9df31), [`cc25e82`](https://github.com/TanStack/router/commit/cc25e8227829a938aa3ff7b67648a45f84f9df31), [`cc25e82`](https://github.com/TanStack/router/commit/cc25e8227829a938aa3ff7b67648a45f84f9df31)]:
  - @tanstack/solid-router@2.0.0-rc.6
  - @tanstack/solid-start-client@2.0.0-rc.6
  - @tanstack/solid-start-server@2.0.0-rc.6

## 2.0.0-rc.5

### Patch Changes

- [#8192](https://github.com/TanStack/router/pull/8192) [`96f50d9`](https://github.com/TanStack/router/commit/96f50d94a68ab1e52beb05769999d8959958256b) - Bump solid-js, @solidjs/web, and @solidjs/signals to ^2.0.0-rc.6 across the monorepo. rc.6 provides the named flight-data source API (registerFlightDataSource / two-argument subscribeFlightData) that the Start single-flight integration now requires; @tanstack/solid-start's peer floor moves to rc.6 accordingly.

- [#8192](https://github.com/TanStack/router/pull/8192) [`96f50d9`](https://github.com/TanStack/router/commit/96f50d94a68ab1e52beb05769999d8959958256b) - Adopt Solid's multi-source single-flight protocol: the router's flight data (loader/match state, dehydrated data) registers under its own source id (`tsr`), so other caches' slices — e.g. solid-query's `sq` — coexist on the same mutation response instead of competing for a single consumer slot, and a user-supplied `collectFlightData` hook adds data alongside the router's rather than displacing it. Requires solid-js / @solidjs/web 2.0.0-rc.6+ (named flight-data sources).

- Updated dependencies [[`96f50d9`](https://github.com/TanStack/router/commit/96f50d94a68ab1e52beb05769999d8959958256b), [`96f50d9`](https://github.com/TanStack/router/commit/96f50d94a68ab1e52beb05769999d8959958256b), [`b445b89`](https://github.com/TanStack/router/commit/b445b892819f70e4e2650a4df7ce18e718a0ddcb)]:
  - @tanstack/solid-router@2.0.0-rc.5
  - @tanstack/solid-start-client@2.0.0-rc.5
  - @tanstack/solid-start-server@2.0.0-rc.5

## 2.0.0-rc.4

### Patch Changes

- [#8189](https://github.com/TanStack/router/pull/8189) [`22fd367`](https://github.com/TanStack/router/commit/22fd367d8103edd0150acf3be75af9aa03eec6c3) - Bump solid-js and @solidjs/web to ^2.0.0-rc.4 and @solidjs/vite-plugin to ^3.0.0-next.35 across the monorepo.

- [#8189](https://github.com/TanStack/router/pull/8189) [`22fd367`](https://github.com/TanStack/router/commit/22fd367d8103edd0150acf3be75af9aa03eec6c3) - Patch @rsbuild/plugin-solid's native `solid` loader options for SSR builds. Since 2.0.0-beta.1 the plugin compiles through its own loader (native compiler by default) instead of registering babel-preset-solid, so the babel preset patch never fired and node-target bundles were compiled in dom mode, crashing at import with "Client-only API called on the server side". The rsbuild start plugin now patches the loader's `solid` options (`generate: 'ssr'` on node targets, `hydratable: true`) alongside the legacy babel preset patch.

- [#8189](https://github.com/TanStack/router/pull/8189) [`22fd367`](https://github.com/TanStack/router/commit/22fd367d8103edd0150acf3be75af9aa03eec6c3) - Support per-call AbortSignals for Solid server functions. solid-js 2.0.0-rc.4 added the per-call invocation channel (`invoke(fn, { signal }, ...args)`) and moved server function id resolution from the `X-Server-Function` header to the request url pathname; the client rpc now rides that channel when a `signal` is passed to a server function, and the server handler resolves/normalizes ids via the url. The previously skipped abort e2e tests are re-enabled.

- Updated dependencies [[`22fd367`](https://github.com/TanStack/router/commit/22fd367d8103edd0150acf3be75af9aa03eec6c3)]:
  - @tanstack/solid-router@2.0.0-rc.4
  - @tanstack/solid-start-client@2.0.0-rc.4
  - @tanstack/solid-start-server@2.0.0-rc.4

## 2.0.0-rc.3

### Patch Changes

- [#8170](https://github.com/TanStack/router/pull/8170) [`a09f492`](https://github.com/TanStack/router/commit/a09f492463986c7553573dcb535d94bf8eea1ae9) - Run Solid Start server functions through the Solid 2 server-function runtime, including request handling, serialization, middleware, direct SSR calls, and no-JS forms.

  POST server functions now use Solid 2's single-flight transport to return updated Router loader and hydration data with the mutation response.

- Updated dependencies [[`a09f492`](https://github.com/TanStack/router/commit/a09f492463986c7553573dcb535d94bf8eea1ae9)]:
  - @tanstack/solid-router@2.0.0-rc.3
  - @tanstack/solid-start-client@2.0.0-rc.3
  - @tanstack/solid-start-server@2.0.0-rc.3

## 2.0.0-rc.2

### Patch Changes

- [#8166](https://github.com/TanStack/router/pull/8166) [`eaa2e8d`](https://github.com/TanStack/router/commit/eaa2e8d5ce0df6b55e3bb787844e44e1a49f6548) - Bump solid-js and @solidjs/web to ^2.0.0-rc.2 and @solidjs/vite-plugin to ^3.0.0-next.32 across the monorepo.

- Updated dependencies [[`eaa2e8d`](https://github.com/TanStack/router/commit/eaa2e8d5ce0df6b55e3bb787844e44e1a49f6548)]:
  - @tanstack/solid-router@2.0.0-rc.2
  - @tanstack/solid-start-client@2.0.0-rc.2
  - @tanstack/solid-start-server@2.0.0-rc.2

## 2.0.0-rc.1

### Patch Changes

- [#8081](https://github.com/TanStack/router/pull/8081) [`252caa8`](https://github.com/TanStack/router/commit/252caa85343cdb6ff8d599b266f213bd14f6ece2) - `lazyRouteComponent` now delegates to Solid's `lazy()` using its `{ export }`
  option (solid-js 2.0.0-rc.1): the module namespace passes through untouched,
  so SSR'd route chunks resolve their client assets (stylesheet links,
  modulepreload hints, hydration gating) through the client-assets manifest,
  and hydration claims the component synchronously from the preloaded module.
  Failed chunk downloads are retried by the next preload or render, and the
  module-not-found reload-once behavior is unchanged. Solid packages are
  bumped to the 2.0.0-rc.1 line (`@solidjs/vite-plugin` 3.0.0-next.30).

- [#8080](https://github.com/TanStack/router/pull/8080) [`b60b741`](https://github.com/TanStack/router/commit/b60b741a882ef5f55544b437decb29b09e7e547e) - Register head tags through Solid's `useHead` registry. `HeadContent` now
  feeds the route-derived tags to Solid's head registry as one reactive group
  instead of rendering elements in-tree: the registry owns head emission on
  both runtimes (SSR splicing/streaming and client-side patching), replacing
  the manual relocate-into-head, imperative script injection, and
  `document.title` syncing. Inline scripts and styles carry a stable
  content-derived key so server and client reconcile on the same identity.
  `HeadContent` can now be rendered anywhere in the tree. The dedicated
  development entry (`index.dev`) and its `development` export conditions are
  retired along with it.
- Updated dependencies [[`252caa8`](https://github.com/TanStack/router/commit/252caa85343cdb6ff8d599b266f213bd14f6ece2), [`b60b741`](https://github.com/TanStack/router/commit/b60b741a882ef5f55544b437decb29b09e7e547e)]:
  - @tanstack/solid-start-client@2.0.0-rc.1
  - @tanstack/solid-start-server@2.0.0-rc.1
  - @tanstack/solid-router@2.0.0-rc.1

## 2.0.0-rc.0

### Patch Changes

- [#8058](https://github.com/TanStack/router/pull/8058) [`56cc90e`](https://github.com/TanStack/router/commit/56cc90ea2c29b8d8c3aa21252b60f0995083b713) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-rc.0`, and migrate from `vite-plugin-solid` to its new name `@solidjs/vite-plugin` at `3.0.0-next.28`

  `vite-plugin-solid` was renamed to `@solidjs/vite-plugin`; its final release (`3.0.0-next.27`) is a re-export shim over the new package. `@solidjs/vite-plugin@3.0.0-next.28` requires `solid-js`/`@solidjs/web` `^2.0.0-rc.0`, so the rename and the `rc` bump land together.

  `@tanstack/router-plugin` is intentionally untouched: it detects the Solid JSX plugin by its Vite plugin _name_ (`solid`), which the renamed package still registers, and its `vite-plugin-solid` peer is optional — so it keeps working for both Solid 1 and Solid 2 consumers without a change.

  Also bumps `@tanstack/solid-query` and `@tanstack/solid-query-devtools` to `^6.0.0-rc.0` (whose peer requires `solid-js >=2.0.0-rc.0`), and converges `@tanstack/query-core` on `5.101.4` — `solid-query` depends on query-core `5.101.0`, which previously resolved to a stale `5.99.0` and produced two incompatible `QueryClient` types.

- Updated dependencies [[`56cc90e`](https://github.com/TanStack/router/commit/56cc90ea2c29b8d8c3aa21252b60f0995083b713)]:
  - @tanstack/solid-router@2.0.0-rc.0
  - @tanstack/solid-start-client@2.0.0-rc.0
  - @tanstack/solid-start-server@2.0.0-rc.0

## 2.0.0-beta.31

### Patch Changes

- [#8014](https://github.com/TanStack/router/pull/8014) [`980ed57`](https://github.com/TanStack/router/commit/980ed5794acd88b8dccf8e2969ecdf9106ff7b0a) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.32`

- Updated dependencies [[`980ed57`](https://github.com/TanStack/router/commit/980ed5794acd88b8dccf8e2969ecdf9106ff7b0a)]:
  - @tanstack/solid-router@2.0.0-beta.30
  - @tanstack/solid-start-client@2.0.0-beta.30
  - @tanstack/solid-start-server@2.0.0-beta.30

## 2.0.0-beta.30

### Patch Changes

- [#7928](https://github.com/TanStack/router/pull/7928) [`3d40733`](https://github.com/TanStack/router/commit/3d40733d4a053dfde499f9f0b55cf7c1d5624915) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.29`

- Updated dependencies [[`3d40733`](https://github.com/TanStack/router/commit/3d40733d4a053dfde499f9f0b55cf7c1d5624915)]:
  - @tanstack/solid-router@2.0.0-beta.29
  - @tanstack/solid-start-client@2.0.0-beta.29
  - @tanstack/solid-start-server@2.0.0-beta.29

## 2.0.0-beta.29

### Patch Changes

- [#7916](https://github.com/TanStack/router/pull/7916) [`84c43e0`](https://github.com/TanStack/router/commit/84c43e0595c4f5b69291bf75a6e380c47543d319) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.27`

- Updated dependencies [[`84c43e0`](https://github.com/TanStack/router/commit/84c43e0595c4f5b69291bf75a6e380c47543d319)]:
  - @tanstack/solid-router@2.0.0-beta.28
  - @tanstack/solid-start-client@2.0.0-beta.28
  - @tanstack/solid-start-server@2.0.0-beta.28

## 2.0.0-beta.28

### Patch Changes

- [#7888](https://github.com/TanStack/router/pull/7888) [`a7e9835`](https://github.com/TanStack/router/commit/a7e9835e1c333688bde4da482745f50d9c5a7f8c) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.25`

- Updated dependencies [[`a7e9835`](https://github.com/TanStack/router/commit/a7e9835e1c333688bde4da482745f50d9c5a7f8c)]:
  - @tanstack/solid-router@2.0.0-beta.27
  - @tanstack/solid-start-client@2.0.0-beta.27
  - @tanstack/solid-start-server@2.0.0-beta.27

## 2.0.0-beta.27

### Patch Changes

- [#7865](https://github.com/TanStack/router/pull/7865) [`714e11f`](https://github.com/TanStack/router/commit/714e11f1915d3356134bea1ed8ab74617d91f55b) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.21`

- Updated dependencies [[`714e11f`](https://github.com/TanStack/router/commit/714e11f1915d3356134bea1ed8ab74617d91f55b)]:
  - @tanstack/solid-router@2.0.0-beta.26
  - @tanstack/solid-start-client@2.0.0-beta.26
  - @tanstack/solid-start-server@2.0.0-beta.26

## 2.0.0-beta.26

### Patch Changes

- [#7850](https://github.com/TanStack/router/pull/7850) [`62f3b26`](https://github.com/TanStack/router/commit/62f3b2697f6da8d495af880d808064dc10962786) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.20`

- Updated dependencies [[`62f3b26`](https://github.com/TanStack/router/commit/62f3b2697f6da8d495af880d808064dc10962786)]:
  - @tanstack/solid-router@2.0.0-beta.25
  - @tanstack/solid-start-client@2.0.0-beta.25
  - @tanstack/solid-start-server@2.0.0-beta.25

## 2.0.0-beta.25

### Patch Changes

- [#7813](https://github.com/TanStack/router/pull/7813) [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.17`

- [#7813](https://github.com/TanStack/router/pull/7813) [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.18`

- [#7813](https://github.com/TanStack/router/pull/7813) [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.19` and `vite-plugin-solid` to `3.0.0-next.11`

- Updated dependencies [[`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482), [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482), [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482), [`ebe104c`](https://github.com/TanStack/router/commit/ebe104c01c35229d755458febe8ea40fb446a482)]:
  - @tanstack/solid-router@2.0.0-beta.24
  - @tanstack/solid-start-client@2.0.0-beta.24
  - @tanstack/solid-start-server@2.0.0-beta.24

## 2.0.0-beta.24

### Patch Changes

- Updated dependencies [[`f9b0e57`](https://github.com/TanStack/router/commit/f9b0e57ce00780b1887bd50a6543c0ad4ff5b8e7)]:
  - @tanstack/solid-router@2.0.0-beta.23
  - @tanstack/solid-start-client@2.0.0-beta.23
  - @tanstack/solid-start-server@2.0.0-beta.23

## 2.0.0-beta.23

### Patch Changes

- [#7688](https://github.com/TanStack/router/pull/7688) [`259efbe`](https://github.com/TanStack/router/commit/259efbe5301df3246f1a13dd7eece24f1d3038f9) - Upgrade `solid-js` and `@solidjs/web` to `2.0.0-beta.15`

- Updated dependencies [[`41e7a24`](https://github.com/TanStack/router/commit/41e7a24f693b0f58c2bef89a2b8c4d084acbd531), [`51b4bd4`](https://github.com/TanStack/router/commit/51b4bd4f372ac81ac0cd5a3cf51150f7b799c95e), [`259efbe`](https://github.com/TanStack/router/commit/259efbe5301df3246f1a13dd7eece24f1d3038f9)]:
  - @tanstack/solid-router@2.0.0-beta.22
  - @tanstack/solid-start-client@2.0.0-beta.22
  - @tanstack/solid-start-server@2.0.0-beta.22

## 2.0.0-beta.22

### Patch Changes

- [#7532](https://github.com/TanStack/router/pull/7532) [`ff136aa`](https://github.com/TanStack/router/commit/ff136aaea6f03446fb5aedc17319974106b72165) - fix: use TSR_DEFERRED_PROMISE

- Updated dependencies [[`ff136aa`](https://github.com/TanStack/router/commit/ff136aaea6f03446fb5aedc17319974106b72165)]:
  - @tanstack/solid-start-client@2.0.0-beta.21
  - @tanstack/solid-start-server@2.0.0-beta.21
  - @tanstack/solid-router@2.0.0-beta.21

## 2.0.0-beta.21

### Patch Changes

- [#7528](https://github.com/TanStack/router/pull/7528) [`440a0c9`](https://github.com/TanStack/router/commit/440a0c92708c977d146e694fe828707dc7e61c3f) - sync main

- Updated dependencies [[`440a0c9`](https://github.com/TanStack/router/commit/440a0c92708c977d146e694fe828707dc7e61c3f)]:
  - @tanstack/solid-start-client@2.0.0-beta.20
  - @tanstack/solid-start-server@2.0.0-beta.20
  - @tanstack/solid-router@2.0.0-beta.20

## 2.0.0-beta.20

### Patch Changes

- Fix two related issues with HeadContent in solid-router ([#7510](https://github.com/TanStack/router/pull/7510))

- Updated dependencies [[`129d043`](https://github.com/TanStack/router/commit/129d043f2d2b6049a9e151398d05ad73b97f4005)]:
  - @tanstack/solid-start-client@2.0.0-beta.19
  - @tanstack/solid-start-server@2.0.0-beta.19
  - @tanstack/solid-router@2.0.0-beta.19

## 2.0.0-beta.19

### Patch Changes

- Upgrade to solidjs beta 14 ([#7415](https://github.com/TanStack/router/pull/7415))

- Updated dependencies [[`e69ffb3`](https://github.com/TanStack/router/commit/e69ffb3734003a7663c786b2ce81931900c05eca)]:
  - @tanstack/solid-start-client@2.0.0-beta.18
  - @tanstack/solid-start-server@2.0.0-beta.18
  - @tanstack/solid-router@2.0.0-beta.18

## 2.0.0-beta.18

### Patch Changes

- Upgrade to solid v2 beta 10 ([#7284](https://github.com/TanStack/router/pull/7284))

- Updated dependencies [[`401272e`](https://github.com/TanStack/router/commit/401272e306218defaa2406c4bb9f00766bd9027e)]:
  - @tanstack/solid-start-client@2.0.0-beta.17
  - @tanstack/solid-start-server@2.0.0-beta.17
  - @tanstack/solid-router@2.0.0-beta.17

## 2.0.0-beta.17

### Patch Changes

- Updated dependencies [[`67b46d7`](https://github.com/TanStack/router/commit/67b46d75464e994245221615fc96f74a2e30525f)]:
  - @tanstack/solid-router@2.0.0-beta.16
  - @tanstack/solid-start-client@2.0.0-beta.16
  - @tanstack/solid-start-server@2.0.0-beta.16

## 2.0.0-beta.16

### Patch Changes

- Update to solid v2 beta 8 ([#7241](https://github.com/TanStack/router/pull/7241))

- Updated dependencies [[`b3fedfc`](https://github.com/TanStack/router/commit/b3fedfcd4ee5b199c438a5c58df4d3331901d012)]:
  - @tanstack/solid-start-client@2.0.0-beta.15
  - @tanstack/solid-start-server@2.0.0-beta.15
  - @tanstack/solid-router@2.0.0-beta.15

## 2.0.0-beta.15

### Patch Changes

- chore: bump solid 2 to beta.7 ([#7210](https://github.com/TanStack/router/pull/7210))

- Updated dependencies [[`2332fb2`](https://github.com/TanStack/router/commit/2332fb26f960ec859b164e12f94b69fe49e9425f)]:
  - @tanstack/solid-start-client@2.0.0-beta.14
  - @tanstack/solid-start-server@2.0.0-beta.14
  - @tanstack/solid-router@2.0.0-beta.14

## 2.0.0-beta.14

### Patch Changes

- fix: pin solid 2 beta.6 due to server range with -experimental tag ([#7171](https://github.com/TanStack/router/pull/7171))

- Updated dependencies [[`85eb16c`](https://github.com/TanStack/router/commit/85eb16c6ade53e7cd704b4a1f294509e37630435)]:
  - @tanstack/solid-start-client@2.0.0-beta.13
  - @tanstack/solid-start-server@2.0.0-beta.13
  - @tanstack/solid-router@2.0.0-beta.13

## 2.0.0-beta.13

### Patch Changes

- Upgrade to Solid v2.0.0-beta.6 ([#7145](https://github.com/TanStack/router/pull/7145))

- Updated dependencies [[`673ab70`](https://github.com/TanStack/router/commit/673ab700239a1cf86f2b9574ac185c9bb8839d9a)]:
  - @tanstack/solid-start-client@2.0.0-beta.12
  - @tanstack/solid-start-server@2.0.0-beta.12
  - @tanstack/solid-router@2.0.0-beta.12

## 2.0.0-beta.12

### Patch Changes

- fix: adjust pre-release ranges ([#7130](https://github.com/TanStack/router/pull/7130))

- Updated dependencies [[`72ebb55`](https://github.com/TanStack/router/commit/72ebb55236ca9e05798345f645702703ff3eb5c4)]:
  - @tanstack/solid-start-client@2.0.0-beta.11
  - @tanstack/solid-start-server@2.0.0-beta.11
  - @tanstack/solid-router@2.0.0-beta.11

## 2.0.0-beta.11

### Patch Changes

- chore: sync main to pre-release branch ([#7106](https://github.com/TanStack/router/pull/7106))

- Updated dependencies [[`bb6285d`](https://github.com/TanStack/router/commit/bb6285d888cc7d0b36786541fa16f8d4abf67bba)]:
  - @tanstack/solid-start-client@2.0.0-beta.10
  - @tanstack/solid-start-server@2.0.0-beta.10
  - @tanstack/solid-router@2.0.0-beta.10

## 2.0.0-alpha.10

### Patch Changes

- chore: bump solid-query and vite-plugin-solid ([#7103](https://github.com/TanStack/router/pull/7103))

- Updated dependencies [[`15652a5`](https://github.com/TanStack/router/commit/15652a590d666d7ff566e8f9c102ca9f3792418d)]:
  - @tanstack/solid-start-client@2.0.0-alpha.9
  - @tanstack/solid-start-server@2.0.0-alpha.9
  - @tanstack/solid-router@2.0.0-alpha.9

## 2.0.0-alpha.9

### Patch Changes

- Upgrade to Solid 2.0.0-beta.5 ([#7102](https://github.com/TanStack/router/pull/7102))

- Updated dependencies [[`bf15f69`](https://github.com/TanStack/router/commit/bf15f69973ca435a1db010b5bf62de2267602906)]:
  - @tanstack/solid-router@2.0.0-alpha.8
  - @tanstack/solid-start-client@2.0.0-alpha.8
  - @tanstack/solid-start-server@2.0.0-alpha.8

## 2.0.0-alpha.8

### Patch Changes

- chore: sync main branch with store refactor ([#7001](https://github.com/TanStack/router/pull/7001))

- Updated dependencies [[`7232349`](https://github.com/TanStack/router/commit/72323492afec4e901df16eb32a523ca384c9c48a)]:
  - @tanstack/solid-start-client@2.0.0-alpha.7
  - @tanstack/solid-start-server@2.0.0-alpha.7
  - @tanstack/solid-router@2.0.0-alpha.7

## 2.0.0-alpha.7

### Patch Changes

- Update to beta.4 ([#6991](https://github.com/TanStack/router/pull/6991))

- Updated dependencies [[`0f8dca9`](https://github.com/TanStack/router/commit/0f8dca93e7f8cd8f48d06d2dffa4e5d66c6b3b1e)]:
  - @tanstack/solid-start-client@2.0.0-alpha.6
  - @tanstack/solid-start-server@2.0.0-alpha.6
  - @tanstack/solid-router@2.0.0-alpha.6

## 2.0.0-alpha.6

### Patch Changes

- fix: better rollupOptions/rolldownOptions handling ([#6990](https://github.com/TanStack/router/pull/6990))

## 2.0.0-alpha.5

### Patch Changes

- fix: add vite 8 compat ([`dfd64e4`](https://github.com/TanStack/router/commit/dfd64e4a08e74ef292c6bd7baab77283c258bb92))

- Updated dependencies [[`dfd64e4`](https://github.com/TanStack/router/commit/dfd64e4a08e74ef292c6bd7baab77283c258bb92)]:
  - @tanstack/solid-start-client@2.0.0-alpha.5
  - @tanstack/solid-start-server@2.0.0-alpha.5
  - @tanstack/solid-router@2.0.0-alpha.5

## 2.0.0-alpha.4

### Patch Changes

- Bump to solid js 2.0.0-beta.3 ([#6943](https://github.com/TanStack/router/pull/6943))

- Updated dependencies [[`c3e1932`](https://github.com/TanStack/router/commit/c3e19322e384f461baf714a650b4c015c55da7e6)]:
  - @tanstack/solid-router@2.0.0-alpha.4
  - @tanstack/solid-start-client@2.0.0-alpha.4
  - @tanstack/solid-start-server@2.0.0-alpha.4

## 2.0.0-alpha.3

### Patch Changes

- build: bundle packages with rolldown ([#6931](https://github.com/TanStack/router/pull/6931))

- Updated dependencies [[`b95b106`](https://github.com/TanStack/router/commit/b95b1061d34579e1fe7fd7ec781e743ec6fe31fe)]:
  - @tanstack/solid-start-client@2.0.0-alpha.3
  - @tanstack/solid-start-server@2.0.0-alpha.3
  - @tanstack/solid-router@2.0.0-alpha.3

## 2.0.0-alpha.2

### Patch Changes

- Updated dependencies [[`9ce7f97`](https://github.com/TanStack/router/commit/9ce7f97ef29e1b1adad54c7e5803fee4e792ae28)]:
  - @tanstack/solid-router@2.0.0-alpha.2
  - @tanstack/solid-start-client@2.0.0-alpha.2
  - @tanstack/solid-start-server@2.0.0-alpha.2

## 2.0.0-alpha.1

### Patch Changes

- bump to alpha.1 ([`4c5bb71`](https://github.com/TanStack/router/commit/4c5bb71d320df8aa9cb41a67103b671335a1bb7d))

- Updated dependencies [[`4c5bb71`](https://github.com/TanStack/router/commit/4c5bb71d320df8aa9cb41a67103b671335a1bb7d)]:
  - @tanstack/solid-start-client@2.0.0-alpha.1
  - @tanstack/solid-start-server@2.0.0-alpha.1
  - @tanstack/solid-router@2.0.0-alpha.1

## 2.0.0-alpha.0

### Major Changes

- solid v2 pre-release for solid-router and start ([#6904](https://github.com/TanStack/router/pull/6904))

### Patch Changes

- Updated dependencies [[`a0191af`](https://github.com/TanStack/router/commit/a0191afd21afe0e7571af8b0faab171f62e71db7)]:
  - @tanstack/solid-start-client@2.0.0-alpha.0
  - @tanstack/solid-start-server@2.0.0-alpha.0
  - @tanstack/solid-router@2.0.0-alpha.0

## 1.168.35

### Patch Changes

- Updated dependencies [[`45c4ad8`](https://github.com/TanStack/router/commit/45c4ad8d629e291fab70c37900525449e415ffcd)]:
  - @tanstack/solid-router@1.170.19
  - @tanstack/solid-start-client@1.168.17
  - @tanstack/solid-start-server@1.167.24
  - @tanstack/start-client-core@1.170.15
  - @tanstack/start-plugin-core@1.171.27
  - @tanstack/start-server-core@1.169.19

## 1.168.34

### Patch Changes

- Updated dependencies [[`65f7b7f`](https://github.com/TanStack/router/commit/65f7b7f791272f2ea581a1fe0fcd43183bc01162)]:
  - @tanstack/start-server-core@1.169.18
  - @tanstack/start-plugin-core@1.171.26
  - @tanstack/solid-start-server@1.167.23

## 1.168.33

### Patch Changes

- Updated dependencies [[`7592555`](https://github.com/TanStack/router/commit/7592555b86c968efbc8c817ac0cf6fdae60aabe0)]:
  - @tanstack/start-plugin-core@1.171.25

## 1.168.32

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.24

## 1.168.31

### Patch Changes

- Updated dependencies [[`ffdd64e`](https://github.com/TanStack/router/commit/ffdd64e842acacbc9d368a4803a9e474e9f0c0ff)]:
  - @tanstack/start-plugin-core@1.171.23

## 1.168.30

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.22

## 1.168.29

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.21

## 1.168.28

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.18
  - @tanstack/solid-start-client@1.168.16
  - @tanstack/solid-start-server@1.167.22
  - @tanstack/start-client-core@1.170.14
  - @tanstack/start-plugin-core@1.171.20
  - @tanstack/start-server-core@1.169.17

## 1.168.27

### Patch Changes

- Updated dependencies [[`ba52d2b`](https://github.com/TanStack/router/commit/ba52d2b8f9e95d6becd1be14c020b35f3231e02c)]:
  - @tanstack/start-client-core@1.170.13
  - @tanstack/solid-router@1.170.17
  - @tanstack/solid-start-client@1.168.15
  - @tanstack/solid-start-server@1.167.21
  - @tanstack/start-plugin-core@1.171.19
  - @tanstack/start-server-core@1.169.16

## 1.168.26

### Patch Changes

- Updated dependencies [[`96eca43`](https://github.com/TanStack/router/commit/96eca43ab8ee21917a8075521bef6dcf15fc7a43), [`41e7a24`](https://github.com/TanStack/router/commit/41e7a24f693b0f58c2bef89a2b8c4d084acbd531), [`e499164`](https://github.com/TanStack/router/commit/e499164c722841271af4aa2215483476bdb94c94)]:
  - @tanstack/start-server-core@1.169.15
  - @tanstack/solid-router@1.170.16
  - @tanstack/start-plugin-core@1.171.18
  - @tanstack/solid-start-server@1.167.20
  - @tanstack/solid-start-client@1.168.14

## 1.168.25

### Patch Changes

- [#7566](https://github.com/TanStack/router/pull/7566) [`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825) - Add `validator()` as the canonical server function and middleware validator method. Deprecate `inputValidator()` and emit compiler warnings for remaining uses.

- Updated dependencies [[`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825)]:
  - @tanstack/start-client-core@1.170.12
  - @tanstack/start-plugin-core@1.171.17
  - @tanstack/solid-start-client@1.168.13
  - @tanstack/start-server-core@1.169.14
  - @tanstack/solid-start-server@1.167.19

## 1.168.24

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.15
  - @tanstack/solid-start-client@1.168.12
  - @tanstack/solid-start-server@1.167.18
  - @tanstack/start-client-core@1.170.11
  - @tanstack/start-plugin-core@1.171.16
  - @tanstack/start-server-core@1.169.13

## 1.168.23

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.14
  - @tanstack/solid-start-client@1.168.11
  - @tanstack/solid-start-server@1.167.17
  - @tanstack/start-client-core@1.170.10
  - @tanstack/start-plugin-core@1.171.15
  - @tanstack/start-server-core@1.169.12

## 1.168.22

### Patch Changes

- Updated dependencies [[`ac10815`](https://github.com/TanStack/router/commit/ac10815f387d25b15163ff711b4049e8f8482d01)]:
  - @tanstack/solid-router@1.170.13
  - @tanstack/solid-start-client@1.168.10
  - @tanstack/solid-start-server@1.167.16
  - @tanstack/start-client-core@1.170.9
  - @tanstack/start-plugin-core@1.171.14
  - @tanstack/start-server-core@1.169.11

## 1.168.21

### Patch Changes

- Updated dependencies [[`301f6ba`](https://github.com/TanStack/router/commit/301f6ba4599386edd6fb3b8423938c48eedb501f)]:
  - @tanstack/start-plugin-core@1.171.13
  - @tanstack/solid-router@1.170.12
  - @tanstack/solid-start-client@1.168.9
  - @tanstack/solid-start-server@1.167.15
  - @tanstack/start-client-core@1.170.8
  - @tanstack/start-server-core@1.169.10

## 1.168.20

### Patch Changes

- Updated dependencies [[`8091918`](https://github.com/TanStack/router/commit/80919186cbdd0deb948b46fe328881a14a08f414)]:
  - @tanstack/start-plugin-core@1.171.12

## 1.168.19

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.11
  - @tanstack/solid-start-client@1.168.8
  - @tanstack/solid-start-server@1.167.14
  - @tanstack/start-client-core@1.170.7
  - @tanstack/start-plugin-core@1.171.11
  - @tanstack/start-server-core@1.169.9

## 1.168.18

### Patch Changes

- [#7509](https://github.com/TanStack/router/pull/7509) [`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b) - feat(rsbuild): add RSC support

- Updated dependencies [[`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b)]:
  - @tanstack/start-plugin-core@1.171.10
  - @tanstack/start-server-core@1.169.8
  - @tanstack/solid-start-server@1.167.13

## 1.168.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.10
  - @tanstack/solid-start-client@1.168.7
  - @tanstack/solid-start-server@1.167.12
  - @tanstack/start-client-core@1.170.6
  - @tanstack/start-plugin-core@1.171.9
  - @tanstack/start-server-core@1.169.7

## 1.168.16

### Patch Changes

- Updated dependencies [[`d1997b6`](https://github.com/TanStack/router/commit/d1997b66d7c24c1d64772bb8bab5caf9c6d9cc48)]:
  - @tanstack/start-server-core@1.169.6
  - @tanstack/solid-router@1.170.9
  - @tanstack/solid-start-server@1.167.11
  - @tanstack/start-plugin-core@1.171.8
  - @tanstack/solid-start-client@1.168.6
  - @tanstack/start-client-core@1.170.5

## 1.168.15

### Patch Changes

- Updated dependencies [[`9c09bca`](https://github.com/TanStack/router/commit/9c09bca59e9613e9a6fd9b7149b0737898e705d6)]:
  - @tanstack/start-plugin-core@1.171.7
  - @tanstack/start-server-core@1.169.5
  - @tanstack/solid-start-server@1.167.10

## 1.168.14

### Patch Changes

- [#7492](https://github.com/TanStack/router/pull/7492) [`71fb329`](https://github.com/TanStack/router/commit/71fb3297e93a126e1bcfd9eeb0626cc4b8df8dd8) - Avoid pulling the client hydration entry into root `@tanstack/react-start` and `@tanstack/solid-start` imports by re-exporting `Hydrate` from framework client Hydrate-only subpaths.

- Updated dependencies [[`71fb329`](https://github.com/TanStack/router/commit/71fb3297e93a126e1bcfd9eeb0626cc4b8df8dd8)]:
  - @tanstack/solid-start-client@1.168.5

## 1.168.13

### Patch Changes

- Fix serialization adapter module resolution in TanStack Start. Vite dev now uses clean runtime-specific virtual module IDs instead of browser requests containing encoded null-byte virtual IDs, which avoids reverse proxy failures. When no serialization adapters are configured, Vite and Rsbuild now resolve `#tanstack-start-plugin-adapters` through the package empty-adapter fallback. ([#7484](https://github.com/TanStack/router/pull/7484))

- Publish matching TanStack Start dev server packages so fresh installs do not pair a Start plugin that no longer provides `tanstack-start-injected-head-scripts:v` with an older Start server runtime that still imports it. ([#7487](https://github.com/TanStack/router/pull/7487))

- Updated dependencies [[`a82cec6`](https://github.com/TanStack/router/commit/a82cec69474c366b36efdb3f43c4efe8311c485a), [`d8be4f8`](https://github.com/TanStack/router/commit/d8be4f8adf912128c96b7f83e9a6c49fb24b5eed)]:
  - @tanstack/start-plugin-core@1.171.6
  - @tanstack/start-client-core@1.170.4
  - @tanstack/start-server-core@1.169.4
  - @tanstack/solid-start-client@1.168.4
  - @tanstack/solid-start-server@1.167.9

## 1.168.12

### Patch Changes

- Add Vite bundled dev mode support for TanStack Start. Start now recognizes Vite's `experimental.bundledDev` opt-in, uses the bundled dev client entry in the dev manifest, keeps server requests pointed at the latest client build output, and preserves import-protection behavior for bundled client dev. ([#7482](https://github.com/TanStack/router/pull/7482))

- Updated dependencies [[`90adda9`](https://github.com/TanStack/router/commit/90adda91aab7212cbcdb6159176b39d9ed01b827)]:
  - @tanstack/start-plugin-core@1.171.5

## 1.168.11

### Patch Changes

- Add support for Rsbuild client output formats, including module output by default and IIFE output for classic script environments. ([#7477](https://github.com/TanStack/router/pull/7477))

  Client entry scripts and preloads are now represented as root route manifest assets, script preloads follow the manifest script format, and script asset cross-origin configuration uses the `script` key. The `transformAssets` script callback context now exposes only `kind: 'script'` and `url`, keeping script format handling internal to manifest rendering.

- Fix Rsbuild server function metadata replay when Rspack restores modules from its persistent cache. ([#7477](https://github.com/TanStack/router/pull/7477))

  Server function metadata is now stored on Rspack module build info and replayed from cached modules before resolver modules are rebuilt, preventing warm restarts from losing server function registrations.

- Updated dependencies [[`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509), [`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509)]:
  - @tanstack/solid-router@1.170.8
  - @tanstack/start-plugin-core@1.171.4
  - @tanstack/start-server-core@1.169.3
  - @tanstack/solid-start-client@1.168.3
  - @tanstack/solid-start-server@1.167.8
  - @tanstack/start-client-core@1.170.3

## 1.168.10

### Patch Changes

- Explicitly re-export public API names from `@tanstack/start-client-core` (`createServerFn`, `createMiddleware`, `createStart`, `createCsrfMiddleware`, `createIsomorphicFn`, `createClientOnlyFn`, `createServerOnlyFn`) alongside the existing `export *`. The explicit named re-exports are registered at link time (via Vite SSR's `defineExport` at `fileStartIndex`), so the namespace has these getters before any import body runs — survives the cold-start SSR cycle through user middleware where `export *` would otherwise produce a partial facade (`createMiddleware is not a function`). Workaround for vitejs/vite#22491 / #22493. ([#7466](https://github.com/TanStack/router/pull/7466))

- Updated dependencies []:
  - @tanstack/solid-router@1.170.7
  - @tanstack/solid-start-client@1.168.2
  - @tanstack/solid-start-server@1.167.7
  - @tanstack/start-client-core@1.170.2
  - @tanstack/start-plugin-core@1.171.3
  - @tanstack/start-server-core@1.169.2

## 1.168.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.2

## 1.168.8

### Patch Changes

- Updated dependencies [[`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960)]:
  - @tanstack/solid-router@1.170.6
  - @tanstack/solid-start-client@1.168.1
  - @tanstack/solid-start-server@1.167.6
  - @tanstack/start-client-core@1.170.1
  - @tanstack/start-plugin-core@1.171.1
  - @tanstack/start-server-core@1.169.1

## 1.168.7

### Patch Changes

- Updated dependencies [[`5fa9e55`](https://github.com/TanStack/router/commit/5fa9e555f3a2edb5e45586623e6bcbfa7f7c7a6b)]:
  - @tanstack/solid-start-client@1.168.0
  - @tanstack/start-client-core@1.170.0
  - @tanstack/start-plugin-core@1.171.0
  - @tanstack/start-server-core@1.169.0
  - @tanstack/solid-start-server@1.167.5
  - @tanstack/solid-router@1.170.5

## 1.168.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.4
  - @tanstack/solid-start-client@1.167.4
  - @tanstack/solid-start-server@1.167.4
  - @tanstack/start-client-core@1.169.4
  - @tanstack/start-plugin-core@1.170.6
  - @tanstack/start-server-core@1.168.4

## 1.168.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.5

## 1.168.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.3
  - @tanstack/solid-start-client@1.167.3
  - @tanstack/solid-start-server@1.167.3
  - @tanstack/start-client-core@1.169.3
  - @tanstack/start-plugin-core@1.170.4
  - @tanstack/start-server-core@1.168.3

## 1.168.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.2
  - @tanstack/solid-start-client@1.167.2
  - @tanstack/solid-start-server@1.167.2
  - @tanstack/start-client-core@1.169.2
  - @tanstack/start-plugin-core@1.170.3
  - @tanstack/start-server-core@1.168.2

## 1.168.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.2

## 1.168.1

### Patch Changes

- Updated dependencies [[`2387a2e`](https://github.com/TanStack/router/commit/2387a2eea0683004cc400b9f71bed5944eb60110)]:
  - @tanstack/start-plugin-core@1.170.1
  - @tanstack/start-server-core@1.168.1
  - @tanstack/solid-router@1.170.1
  - @tanstack/solid-start-client@1.167.1
  - @tanstack/solid-start-server@1.167.1
  - @tanstack/start-client-core@1.169.1

## 1.168.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

### Patch Changes

- Updated dependencies [[`201e150`](https://github.com/TanStack/router/commit/201e150bd1412bae2faa9ce53f0fefcb7574ac14), [`5ae2ae5`](https://github.com/TanStack/router/commit/5ae2ae5e0f8ce32e02667a482ea9be52a6150240)]:
  - @tanstack/solid-router@1.170.0
  - @tanstack/solid-start-client@1.167.0
  - @tanstack/solid-start-server@1.167.0
  - @tanstack/start-client-core@1.169.0
  - @tanstack/start-plugin-core@1.170.0
  - @tanstack/start-server-core@1.168.0

## 1.167.62

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.20

## 1.167.61

### Patch Changes

- Updated dependencies [[`35e88f0`](https://github.com/TanStack/router/commit/35e88f04996d71019a1868b7b06ecb4ddbc9df9e)]:
  - @tanstack/start-client-core@1.168.2
  - @tanstack/start-plugin-core@1.169.19
  - @tanstack/start-server-core@1.167.30
  - @tanstack/solid-router@1.169.2
  - @tanstack/solid-start-client@1.166.47
  - @tanstack/solid-start-server@1.166.51

## 1.167.60

### Patch Changes

- Updated dependencies [[`056337e`](https://github.com/TanStack/router/commit/056337ef02ccbeaf45ec8533a227761be869e8f3)]:
  - @tanstack/start-plugin-core@1.169.18

## 1.167.59

### Patch Changes

- Updated dependencies [[`afa40ef`](https://github.com/TanStack/router/commit/afa40ef46c273c53646ba33f607fc618a07ffede)]:
  - @tanstack/start-server-core@1.167.29
  - @tanstack/solid-start-server@1.166.50
  - @tanstack/start-plugin-core@1.169.17

## 1.167.58

### Patch Changes

- Updated dependencies [[`709627f`](https://github.com/TanStack/router/commit/709627f3dbc6d97daa547a1401ef42a53bc4be32)]:
  - @tanstack/start-server-core@1.167.28
  - @tanstack/solid-start-server@1.166.49
  - @tanstack/start-plugin-core@1.169.16

## 1.167.57

### Patch Changes

- Add experimental HTTP 103 Early Hints support to Start server handlers. ([#7324](https://github.com/TanStack/router/pull/7324))

- Updated dependencies [[`238ea4a`](https://github.com/TanStack/router/commit/238ea4a4998ab3a7fd528b317e1935766ac65df8)]:
  - @tanstack/start-server-core@1.167.27
  - @tanstack/solid-start-server@1.166.48
  - @tanstack/start-plugin-core@1.169.15

## 1.167.56

### Patch Changes

- Updated dependencies [[`96818b8`](https://github.com/TanStack/router/commit/96818b8ba5ead6f1f027094841330182aff415b2)]:
  - @tanstack/start-plugin-core@1.169.14

## 1.167.55

### Patch Changes

- Updated dependencies [[`ae453b7`](https://github.com/TanStack/router/commit/ae453b78624cac1b574f0d1efbfbf6ca03922c6c)]:
  - @tanstack/start-plugin-core@1.169.13

## 1.167.54

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.169.1
  - @tanstack/solid-start-client@1.166.46
  - @tanstack/solid-start-server@1.166.47
  - @tanstack/start-client-core@1.168.1
  - @tanstack/start-plugin-core@1.169.12
  - @tanstack/start-server-core@1.167.26

## 1.167.53

### Patch Changes

- Updated dependencies [[`82b0613`](https://github.com/TanStack/router/commit/82b06132af776f74603ab27977cc277d6219a845)]:
  - @tanstack/start-client-core@1.168.0
  - @tanstack/solid-start-client@1.166.45
  - @tanstack/solid-start-server@1.166.46
  - @tanstack/start-plugin-core@1.169.11
  - @tanstack/start-server-core@1.167.25

## 1.167.52

### Patch Changes

- Updated dependencies [[`c4256c2`](https://github.com/TanStack/router/commit/c4256c2c857f392d2031cf87821e4c36a92d0382)]:
  - @tanstack/start-plugin-core@1.169.10

## 1.167.51

### Patch Changes

- Updated dependencies [[`761fcc0`](https://github.com/TanStack/router/commit/761fcc0c96dd96721b533a1fd9e2c972f222ef94)]:
  - @tanstack/start-plugin-core@1.169.9

## 1.167.50

### Patch Changes

- Updated dependencies [[`c992495`](https://github.com/TanStack/router/commit/c992495bf4010ff4c3597bb1f3b1ba02594e857e)]:
  - @tanstack/solid-router@1.169.0
  - @tanstack/solid-start-client@1.166.44
  - @tanstack/solid-start-server@1.166.45
  - @tanstack/start-client-core@1.167.22
  - @tanstack/start-plugin-core@1.169.8
  - @tanstack/start-server-core@1.167.24

## 1.167.49

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.26
  - @tanstack/solid-start-client@1.166.43
  - @tanstack/solid-start-server@1.166.44
  - @tanstack/start-client-core@1.167.21
  - @tanstack/start-plugin-core@1.169.7
  - @tanstack/start-server-core@1.167.23

## 1.167.48

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.25
  - @tanstack/solid-start-client@1.166.42
  - @tanstack/solid-start-server@1.166.43
  - @tanstack/start-client-core@1.167.20
  - @tanstack/start-plugin-core@1.169.6
  - @tanstack/start-server-core@1.167.22

## 1.167.47

### Patch Changes

- Updated dependencies [[`944b155`](https://github.com/TanStack/router/commit/944b1558965bf038eaf3c0dfb9e1ac3800d6fd3a)]:
  - @tanstack/solid-router@1.168.24
  - @tanstack/solid-start-client@1.166.41
  - @tanstack/solid-start-server@1.166.42

## 1.167.46

### Patch Changes

- Don't externalize `@tanstack/solid-query` during SSR to avoid duplicate `QueryClientContext` instances ([#7267](https://github.com/TanStack/router/pull/7267))

## 1.167.45

### Patch Changes

- Updated dependencies [[`41e37f8`](https://github.com/TanStack/router/commit/41e37f8a9c3d2a6e00e4ca6faabb6a596bc36a98), [`e054474`](https://github.com/TanStack/router/commit/e054474cd1df6f93cd69dd5d255013840441438e)]:
  - @tanstack/solid-router@1.168.23
  - @tanstack/solid-start-client@1.166.40
  - @tanstack/solid-start-server@1.166.41

## 1.167.44

### Patch Changes

- Updated dependencies [[`b732c8a`](https://github.com/TanStack/router/commit/b732c8ac26bd3b316e95b026ca2fc7c2c78a1ddd), [`d20c878`](https://github.com/TanStack/router/commit/d20c87813559ff00d0b4810c4b600d47b47eff2f)]:
  - @tanstack/solid-router@1.168.22
  - @tanstack/start-plugin-core@1.169.5
  - @tanstack/solid-start-client@1.166.39
  - @tanstack/solid-start-server@1.166.40

## 1.167.43

### Patch Changes

- Updated dependencies [[`8b97002`](https://github.com/TanStack/router/commit/8b97002af3f6d15204e60c55d3f5735b78bd7efe)]:
  - @tanstack/start-client-core@1.167.19
  - @tanstack/solid-start-client@1.166.38
  - @tanstack/solid-start-server@1.166.39
  - @tanstack/start-plugin-core@1.169.4
  - @tanstack/start-server-core@1.167.21

## 1.167.42

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.3

## 1.167.41

### Patch Changes

- Updated dependencies [[`4d864ee`](https://github.com/TanStack/router/commit/4d864eebbd184265eabb563d326ab409c93feb17)]:
  - @tanstack/solid-router@1.168.21
  - @tanstack/start-plugin-core@1.169.2
  - @tanstack/start-server-core@1.167.20
  - @tanstack/solid-start-client@1.166.37
  - @tanstack/solid-start-server@1.166.38
  - @tanstack/start-client-core@1.167.18

## 1.167.40

### Patch Changes

- Updated dependencies [[`9252206`](https://github.com/TanStack/router/commit/9252206e5aeafe53e31eb7baa491d07a597c4dc6)]:
  - @tanstack/start-plugin-core@1.169.1

## 1.167.39

### Patch Changes

- Split Start plugin core bundler APIs into explicit Vite and Rsbuild subpaths so projects only need the bundler they use. Mark both `vite` and `@rsbuild/core` peers as optional where Start exposes both integrations. ([#7249](https://github.com/TanStack/router/pull/7249))

- Updated dependencies [[`dda463c`](https://github.com/TanStack/router/commit/dda463c8b571519165d3adbc337db7a0b8be1072)]:
  - @tanstack/start-plugin-core@1.169.0

## 1.167.38

### Patch Changes

- rsbuild ([#7228](https://github.com/TanStack/router/pull/7228))

- Updated dependencies [[`91a7089`](https://github.com/TanStack/router/commit/91a708989d00537a21911e74ff60bbfec8266295)]:
  - @tanstack/start-plugin-core@1.168.0

## 1.167.37

### Patch Changes

- Updated dependencies [[`22dc152`](https://github.com/TanStack/router/commit/22dc15203379da15e6eaa225e61696039380aedd)]:
  - @tanstack/solid-router@1.168.20
  - @tanstack/solid-start-client@1.166.36
  - @tanstack/solid-start-server@1.166.37

## 1.167.36

### Patch Changes

- Updated dependencies [[`f7f0025`](https://github.com/TanStack/router/commit/f7f00250f39cf0276a984558e5d427e9270d9635)]:
  - @tanstack/start-plugin-core@1.167.35

## 1.167.35

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.19
  - @tanstack/solid-start-client@1.166.35
  - @tanstack/solid-start-server@1.166.36
  - @tanstack/start-client-core@1.167.17
  - @tanstack/start-plugin-core@1.167.34
  - @tanstack/start-server-core@1.167.19

## 1.167.34

### Patch Changes

- Updated dependencies [[`a581680`](https://github.com/TanStack/router/commit/a581680a27530469751b8ab419ada9ce66da4ffe)]:
  - @tanstack/start-plugin-core@1.167.33

## 1.167.33

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.32

## 1.167.32

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.31

## 1.167.31

### Patch Changes

- Updated dependencies [[`105d056`](https://github.com/TanStack/router/commit/105d05691a247779a63e7b688aa1207cce619339)]:
  - @tanstack/solid-router@1.168.18
  - @tanstack/start-plugin-core@1.167.30
  - @tanstack/solid-start-client@1.166.34
  - @tanstack/solid-start-server@1.166.35

## 1.167.30

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.29

## 1.167.29

### Patch Changes

- Updated dependencies [[`0e2c900`](https://github.com/TanStack/router/commit/0e2c9003c18ae07c09969189c028f277ea562a7a)]:
  - @tanstack/start-server-core@1.167.18
  - @tanstack/solid-start-server@1.166.34
  - @tanstack/start-plugin-core@1.167.28
  - @tanstack/solid-router@1.168.17
  - @tanstack/solid-start-client@1.166.33
  - @tanstack/start-client-core@1.167.16

## 1.167.28

### Patch Changes

- Updated dependencies [[`812792f`](https://github.com/TanStack/router/commit/812792fbda3caf97b300770855cf5641252f413b)]:
  - @tanstack/start-plugin-core@1.167.27
  - @tanstack/start-server-core@1.167.17
  - @tanstack/solid-router@1.168.16
  - @tanstack/solid-start-client@1.166.32
  - @tanstack/solid-start-server@1.166.33
  - @tanstack/start-client-core@1.167.15

## 1.167.27

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.15
  - @tanstack/solid-start-client@1.166.31
  - @tanstack/solid-start-server@1.166.32
  - @tanstack/start-client-core@1.167.14
  - @tanstack/start-plugin-core@1.167.26
  - @tanstack/start-server-core@1.167.16

## 1.167.26

### Patch Changes

- Updated dependencies [[`d3f20fb`](https://github.com/TanStack/router/commit/d3f20fbe7acf69c3bd108c5ddc9748ad47690b04)]:
  - @tanstack/start-plugin-core@1.167.25

## 1.167.25

### Patch Changes

- Updated dependencies [[`6355bb7`](https://github.com/TanStack/router/commit/6355bb75f7637ba77f06a923c18fdaf37720bb48)]:
  - @tanstack/start-server-core@1.167.15
  - @tanstack/solid-router@1.168.14
  - @tanstack/solid-start-server@1.166.31
  - @tanstack/start-plugin-core@1.167.24
  - @tanstack/solid-start-client@1.166.30
  - @tanstack/start-client-core@1.167.13

## 1.167.24

### Patch Changes

- migrate createStore > createAtom for simpler API ([#7150](https://github.com/TanStack/router/pull/7150))

- Updated dependencies [[`459057c`](https://github.com/TanStack/router/commit/459057cd2d90cff20d20e51d4964b0a8c950555e)]:
  - @tanstack/start-client-core@1.167.12
  - @tanstack/start-server-core@1.167.14
  - @tanstack/solid-router@1.168.13
  - @tanstack/solid-start-client@1.166.29
  - @tanstack/solid-start-server@1.166.30
  - @tanstack/start-plugin-core@1.167.23

## 1.167.23

### Patch Changes

- Updated dependencies [[`f8ac427`](https://github.com/TanStack/router/commit/f8ac427000c3fec99225926e72f9f2fc7a37231f)]:
  - @tanstack/start-server-core@1.167.13
  - @tanstack/start-client-core@1.167.11
  - @tanstack/solid-start-server@1.166.29
  - @tanstack/start-plugin-core@1.167.22
  - @tanstack/solid-start-client@1.166.28

## 1.167.22

### Patch Changes

- Updated dependencies [[`2d53c05`](https://github.com/TanStack/router/commit/2d53c056ef0b203de8a28bc92c24e8e604205d52)]:
  - @tanstack/start-server-core@1.167.12
  - @tanstack/start-plugin-core@1.167.21
  - @tanstack/solid-start-server@1.166.28

## 1.167.20

### Patch Changes

- Updated dependencies [[`3384abc`](https://github.com/TanStack/router/commit/3384abcffd98a68eb254b11221834bcbcdebec31)]:
  - @tanstack/start-plugin-core@1.167.19

## 1.167.19

### Patch Changes

- Updated dependencies [[`540d221`](https://github.com/TanStack/router/commit/540d22100d33415a1ddc9eb193f6aeb8184da77f)]:
  - @tanstack/solid-router@1.168.12
  - @tanstack/solid-start-client@1.166.27
  - @tanstack/solid-start-server@1.166.27

## 1.167.18

### Patch Changes

- Updated dependencies [[`b29d64d`](https://github.com/TanStack/router/commit/b29d64de0c400183114c12f82183f80e37d9ea5c)]:
  - @tanstack/solid-router@1.168.11
  - @tanstack/solid-start-client@1.166.26
  - @tanstack/solid-start-server@1.166.26

## 1.167.17

### Patch Changes

- Updated dependencies [[`4b9ed6c`](https://github.com/TanStack/router/commit/4b9ed6c5cb5437df8607c605728c8338dd2eb02c)]:
  - @tanstack/solid-router@1.168.10
  - @tanstack/solid-start-client@1.166.25
  - @tanstack/solid-start-server@1.166.25

## 1.167.16

### Patch Changes

- Updated dependencies [[`f7e9c5e`](https://github.com/TanStack/router/commit/f7e9c5e323793d1b28c96871819c265fd28ae397)]:
  - @tanstack/start-client-core@1.167.10
  - @tanstack/start-server-core@1.167.10
  - @tanstack/solid-start-client@1.166.24
  - @tanstack/solid-start-server@1.166.24
  - @tanstack/start-plugin-core@1.167.18

## 1.167.15

### Patch Changes

- Updated dependencies [[`796406d`](https://github.com/TanStack/router/commit/796406da66cfb12b518bb3ca326c9d541368fb06)]:
  - @tanstack/solid-router@1.168.9
  - @tanstack/solid-start-client@1.166.23
  - @tanstack/solid-start-server@1.166.23
  - @tanstack/start-client-core@1.167.9
  - @tanstack/start-plugin-core@1.167.17
  - @tanstack/start-server-core@1.167.9

## 1.167.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.8
  - @tanstack/solid-start-client@1.166.22
  - @tanstack/solid-start-server@1.166.22
  - @tanstack/start-client-core@1.167.8
  - @tanstack/start-plugin-core@1.167.16
  - @tanstack/start-server-core@1.167.8

## 1.167.13

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.15

## 1.167.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.7
  - @tanstack/solid-start-client@1.166.21
  - @tanstack/solid-start-server@1.166.21
  - @tanstack/start-client-core@1.167.7
  - @tanstack/start-plugin-core@1.167.14
  - @tanstack/start-server-core@1.167.7

## 1.167.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.6
  - @tanstack/solid-start-client@1.166.20
  - @tanstack/solid-start-server@1.166.20
  - @tanstack/start-client-core@1.167.6
  - @tanstack/start-plugin-core@1.167.13
  - @tanstack/start-server-core@1.167.6

## 1.167.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.12

## 1.167.9

### Patch Changes

- Updated dependencies [[`cf5f554`](https://github.com/TanStack/router/commit/cf5f5542476137a81515099ad740747e84512f9a)]:
  - @tanstack/solid-router@1.168.5
  - @tanstack/solid-start-client@1.166.19
  - @tanstack/solid-start-server@1.166.19
  - @tanstack/start-client-core@1.167.5
  - @tanstack/start-plugin-core@1.167.11
  - @tanstack/start-server-core@1.167.5

## 1.167.8

### Patch Changes

- Fix the `server-entry` package export types path so published packages include the expected declaration files, and add build-time package validation to catch similar export issues during CI. ([#7035](https://github.com/TanStack/router/pull/7035))

## 1.167.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.4
  - @tanstack/solid-start-client@1.166.18
  - @tanstack/solid-start-server@1.166.18
  - @tanstack/start-client-core@1.167.4
  - @tanstack/start-plugin-core@1.167.10
  - @tanstack/start-server-core@1.167.4

## 1.167.6

### Patch Changes

- Updated dependencies [[`ed9c43d`](https://github.com/TanStack/router/commit/ed9c43df7ab8c679f6e6833d94651a0a091b9880)]:
  - @tanstack/start-plugin-core@1.167.9

## 1.167.5

### Patch Changes

- Updated dependencies [[`d81d21a`](https://github.com/TanStack/router/commit/d81d21ad05c9401bf54b24acd29401e1e4fd624c)]:
  - @tanstack/solid-router@1.168.3
  - @tanstack/start-plugin-core@1.167.8
  - @tanstack/start-server-core@1.167.3
  - @tanstack/solid-start-client@1.166.17
  - @tanstack/solid-start-server@1.166.17
  - @tanstack/start-client-core@1.167.3

## 1.167.4

### Patch Changes

- Updated dependencies [[`6077120`](https://github.com/TanStack/router/commit/6077120efa59125ab79a6aff7cdb54ddae986d25)]:
  - @tanstack/start-plugin-core@1.167.7

## 1.167.3

### Patch Changes

- Updated dependencies [[`c9e1855`](https://github.com/TanStack/router/commit/c9e18555f3a5531e96de8f574cfca9edcdb18e5c)]:
  - @tanstack/solid-start-client@1.166.16
  - @tanstack/start-client-core@1.167.2
  - @tanstack/start-server-core@1.167.2
  - @tanstack/solid-router@1.168.2
  - @tanstack/solid-start-server@1.166.16
  - @tanstack/start-plugin-core@1.167.6

## 1.167.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.5

## 1.167.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.1
  - @tanstack/solid-start-client@1.166.15
  - @tanstack/solid-start-server@1.166.15
  - @tanstack/start-client-core@1.167.1
  - @tanstack/start-plugin-core@1.167.4
  - @tanstack/start-server-core@1.167.1

## 1.167.0

### Minor Changes

- remove pendingMatches, cachedMatches ([#6704](https://github.com/TanStack/router/pull/6704))
  move to signal-based reactivity
  solid uses its own native signals

### Patch Changes

- Updated dependencies [[`0545239`](https://github.com/TanStack/router/commit/054523900b2ee19308e5a88417dadfc6923afe30)]:
  - @tanstack/start-client-core@1.167.0
  - @tanstack/start-server-core@1.167.0
  - @tanstack/solid-router@1.168.0
  - @tanstack/solid-start-client@1.166.14
  - @tanstack/solid-start-server@1.166.14
  - @tanstack/start-plugin-core@1.167.3

## 1.166.18

### Patch Changes

- Updated dependencies [[`0f585d5`](https://github.com/TanStack/router/commit/0f585d5289c8a3b11697caa9b2aa3015d37d776e)]:
  - @tanstack/start-plugin-core@1.167.2

## 1.166.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.167.5
  - @tanstack/solid-start-client@1.166.13
  - @tanstack/solid-start-server@1.166.13
  - @tanstack/start-client-core@1.166.13
  - @tanstack/start-plugin-core@1.167.1
  - @tanstack/start-server-core@1.166.13

## 1.166.16

### Patch Changes

- Updated dependencies [[`6651473`](https://github.com/TanStack/router/commit/6651473d028a55c70f3f54af37a12b4379b46813)]:
  - @tanstack/start-plugin-core@1.167.0

## 1.166.15

### Patch Changes

- Add @tanstack/intent AI agent skills and CLI entry points for Router and Start packages ([#6866](https://github.com/TanStack/router/pull/6866))

- Updated dependencies [[`940151c`](https://github.com/TanStack/router/commit/940151cbed0c76c92a5cf196c0905b17a956ca7e), [`d637152`](https://github.com/TanStack/router/commit/d6371529b5ab09af7d81463a6c4082b092411967)]:
  - @tanstack/solid-router@1.167.4
  - @tanstack/start-client-core@1.166.12
  - @tanstack/start-server-core@1.166.12
  - @tanstack/start-plugin-core@1.166.15
  - @tanstack/solid-start-client@1.166.12
  - @tanstack/solid-start-server@1.166.12

## 1.166.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.167.3
  - @tanstack/solid-start-client@1.166.11
  - @tanstack/solid-start-server@1.166.11
  - @tanstack/start-client-core@1.166.11
  - @tanstack/start-plugin-core@1.166.14
  - @tanstack/start-server-core@1.166.11

## 1.166.13

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

- Updated dependencies [[`838b0eb`](https://github.com/TanStack/router/commit/838b0eb9a8bbbb987a0a6972c1446e01423bbd7b)]:
  - @tanstack/solid-router@1.167.2
  - @tanstack/solid-start-client@1.166.10
  - @tanstack/solid-start-server@1.166.10
  - @tanstack/start-client-core@1.166.10
  - @tanstack/start-plugin-core@1.166.13
  - @tanstack/start-server-core@1.166.10

## 1.166.12

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))

- Updated dependencies [[`ef9b241`](https://github.com/TanStack/router/commit/ef9b241f3cfe95cee40daa96da669f0ffd4a971a)]:
  - @tanstack/solid-start-client@1.166.9
  - @tanstack/solid-start-server@1.166.9
  - @tanstack/start-client-core@1.166.9
  - @tanstack/start-plugin-core@1.166.12
  - @tanstack/start-server-core@1.166.9
  - @tanstack/solid-router@1.167.1

## 1.166.11

### Patch Changes

- fix: add `xmlns:xhtml` to generated sitemap ([#6920](https://github.com/TanStack/router/pull/6920))

- Updated dependencies [[`bfd6e62`](https://github.com/TanStack/router/commit/bfd6e62780f1cb96c210ae405723c5ebc22b10b0)]:
  - @tanstack/start-plugin-core@1.166.11

## 1.166.10

### Patch Changes

- Updated dependencies [[`6f297a2`](https://github.com/TanStack/router/commit/6f297a249424c0fd1c1a56aa4fc12c8217be7b6a)]:
  - @tanstack/solid-router@1.167.0
  - @tanstack/solid-start-client@1.166.8
  - @tanstack/solid-start-server@1.166.8
  - @tanstack/start-client-core@1.166.8
  - @tanstack/start-plugin-core@1.166.10
  - @tanstack/start-server-core@1.166.8

## 1.166.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.166.9

## 1.166.8

### Patch Changes

- Updated dependencies [[`9a4d924`](https://github.com/TanStack/router/commit/9a4d924d2b60ffb0f7f3f8f11c95195222929870)]:
  - @tanstack/start-plugin-core@1.166.8
