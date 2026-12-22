---
id: useParentMatchesHook
title: useParentMatches hook
---

The `useParentMatches` hook returns all of the parent [`RouteMatch`](./RouteMatchType.md) objects from the root down to the immediate parent of the current match in context. **It does not include the current match, which can be obtained using the `useMatch` hook.**

The result is derived from the router's current match presentation. During a
navigation that may still be the previous presentation; after pending UI is
published it is the destination's complete structurally matched lane.

## useParentMatches options

The `useParentMatches` hook accepts an optional `options` object.

### `opts.select` option

- Optional
- `(matches: RouteMatch[]) => TSelected`
- If supplied, this function will be called with the route matches and the return value will be returned from `useParentMatches`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.

### `opts.structuralSharing` option

- Type: `boolean`
- Optional
- In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useParentMatches`, both when `select` is provided and when it is omitted.
- See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.

## useParentMatches returns

- If a `select` function is provided, the return value of the `select` function.
- If no `select` function is provided, an array of [`RouteMatch`](./RouteMatchType.md) objects.

## Examples

```tsx
import { useParentMatches } from '@tanstack/react-router'

function Component() {
  const parentMatches = useParentMatches()
  //    ^ [RouteMatch, RouteMatch, ...]
}
```
