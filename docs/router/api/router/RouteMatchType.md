---
id: RouteMatchType
title: RouteMatch type
---

The `RouteMatch` type represents a route match in TanStack Router.

```tsx
interface RouteMatch {
  id: string
  routeId: string
  pathname: string
  params: Route['allParams']
  status: 'pending' | 'success' | 'error' | 'notFound'
  isFetching: false | 'beforeLoad' | 'loader'
  error: unknown
  paramsError: unknown
  searchError: unknown
  updatedAt: number
  loaderData?: Route['loaderData']
  context: Route['allContext']
  search: Route['fullSearchSchema']
  abortController: AbortController
  cause: 'preload' | 'enter' | 'stay'
  ssr?: boolean | 'data-only'
}
```

`status` describes the match's render state. `isFetching` independently exposes
active `beforeLoad` or loader work. In particular, a successful match can report
`isFetching: 'loader'` while stale data remains visible during a background
reload.

For a failed load, `error` belongs to the match that displays the fallback.
When a parent handles a child failure in its outlet, its `status` stays
`'success'` and it keeps its `loaderData`. The `match` passed to `head`
follows the same rule. Use the source route's `onError` to report load
errors, including `throw undefined`.

A thrown `notFound()` is the `error` of the match that displays it, whether
the view replaces the route or renders in its outlet:

```ts
import { isNotFound } from '@tanstack/react-router'

const missing = router.state.matches.find((match) => isNotFound(match.error))
```

The router state can contain matches below the pending, error, or not-found
boundary. Those matches remain observable as part of the structurally matched
lane even though the route renderer stops at the boundary.

While an error or not-found view is shown, the routes that it hides can have the
`status` `'pending'`, although nothing loads.
[`router.state.status`](./RouterStateType.md#status-property) and `isFetching`
tell whether something loads.
