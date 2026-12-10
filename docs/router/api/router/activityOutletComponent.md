---
id: activityOutletComponent
title: ActivityOutlet component (experimental)
---

> [!WARNING]
> `<ActivityOutlet>` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`<ActivityOutlet>` is a drop-in replacement for [`<Outlet>`](./outletComponent.md) that keeps the UI of departed child routes mounted inside hidden React `<Activity>` trees for that layout only, without setting the router-wide [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option.

- `<ActivityOutlet>` always renders an activity outlet and never defers to `router.options.outlet`, so you can compose it inside a custom router outlet (for example `outlet: () => <section><ActivityOutlet /></section>`).
- When [`createActivityOutlet`](./createActivityOutletFunction.md) is configured on the router, its options (`restore`, `defaultActivity`, `prerender`, and `retention`) apply router-wide even if an `<ActivityOutlet>` rendered first. Passing `retention` or `prerender` on `<ActivityOutlet>` overrides those options for that outlet.
- An app that uses only `<ActivityOutlet>` (without a router-wide `createActivityOutlet`) can enable prerendering for that layout with `prerender={activityPrerender()}`. Passing `prerender={false}` disables prerendering for that outlet even when the router-wide `createActivityOutlet` configures `prerender`.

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
- Defaults to the router-wide `createActivityOutlet` `retention` if configured, or `retainByCount({ maxVisited: 5, maxPreloaded: 2 })` otherwise
- Bounds the hidden child route trees owned by this outlet. Use [`retainByCount`](./retainByCountFunction.md) or a custom eviction callback.

### `prerender` prop

- Type: `ActivityPrerender | false`
- Optional
- Defaults to the router-wide `createActivityOutlet` `prerender` if configured, or disabled otherwise
- Pass [`activityPrerender()`](./activityPrerenderFunction.md) to render preloaded child routes inside hidden `<Activity>` trees for this outlet, overriding any router-wide `prerender` (including its `default`).
- Pass `false` to turn prerendering off for this outlet even when the router-wide `createActivityOutlet` enables it. A link's `prerender: true` or `router.preloadRoute({ prerender: true })` cannot force a prerender into an outlet without one or with `prerender={false}`.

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
      <ActivityOutlet retention={retainByCount({ maxVisited: 4 })} />
    </div>
  )
}
```
