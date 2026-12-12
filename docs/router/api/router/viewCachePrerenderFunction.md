---
id: viewCachePrerenderFunction
title: viewCachePrerender function (experimental)
---

> [!WARNING]
> `viewCachePrerender` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/view-cache` subpath.

`viewCachePrerender` creates the `prerender` configuration for [`createViewCacheOutlet`](./createViewCacheOutletFunction.md) or [`<ViewCacheOutlet>`](./viewCacheOutletComponent.md). With it, preloading a route also renders that route's components in a hidden React `<Activity>`, so a later click only has to show a tree that already exists.

This is unrelated to [static prerendering](../../../start/framework/react/guide/static-prerendering.md) in TanStack Start, which renders pages to HTML at build time.

- A prerender only starts when the router is not in the middle of a navigation and every preloaded route loaded successfully.
- Only routes that are not already on screen or hidden are rendered. Preloading `/foo/asdf` while `/foo/bar` is on screen renders just `/foo/asdf` inside the existing `/foo` layout. When a click would mount a new view because its [`revisit`](./createViewCacheOutletFunction.md#revisit-option) setting is `'fresh'`, a route that the user visited and left is rendered again beside its hidden view.
- Prerendered views count as preloaded entries (`match.preload === true`) for the outlet's `evict`. By default, an outlet keeps up to 2 of them.

When the user navigates to the same match that was prerendered (same `match.id`: route, path params, and `loaderDeps`), TanStack Router shows the hidden tree instead of mounting a new one. In the same commit that makes it visible, the tree re-renders with the navigation's params, search params, and loader data, so its effects only run with the new values. Loader data is not compared. A navigation to a different match, such as `/users/2` after prerendering `/users/1`, mounts normally and leaves the prerender hidden.

Prerendered views are shown under `revisit: 'fresh'` too, because the user has not seen them yet. `router.invalidate()` and `router.clearCache()` unmount them like any other hidden view.

See the [View Caching guide](../../guide/view-caching.md#prerendering-ahead-of-navigation) for trigger configuration and behavior details.

## `viewCachePrerender` options

```tsx
import { viewCachePrerender } from '@tanstack/react-router/view-cache'

function viewCachePrerender(options?: {
  mode?: 'opt-in' | 'opt-out'
}): ViewCachePrerender
```

### `mode` option

- Type: `'opt-in' | 'opt-out'`
- Optional
- Defaults to `'opt-out'`
- What a preload does when neither its routes nor the link or `preloadRoute` call decide. `'opt-out'` prerenders it, so routes and links opt out with `prerender: false`. `'opt-in'` does not, so it prerenders only what opts in with a route's `viewCache: { prerender: true }`, a `<Link preload={{ prerender: 'intent' }}>` (or another trigger), or `router.preloadRoute({ prerender: true })`.

## Precedence

Inside an outlet that has prerendering enabled, TanStack Router checks these settings in order, and the first one that applies decides:

1. The routes saying no. If any route the prerender would mount cannot be cached (`viewCache: false`, a function that returns `false`, or no `viewCache` under `defaultViewCache: false`) or its `viewCache` is or returns `{ prerender: false }`, nothing is prerendered. This includes child routes below a preloaded layout.
2. The link or call: the link's `prerender` trigger (its own or one inherited from a `defaultPreload` object), or `router.preloadRoute({ prerender })`.
3. The routes saying yes: `viewCache: { prerender: true }` on any route the prerender would mount.
4. The mode: `viewCachePrerender({ mode })`. With `'opt-out'` (the default), the preload prerenders. With `'opt-in'`, it does not, so only routes with `viewCache: { prerender: true }`, links with a `prerender` trigger, and `router.preloadRoute({ prerender: true })` calls prerender.

None of these can turn prerendering on in an outlet that has no `prerender` configured or has `prerender={false}`. A layout's setting counts only when the prerender mounts the layout too: preloading `/foo/asdf` while `/foo` is already on screen or hidden ignores the `/foo` route's setting.

## `viewCachePrerender` returns

- `ViewCachePrerender`: an opaque configuration object. Pass it to [`createViewCacheOutlet({ prerender })`](./createViewCacheOutletFunction.md) or [`<ViewCacheOutlet prerender={...} />`](./viewCacheOutletComponent.md).

## Example

```tsx
import { createRouter } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  outlet: createViewCacheOutlet({
    // Prerender only what opts in, like the route below
    prerender: viewCachePrerender({ mode: 'opt-in' }),
  }),
})
```

```tsx
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/dashboard')({
  viewCache: { prerender: true },
  component: Dashboard,
})
```
