---
id: retainByCountFunction
title: retainByCount function (experimental)
---

> [!WARNING]
> `retainByCount` is experimental and may change in minor releases.

`retainByCount` builds a `CacheEvictFn` that caps how many off-screen visited and preloaded route matches stay cached. Pass the returned function to the router's [`matchCache`](./RouterOptionsType.md#matchcache-property-experimental) option to bound loader data retention, or to [`createViewCacheOutlet`](./createViewCacheOutletFunction.md) / [`<ViewCacheOutlet>`](./viewCacheOutletComponent.md) `evict` to bound hidden React `<Activity>` trees.

`retainByCount` is exported from `@tanstack/router-core` and re-exported by `@tanstack/react-router`, `@tanstack/solid-router`, and `@tanstack/vue-router`.

## `retainByCount` arguments

```tsx
type CacheEvictFn = (
  matches: ReadonlyArray<AnyRouteMatch>,
) => Iterable<AnyRouteMatch>

function retainByCount(caps: {
  maxVisited: number
  maxPreloaded: number
}): CacheEvictFn
```

### `caps.maxVisited`

- Type: `number`
- Required. Pass `Infinity` for no limit.
- Maximum number of off-screen visited matches (`match.preload === false`) to retain. Matches arrive newest first, so the oldest matches beyond this count are evicted. What "newest" means is described under [`matchCache`](./RouterOptionsType.md#matchcache-property-experimental) and [`evict`](./createViewCacheOutletFunction.md#evict-option).

### `caps.maxPreloaded`

- Type: `number`
- Required. Pass `Infinity` for no limit.
- Maximum number of off-screen preloaded matches (`match.preload === true`: loaded by a preload and not visited since) to retain. For a view cache outlet, these are prerendered views. Matches arrive newest first, so the oldest preloaded matches beyond this count are evicted.

Each cap only limits its own kind of match. `retainByCount({ maxVisited: 4, maxPreloaded: Infinity })` limits visited matches to 4 and keeps any number of preloaded ones.

## `retainByCount` returns

- `CacheEvictFn`: an eviction function suitable for `routerOptions.matchCache` and `ViewCacheOptions.evict`.

## Example

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  matchCache: retainByCount({
    maxVisited: 50,
    maxPreloaded: 20,
  }),
})
```
