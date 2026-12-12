---
id: viewCacheOutletComponent
title: ViewCacheOutlet component (experimental)
---

> [!WARNING]
> `<ViewCacheOutlet>` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/view-cache` subpath.

`<ViewCacheOutlet>` replaces [`<Outlet>`](./outletComponent.md) in one layout. Child routes the user navigates away from stay mounted inside a hidden React `<Activity>`, while the rest of the app keeps using plain outlets. Use it when only one area, such as a tabbed workspace, should keep its views, and you don't want to set the router-wide [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option.

- When the user leaves the layout that renders `<ViewCacheOutlet>`, its hidden child views unmount along with the layout, unless a router-wide `createViewCacheOutlet` keeps the layout itself hidden.
- `<ViewCacheOutlet>` always caches its child views and ignores `router.options.outlet`, so a custom router outlet can render it, for example `outlet: () => <section><ViewCacheOutlet /></section>`.
- If the router also uses [`createViewCacheOutlet`](./createViewCacheOutletFunction.md), that function's options (`evict`, `revisit`, `defaultViewCache`, and `prerender`) apply to this outlet too. Each prop replaces the router-wide value for the routes this outlet renders. A route's own `viewCache` option still wins. Without a router-wide `createViewCacheOutlet`, this outlet uses the `createViewCacheOutlet()` defaults: `revisit: 'reuse'`, every route can be cached, no prerendering, and the shared default limits of 5 visited and 2 prerendered views.
- Pass `prerender={viewCachePrerender()}` to turn on prerendering for this layout even without a router-wide `createViewCacheOutlet`, or `prerender={false}` to turn it off when the router-wide outlet enables it.

See the [View Caching guide](../../guide/view-caching.md) for usage details and limitations.

## `ViewCacheOutlet` props

```tsx
import { ViewCacheOutlet } from '@tanstack/react-router/view-cache'

type ViewCacheOutletProps = {
  evict?: CacheEvictFn
  revisit?: 'reuse' | 'fresh'
  defaultViewCache?: boolean
  prerender?: ViewCachePrerender | false
}
```

### `evict` prop

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to the router-wide `createViewCacheOutlet` `evict` if configured, or the default `retainByCount({ maxVisited: 5, maxPreloaded: 2 })` function shared by every outlet without its own `evict` otherwise
- Returns which hidden child views of this outlet to unmount. Use [`retainByCount`](./retainByCountFunction.md) or your own function, as described for the [`evict` option](./createViewCacheOutletFunction.md#evict-option).
- When you pass `evict`, this outlet counts its hidden views separately from outlets that use the router-wide setting or the default. Outlets that pass the same function object share one count. Without the prop, this outlet shares the router-wide count.

### `revisit` prop

- Type: `'reuse' | 'fresh'`
- Optional
- Defaults to the router-wide `createViewCacheOutlet` `revisit` if configured, or `'reuse'` otherwise
- Whether push and `replace: true` navigations to this outlet's child routes show their most recently hidden visited view (`'reuse'`) or show a prerendered view if one exists and otherwise mount a new one (`'fresh'`), as described for the [`revisit` option](./createViewCacheOutletFunction.md#revisit-option). A route's `viewCache: { revisit }` and a navigation's `viewCache` option still win.

### `defaultViewCache` prop

- Type: `boolean`
- Optional
- Defaults to the router-wide `createViewCacheOutlet` `defaultViewCache` if configured, or `true` otherwise
- Whether child routes of this outlet without a `viewCache` option are cached, as described for the [`defaultViewCache` option](./createViewCacheOutletFunction.md#defaultviewcache-option).

### `prerender` prop

- Type: `ViewCachePrerender | false`
- Optional
- Defaults to the router-wide `createViewCacheOutlet` `prerender` if configured, or disabled otherwise
- Pass [`viewCachePrerender()`](./viewCachePrerenderFunction.md) to render preloaded child routes of this outlet in a hidden `<Activity>`. It replaces any router-wide `prerender`, including its `mode`.
- Pass `false` to turn prerendering off for this outlet even when the router-wide `createViewCacheOutlet` turns it on. A link's `prerender` trigger or `router.preloadRoute({ prerender: true })` cannot turn it back on.

## Example

```tsx
import { createFileRoute, retainByCount } from '@tanstack/react-router'
import { ViewCacheOutlet } from '@tanstack/react-router/view-cache'

export const Route = createFileRoute('/workspace')({
  component: WorkspaceLayout,
})

function WorkspaceLayout() {
  return (
    <div className="workspace">
      <TabBar />
      <ViewCacheOutlet
        evict={retainByCount({ maxVisited: 4, maxPreloaded: 2 })}
      />
    </div>
  )
}
```
