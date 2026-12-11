---
id: createViewCacheOutletFunction
title: createViewCacheOutlet function (experimental)
---

> [!WARNING]
> `createViewCacheOutlet` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/view-cache` subpath.

`createViewCacheOutlet` creates a component for the router's [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option. With it, every `<Outlet />` keeps the UI of a route the user navigated away from mounted inside a hidden React `<Activity>`. When the user comes back, TanStack Router shows that UI again with its component state and DOM intact, re-rendered with the current params, search params, and loader data. The root route itself is never hidden.

The options (`evict`, `revisit`, `defaultViewCache`, and `prerender`) also apply to every [`<ViewCacheOutlet>`](./viewCacheOutletComponent.md) in the same router, unless that outlet passes the same option as a prop.

See the [View Caching guide](../../guide/view-caching.md) for usage details and limitations.

## `createViewCacheOutlet` options

`createViewCacheOutlet` accepts an optional `ViewCacheOptions` object:

```tsx
import { createViewCacheOutlet } from '@tanstack/react-router/view-cache'

type ViewCacheRevisit = 'reuse' | 'fresh'

interface ViewCacheOptions {
  evict?: CacheEvictFn
  revisit?: ViewCacheRevisit
  defaultViewCache?: boolean
  prerender?: ViewCachePrerender
}
```

### `evict` option

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to `retainByCount({ maxVisited: 5, maxPreloaded: 2 })`
- Limits how many hidden views stay mounted. The function receives the top-most match of each hidden view, newest first (most recently hidden or prerendered; preloading an already hidden view does not make it newer), and returns the matches whose views should be unmounted. `match.preload` is `true` for prerendered views that the user has not visited since. Routes on screen are never passed. Unmounting a hidden layout also unmounts the hidden child views inside it.
- The function runs after each navigation and after each prerender. Like `matchCache`, it ignores returned matches it was not given and warns about them in development.
- Use [`retainByCount`](./retainByCountFunction.md) for count limits, or write your own function.

### `revisit` option

- Type: `'reuse' | 'fresh'`
- Optional
- Defaults to `'reuse'`
- What push and `replace: true` navigations do when the route has hidden views. Back and forward always show the target history entry's view if it is still cached, and fall back to `revisit` if that entry's view was evicted.
- If the target match is already visible in that outlet, it stays mounted in place under both values.
- `'reuse'` shows the most recently hidden view that the user visited for that match. If there is none, it shows a prerendered view if one exists, and otherwise mounts a new view.
- `'fresh'` shows a prerendered view if one exists, or mounts a new view and keeps the previously visited hidden ones so Back still returns to each of them. One route can then have several hidden views.
- A route's `viewCache: { revisit }`, a [`<ViewCacheOutlet revisit>`](./viewCacheOutletComponent.md#revisit-prop), and a navigation's [`viewCache`](./NavigateOptionsType.md#viewcache) option override this. See [Revisiting a route](../../guide/view-caching.md#revisiting-a-route).

### `defaultViewCache` option

- Type: `boolean`
- Optional
- Defaults to `true`
- Whether routes without a [`viewCache`](./RouteOptionsType.md#viewcache-property-experimental) option keep their UI mounted after the user navigates away. Set it to `false` to cache only the routes whose `viewCache` is or returns `true` or an object.

### `prerender` option

- Type: `ViewCachePrerender`
- Optional
- Pass [`viewCachePrerender()`](./viewCachePrerenderFunction.md) to also render preloaded routes in a hidden `<Activity>` before the user navigates to them. When omitted, nothing is prerendered and the prerender code is left out of your bundle.
- A [`<ViewCacheOutlet>`](./viewCacheOutletComponent.md) can replace this with its own `prerender` prop, or turn it off with `prerender={false}`.

## `createViewCacheOutlet` returns

- `React.ComponentType`: an outlet component. Pass it to `createRouter({ outlet })`. It imports React's `<Activity>` directly with no runtime version check or fallback.

## Example

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: { data: 'intent', prerender: 'pointerdown' },
  outlet: createViewCacheOutlet({
    evict: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
    revisit: 'reuse',
    prerender: viewCachePrerender(),
  }),
})
```
