---
'@tanstack/router-plugin': patch
---

- Rspack's options callbacks (`TanStackRouterGeneratorRspack(() => ({ … }))`, `TanStackRouterCodeSplitterRspack(() => ({ … }))`): the options the callback leaves out take their defaults, as with an options object.
- `codeSplitGroupings` accepts a parenthesized group (`[(['loader']), ['component']]`).
- A route option already wrapped in `lazyRouteComponent` or `lazyFn` is no longer wrapped again, so its `preload()` loads its module.
- A reassigned handler named under a computed key of a route's `server` option (`{ ['GET']: get }`) fails the build like one under a plain key.
- webpack and Rspack resolve the router config and relative route paths against the compiler's `context`, not the working directory, and a `mode: 'none'` build no longer includes route HMR code.
- webpack and Rspack persistent caches: a module the cache restores that has become a route (listed in `virtualRouteConfig` since) is built again, and split.
- A route option written as a method that stays in the route module no longer moves a value it shares with a split option into a shared module that runs before the route module's earlier statements.
