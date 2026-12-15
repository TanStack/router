---
id: isNotFoundMatchFunction
title: isNotFoundMatch function
---

The `isNotFoundMatch` function determines whether a [`RouteMatch`](./RouteMatchType.md) is acting as the active not-found boundary (either `match.status === 'notFound'` or `match._notFound` is truthy for bubbled, root, or fuzzy not-found boundaries).

## isNotFoundMatch options

The `isNotFoundMatch` function accepts a single argument, `match`.

### `match` option

- Type: `Pick<AnyRouteMatch, 'status' | '_notFound'>`
- Required
- The route match to check.

## isNotFoundMatch returns

- Type: `boolean`
- `true` if the match is an active not-found boundary.
- `false` otherwise.

## Examples

```tsx
import { isNotFoundMatch } from '@tanstack/react-router'

const notFoundMatch = router.state.matches.find(isNotFoundMatch)
```
