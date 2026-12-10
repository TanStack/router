---
id: activityOutletComponent
title: ActivityOutlet component (experimental)
---

> [!WARNING]
> `<ActivityOutlet>` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`<ActivityOutlet>` replaces [`<Outlet>`](./outletComponent.md) in one layout. Child routes the user navigates away from stay mounted inside a hidden React `<Activity>`, while the rest of the app keeps using plain outlets. Use it when only one area, such as a tabbed workspace, should keep its views, and you don't want to set the router-wide [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option.

- When the user leaves the layout that renders `<ActivityOutlet>`, its hidden child views unmount along with the layout, unless a router-wide `createActivityOutlet` keeps the layout itself hidden.
- `<ActivityOutlet>` always behaves as an activity outlet and ignores `router.options.outlet`, so a custom router outlet can render it, for example `outlet: () => <section><ActivityOutlet /></section>`.
- If the router also uses [`createActivityOutlet`](./createActivityOutletFunction.md), that function's options (`restore`, `defaultActivity`, `prerender`, and `retention`) apply to this outlet too. The `retention` and `prerender` props replace the router-wide values for this outlet only. Without a router-wide `createActivityOutlet`, this outlet uses the `createActivityOutlet()` defaults: `restore: 'always'`, every route can be cached, no prerendering, and the shared default limits of 5 visited and 2 prerendered views.
- Without a router-wide `createActivityOutlet`, `prerender={activityPrerender()}` turns on prerendering for this layout. `prerender={false}` turns it off for this layout even when the router-wide outlet turns it on.

See the [Activity Caching guide](../../guide/activity-caching.md) for usage details and limitations.

## `ActivityOutlet` props

```tsx
import { ActivityOutlet } from '@tanstack/react-router/activity'

type ActivityOutletProps = {
  retention?: CacheEvictFn
  prerender?: ActivityPrerender | false
}
```

### `retention` prop

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to the router-wide `createActivityOutlet` `retention` if configured, or the default `retainByCount({ maxVisited: 5, maxPreloaded: 2 })` function shared by every outlet without its own `retention` otherwise
- Limits how many hidden child views this outlet keeps. Use [`retainByCount`](./retainByCountFunction.md) or your own function. A cap omitted from `retainByCount` has no limit.
- When you pass `retention`, this outlet counts its hidden views separately from outlets that use the router-wide setting or the default. Outlets that pass the same function object share one count. Without the prop, this outlet shares the router-wide count.

### `prerender` prop

- Type: `ActivityPrerender | false`
- Optional
- Defaults to the router-wide `createActivityOutlet` `prerender` if configured, or disabled otherwise
- Pass [`activityPrerender()`](./activityPrerenderFunction.md) to render preloaded child routes of this outlet in a hidden `<Activity>`. It replaces any router-wide `prerender`, including its `default`.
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
        retention={retainByCount({ maxVisited: 4, maxPreloaded: 2 })}
      />
    </div>
  )
}
```
