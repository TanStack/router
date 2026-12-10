---
id: activityPrerenderFunction
title: activityPrerender function (experimental)
---

> [!WARNING]
> `activityPrerender` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`activityPrerender` creates the `prerender` configuration for [`createActivityOutlet`](./createActivityOutletFunction.md) or [`<ActivityOutlet>`](./activityOutletComponent.md). When a route is preloaded while the router is idle and all matches succeed, `activityPrerender` renders the diverging route subtree inside a hidden React `<Activity>` ahead of navigation, bounded by the outlet's `retention` policy as preloaded entries.

When the user navigates to a prerendered view of the same match (same `match.id`: route, params, and `loaderDeps`), the hidden tree always reveals in place and updates during the reveal commit with the navigation's fresh matches, search params, and loader data so layout and passive effects never see stale values. Prerenders bypass `restore: 'traverse'`, and `router.invalidate()` or `router.clearCache()` discards hidden prerenders.

See the [Activity Caching guide](../../guide/activity-caching.md#prerendering-ahead-of-navigation) for trigger configuration and behavior details.

## `activityPrerender` options

```tsx
import { activityPrerender } from '@tanstack/react-router/activity'

function activityPrerender(options?: { default?: boolean }): ActivityPrerender
```

### `default` option

- Type: `boolean`
- Optional
- Defaults to `true`
- Determines whether preloaded routes are prerendered when neither the route nor the preload call specifies a preference. Set to `false` to require opt-in via a route's `activity: { prerender: true }`, `<Link preload={{ prerender }}>`, or `router.preloadRoute({ prerender: true })`.

## Precedence

Inside an outlet with prerendering enabled:

1. Any ineligible route among the routes the prerender would mount (`activity: false`, a predicate returning `false`, or inheriting `defaultActivity: false`) blocks prerendering, including child routes below a preloaded layout.
2. Explicit `prerender` on `<Link preload={{ prerender }}>` or `router.preloadRoute({ prerender })`. This cannot force a prerender into an outlet that has no `prerender` configured or sets `prerender={false}`.
3. Route `activity: { prerender: true | false }` across the routes the prerender would mount. A layout's setting covers its child routes, and `false` on any route wins over `true`.
4. `activityPrerender({ default })`.

## `activityPrerender` returns

- `ActivityPrerender`: an opaque configuration object to pass to [`createActivityOutlet({ prerender })`](./createActivityOutletFunction.md) or [`<ActivityOutlet prerender={...} />`](./activityOutletComponent.md).

## Example

```tsx
import { createRouter } from '@tanstack/react-router'
import {
  activityPrerender,
  createActivityOutlet,
} from '@tanstack/react-router/activity'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: { data: 'intent', prerender: 'pointerdown' },
  outlet: createActivityOutlet({
    prerender: activityPrerender({ default: false }),
  }),
})
```
