---
id: createActivityOutletFunction
title: createActivityOutlet function (experimental)
---

> [!WARNING]
> `createActivityOutlet` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`createActivityOutlet` creates a component for the router's [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option. When configured, every `<Outlet />` below the root route keeps departed child route UI mounted inside hidden React `<Activity>` trees and reveals them with their component state, DOM, and updated router values on revisit. Its options (`restore`, `defaultActivity`, `prerender`, and `retention`) also apply router-wide to any [`<ActivityOutlet>`](./activityOutletComponent.md) rendered in the same router, even if that `<ActivityOutlet>` rendered first.

See the [Activity Caching guide](../../guide/activity-caching.md) for usage details and limitations.

## `createActivityOutlet` options

`createActivityOutlet` accepts an optional `ActivityOutletOptions` object:

```tsx
import { createActivityOutlet } from '@tanstack/react-router/activity'

type ActivityRestore = 'always' | 'traverse'

interface ActivityOutletOptions {
  retention?: CacheEvictFn
  restore?: ActivityRestore
  defaultActivity?: boolean
  prerender?: ActivityPrerender
}
```

### `retention` option

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to `retainByCount({ maxVisited: 5, maxPreloaded: 2 })`
- Bounds the hidden route trees. Receives the top match of each hidden tree, ordered most recently used first, with `match.preload` set to `true` for prerendered trees. Active routes are never passed. Evicting a parent tree also removes its cached descendants.
- Use [`retainByCount`](./retainByCountFunction.md) for count caps or provide a custom callback.

### `restore` option

- Type: `'always' | 'traverse'`
- Optional
- Defaults to `'always'`
- `'always'` reveals cached UI on any navigation.
- `'traverse'` reveals cached UI only on browser back, forward, or history `go` navigations to the history entry it was hidden at; other navigations mount a fresh view.
- Can be overridden per route with `activity: { restore }`.

### `defaultActivity` option

- Type: `boolean`
- Optional
- Defaults to `true`
- Controls whether routes without an [`activity`](./RouteOptionsType.md#activity-property-experimental) option keep their UI mounted after navigating away. Set to `false` for opt-in caching.

### `prerender` option

- Type: `ActivityPrerender`
- Optional
- Pass [`activityPrerender()`](./activityPrerenderFunction.md) to render preloaded routes inside hidden `<Activity>` trees ahead of navigation. Omit to disable speculative rendering and tree-shake prerender code. Individual [`<ActivityOutlet>`](./activityOutletComponent.md) components can override this with their own `prerender` prop or disable it with `prerender={false}`.

## `createActivityOutlet` returns

- `React.ComponentType`: an outlet component to pass to `createRouter({ outlet })`.

## Example

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import {
  activityPrerender,
  createActivityOutlet,
} from '@tanstack/react-router/activity'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: { data: 'intent', prerender: 'pointerdown' },
  outlet: createActivityOutlet({
    retention: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
    restore: 'always',
    prerender: activityPrerender(),
  }),
})
```
