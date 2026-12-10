---
id: activityOutletComponent
title: ActivityOutlet component (experimental)
---

> [!WARNING]
> `<ActivityOutlet>` is experimental and may change in minor releases. It requires React 19.3+ and is exported from the `@tanstack/react-router/activity` subpath.

`<ActivityOutlet>` is a drop-in replacement for [`<Outlet>`](./outletComponent.md) that keeps the UI of departed child routes mounted inside hidden React `<Activity>` trees for that layout only, without setting the router-wide [`outlet`](./RouterOptionsType.md#outlet-property-experimental) option.

- If `router.options.outlet` is already configured, `<ActivityOutlet>` renders that outlet component.
- On React versions before 19.3 (where `<Activity>` is unavailable), `<ActivityOutlet>` renders a plain `<Outlet />`.

See the [Activity Caching guide](../../guide/activity-caching.md) for usage details and limitations.

## `ActivityOutlet` props

```tsx
import { ActivityOutlet } from '@tanstack/react-router/activity'

type ActivityOutletProps = {
  retention?: CacheEvictFn
}
```

### `retention` prop

- Type: `CacheEvictFn` (`(matches: ReadonlyArray<AnyRouteMatch>) => Iterable<AnyRouteMatch>`)
- Optional
- Defaults to `retainByCount({ maxVisited: 5, maxPreloaded: 2 })`
- Bounds the hidden child route trees owned by this outlet. Use [`retainByCount`](./retainByCountFunction.md) or a custom eviction callback.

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
