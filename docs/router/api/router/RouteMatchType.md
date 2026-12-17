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

For a load failure, `error` belongs to the match that displays the fallback.
That can be a parent rather than the route that threw. A parent handling a
child failure in its outlet keeps `status: 'success'` and its own `loaderData`.
This also applies to the `match` passed to `head`. Use the failing route's
`onError` for reporting ordinary load failures, including falsy thrown values.

The router state can contain matches below the pending, error, or not-found
boundary. Those matches remain observable as part of the structurally matched
lane even though the route renderer stops at the boundary.

## `isNotFoundMatch`

`isNotFoundMatch(match)` returns `true` when the match has `status: 'notFound'`
or its `_notFound` flag is `true`. A root route or a route handling an unmatched
URL can have this flag even with `status: 'success'`. This checks the match
itself, not whether an earlier boundary prevents it from rendering.

```ts
import { isNotFoundMatch } from '@tanstack/react-router'

const notFoundMatch = router.state.matches.find(isNotFoundMatch)
```

To check a thrown value instead of a match, use [`isNotFound`](./isNotFoundFunction.md).
