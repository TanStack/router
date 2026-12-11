---
id: createActivityOutletFunction
title: createActivityOutlet function (experimental)
---

> [!WARNING]
> `createActivityOutlet` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`createActivityOutlet` creates a component for the router's [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option. With it, every `<Outlet />` keeps the UI of a route the user navigated away from mounted inside a hidden React `<Activity>`. When the user comes back, TanStack Router shows that UI again with its component state and DOM intact, re-rendered with the current params, search params, and loader data. The root route itself is never hidden.

The options (`evict`, `restore`, `defaultActivity`, and `prerender`) also apply to every [`<ActivityOutlet>`](./activityOutletComponent.md) in the same router, unless that outlet passes the same option as a prop.

See the [Activity Caching guide](../../guide/activity-caching.md) for usage details and limitations.

## `createActivityOutlet` options

`createActivityOutlet` accepts an optional `ActivityOutletOptions` object:

```tsx
import { createActivityOutlet } from '@tanstack/react-router/activity'

type ActivityRestore = 'always' | 'history'

interface ActivityOutletOptions {
  evict?: CacheEvictFn
  restore?: ActivityRestore
  defaultActivity?: boolean
  prerender?: ActivityPrerender
}
```

### `evict` option

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to `retainByCount({ maxVisited: 5, maxPreloaded: 2 })`
- Limits how many hidden views stay mounted. The function receives the top-most match of each hidden view, newest first (most recently hidden or prerendered; preloading an already hidden view does not make it newer), and returns the matches whose views should be unmounted. `match.preload` is `true` for prerendered views that the user has not visited since. Routes on screen are never passed. Unmounting a hidden layout also unmounts the hidden child views inside it.
- The function runs after each navigation and after each prerender. Like `matchCache`, it ignores returned matches it was not given and warns about them in development.
- Use [`retainByCount`](./retainByCountFunction.md) for count limits, or write your own function.

### `restore` option

- Type: `'always' | 'history'`
- Optional
- Defaults to `'always'`
- `'always'` shows the hidden UI again on any navigation back to it.
- `'history'` shows it again only when the user returns with back, forward, or `history.go` to the history entry where it was hidden. Any other navigation to the route, such as a link click, a `navigate()` call, or a back/forward to a different history entry, mounts a fresh view and unmounts the hidden one.
- Routes can override this with `activity: { restore }`.
- Prerendered views are shown in both modes.

### `defaultActivity` option

- Type: `boolean`
- Optional
- Defaults to `true`
- Whether routes without an [`activity`](./RouteOptionsType.md#activity-property-experimental) option keep their UI mounted after the user navigates away. Set it to `false` to cache only the routes that opt in with `activity: true`, a function that returns `true`, or an object whose `enabled` is one of those. An object without `enabled`, such as `{ prerender: true }`, uses this default.

### `prerender` option

- Type: `ActivityPrerender`
- Optional
- Pass [`activityPrerender()`](./activityPrerenderFunction.md) to also render preloaded routes in a hidden `<Activity>` before the user navigates to them. When omitted, nothing is prerendered and the prerender code is left out of your bundle.
- An [`<ActivityOutlet>`](./activityOutletComponent.md) can replace this with its own `prerender` prop, or turn it off with `prerender={false}`.

## `createActivityOutlet` returns

- `React.ComponentType`: an outlet component. Pass it to `createRouter({ outlet })`.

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
    evict: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
    restore: 'always',
    prerender: activityPrerender(),
  }),
})
```
