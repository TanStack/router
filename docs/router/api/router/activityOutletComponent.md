---
id: activityOutletComponent
title: ActivityOutlet component (experimental)
---

> [!WARNING]
> `<ActivityOutlet>` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`<ActivityOutlet>` replaces [`<Outlet>`](./outletComponent.md) in one layout. Child routes the user navigates away from stay mounted inside a hidden React `<Activity>`, while the rest of the app keeps using plain outlets. Use it when only one area, such as a tabbed workspace, should keep its views, and you don't want to set the router-wide [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option.

- When the user leaves the layout that renders `<ActivityOutlet>`, its hidden child views unmount along with the layout, unless a router-wide `createActivityOutlet` keeps the layout itself hidden.
- `<ActivityOutlet>` always behaves as an activity outlet and ignores `router.options.outlet`, so a custom router outlet can render it, for example `outlet: () => <section><ActivityOutlet /></section>`.
- If the router also uses [`createActivityOutlet`](./createActivityOutletFunction.md), that function's options (`evict`, `restore`, `defaultActivity`, and `prerender`) apply to this outlet too. Each prop replaces the router-wide value for the routes this outlet renders. A route's own `activity` option still wins. Without a router-wide `createActivityOutlet`, this outlet uses the `createActivityOutlet()` defaults: `restore: 'always'`, every route can be cached, no prerendering, and the shared default limits of 5 visited and 2 prerendered views.
- Without a router-wide `createActivityOutlet`, `prerender={activityPrerender()}` turns on prerendering for this layout. `prerender={false}` turns it off for this layout even when the router-wide outlet turns it on.

See the [Activity Caching guide](../../guide/activity-caching.md) for usage details and limitations.

## `ActivityOutlet` props

```tsx
import { ActivityOutlet } from '@tanstack/react-router/activity'

type ActivityOutletProps = {
  evict?: CacheEvictFn
  restore?: 'always' | 'history'
  defaultActivity?: boolean
  prerender?: ActivityPrerender | false
}
```

### `evict` prop

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to the router-wide `createActivityOutlet` `evict` if configured, or the default `retainByCount({ maxVisited: 5, maxPreloaded: 2 })` function shared by every outlet without its own `evict` otherwise
- Returns which hidden child views of this outlet to unmount. Use [`retainByCount`](./retainByCountFunction.md) or your own function, as described for the [`evict` option](./createActivityOutletFunction.md#evict-option).
- When you pass `evict`, this outlet counts its hidden views separately from outlets that use the router-wide setting or the default. Outlets that pass the same function object share one count. Without the prop, this outlet shares the router-wide count.

### `restore` prop

- Type: `'always' | 'history'`
- Optional
- Defaults to the router-wide `createActivityOutlet` `restore` if configured, or `'always'` otherwise
- Which navigations show this outlet's hidden child views again, as described for the [`restore` option](./createActivityOutletFunction.md#restore-option). A route's `activity: { restore }` still wins.

### `defaultActivity` prop

- Type: `boolean`
- Optional
- Defaults to the router-wide `createActivityOutlet` `defaultActivity` if configured, or `true` otherwise
- Whether child routes of this outlet without an `activity` or `enabled` value are cached, as described for the [`defaultActivity` option](./createActivityOutletFunction.md#defaultactivity-option).

### `prerender` prop

- Type: `ActivityPrerender | false`
- Optional
- Defaults to the router-wide `createActivityOutlet` `prerender` if configured, or disabled otherwise
- Pass [`activityPrerender()`](./activityPrerenderFunction.md) to render preloaded child routes of this outlet in a hidden `<Activity>`. It replaces any router-wide `prerender`, including its `mode`.
- Pass `false` to turn prerendering off for this outlet even when the router-wide `createActivityOutlet` turns it on. A link's `prerender` trigger or `router.preloadRoute({ prerender: true })` cannot turn it back on.

## Example

```tsx
import { createFileRoute, retainByCount } from '@tanstack/react-router'
import { ActivityOutlet } from '@tanstack/react-router/activity'

export const Route = createFileRoute('/workspace')({
  component: WorkspaceLayout,
})

function WorkspaceLayout() {
  return (
    <div className="workspace">
      <TabBar />
      <ActivityOutlet
        evict={retainByCount({ maxVisited: 4, maxPreloaded: 2 })}
      />
    </div>
  )
}
```
