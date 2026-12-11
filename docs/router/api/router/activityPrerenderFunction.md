---
id: activityPrerenderFunction
title: activityPrerender function (experimental)
---

> [!WARNING]
> `activityPrerender` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`activityPrerender` creates the `prerender` configuration for [`createActivityOutlet`](./createActivityOutletFunction.md) or [`<ActivityOutlet>`](./activityOutletComponent.md). With it, preloading a route also renders that route's components in a hidden React `<Activity>`, so a later click only has to show a tree that already exists.

This is unrelated to [static prerendering](../../../start/framework/react/guide/static-prerendering.md) in TanStack Start, which renders pages to HTML at build time.

- A prerender only starts when the router is not in the middle of a navigation and every preloaded route loaded successfully.
- Only routes that are not already on screen or hidden are rendered. Preloading `/foo/asdf` while `/foo/bar` is on screen renders just `/foo/asdf` inside the existing `/foo` layout.
- Prerendered views count as preloaded entries (`match.preload === true`) for the outlet's `evict`. By default, an outlet keeps up to 2 of them.

When the user navigates to the same match that was prerendered (same `match.id`: route, path params, and `loaderDeps`), TanStack Router shows the hidden tree instead of mounting a new one. In the same commit that makes it visible, the tree re-renders with the navigation's params, search params, and loader data, so its effects only run with the new values. Loader data is not compared. A navigation to a different match, such as `/users/2` after prerendering `/users/1`, mounts normally and leaves the prerender hidden.

Prerendered views are shown even when `restore: 'history'` is set, because they have not been shown in any history entry yet. `router.invalidate()` and `router.clearCache()` unmount them like any other hidden view.

See the [Activity Caching guide](../../guide/activity-caching.md#prerendering-ahead-of-navigation) for trigger configuration and behavior details.

## `activityPrerender` options

```tsx
import { activityPrerender } from '@tanstack/react-router/activity'

function activityPrerender(options?: {
  mode?: 'opt-in' | 'opt-out'
}): ActivityPrerender
```

### `mode` option

- Type: `'opt-in' | 'opt-out'`
- Optional
- Defaults to `'opt-out'`
- What a preload does when neither its routes nor the link or `preloadRoute` call decide. `'opt-out'` prerenders it, so routes and links opt out with `prerender: false`. `'opt-in'` does not, so it prerenders only what opts in with a route's `activity: { prerender: true }`, a `<Link preload={{ prerender: 'intent' }}>` (or another trigger), or `router.preloadRoute({ prerender: true })`.

## Precedence

Inside an outlet that has prerendering enabled, TanStack Router checks these settings in order, and the first one that applies decides:

1. The routes saying no. If any route the prerender would mount cannot be cached (`activity: false`, a function that returns `false`, or no `enabled` under `defaultActivity: false`) or its `activity` is or returns `{ prerender: false }`, nothing is prerendered. This includes child routes below a preloaded layout.
2. The link or call: the link's `prerender` trigger (its own or one inherited from a `defaultPreload` object), or `router.preloadRoute({ prerender })`.
3. The routes saying yes: `activity: { prerender: true }` on any route the prerender would mount.
4. The mode: `activityPrerender({ mode })`. With `'opt-out'` (the default), the preload prerenders. With `'opt-in'`, it does not, so only routes with `activity: { prerender: true }`, links with a `prerender` trigger, and `router.preloadRoute({ prerender: true })` calls prerender.

None of these can turn prerendering on in an outlet that has no `prerender` configured or has `prerender={false}`. A layout's setting counts only when the prerender mounts the layout too: preloading `/foo/asdf` while `/foo` is already on screen or hidden ignores the `/foo` route's setting.

## `activityPrerender` returns

- `ActivityPrerender`: an opaque configuration object. Pass it to [`createActivityOutlet({ prerender })`](./createActivityOutletFunction.md) or [`<ActivityOutlet prerender={...} />`](./activityOutletComponent.md).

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
  defaultPreload: 'intent',
  outlet: createActivityOutlet({
    // Prerender only what opts in, like the route below
    prerender: activityPrerender({ mode: 'opt-in' }),
  }),
})
```

```tsx
export const Route = createFileRoute('/dashboard')({
  activity: { prerender: true },
  component: Dashboard,
})
```
