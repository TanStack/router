---
id: retainByCountFunction
title: retainByCount function (experimental)
---

> [!WARNING]
> `retainByCount` is experimental and may change in minor releases.

`retainByCount` builds a `CacheEvictFn` that caps how many off-screen visited and preloaded route matches stay cached. Pass the returned function to the router's [`matchCache`](./RouterOptionsType.md#matchcache-property-experimental) option to bound loader data retention, or to [`createActivityOutlet`](./createActivityOutletFunction.md) / [`<ActivityOutlet>`](./activityOutletComponent.md) `retention` to bound hidden React `<Activity>` trees.

`retainByCount` is exported from `@tanstack/router-core` and re-exported by `@tanstack/react-router`, `@tanstack/solid-router`, and `@tanstack/vue-router`.

## `retainByCount` arguments

```tsx
type CacheEvictFn = (
  matches: ReadonlyArray<AnyRouteMatch>,
) => Iterable<AnyRouteMatch>

function retainByCount(caps: {
  maxVisited?: number
  maxPreloaded?: number
}): CacheEvictFn
```

### `caps.maxVisited`

- Type: `number`
- Optional
- Defaults to `Infinity` (no count limit on visited matches)
- Maximum number of off-screen visited matches (`match.preload === false`) to retain. Matches arrive most recently used first, so the least recently used matches beyond this count are evicted.

### `caps.maxPreloaded`

- Type: `number`
- Optional
- Defaults to `Infinity` (no count limit on preloaded matches)
- Maximum number of off-screen preloaded matches (`match.preload === true`) to retain. Matches arrive most recently used first, so the least recently used preloaded matches beyond this count are evicted.

## `retainByCount` returns

- `CacheEvictFn`: an eviction function suitable for `routerOptions.matchCache` and `ActivityOutletOptions.retention`.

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
