---
id: activityPrerenderFunction
title: activityPrerender function (experimental)
---

> [!WARNING]
> `activityPrerender` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`activityPrerender` creates the `prerender` handler for [`createActivityOutlet`](./createActivityOutletFunction.md). When a route is preloaded while the router is idle and all matches succeed, `activityPrerender` renders the diverging route subtree inside a hidden React `<Activity>` ahead of navigation, bounded by the outlet's `retention` policy as preloaded entries.

When the user navigates to that route, the hidden tree promotes to visible in place if the matched routes, loader data, and search params still match what was prerendered.

See the [Activity Caching guide](../../guide/activity-caching.md#prerendering-ahead-of-navigation) for trigger configuration and behavior details.

## `activityPrerender` options

```tsx
import { activityPrerender } from '@tanstack/react-router/activity'

function activityPrerender(opts?: { default?: boolean }): ActivityPrerender
```

### `default` option

- Type: `boolean`
- Optional
- Defaults to `true`
- Determines whether preloaded routes are prerendered when neither the route nor the preload call specifies a preference. Set to `false` to require opt-in via a route's `activity: { prerender: true }`, `<Link preload={{ prerender }}>`, or `router.preloadRoute({ prerender: true })`.

## Precedence

1. Route `activity: false` always blocks prerendering. This includes child routes below the preloaded layout.
2. Explicit `prerender` on `<Link preload={{ prerender }}>` or `router.preloadRoute({ prerender })`.
3. Route `activity: { prerender: true | false }`. A layout's setting covers its child routes, and `false` on any route wins over `true`.
4. `activityPrerender({ default })`.

## `activityPrerender` returns

- `ActivityPrerender`: a handler to pass as the `prerender` option of [`createActivityOutlet`](./createActivityOutletFunction.md).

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
