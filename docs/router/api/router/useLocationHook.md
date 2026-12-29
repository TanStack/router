---
id: useLocationHook
title: useLocation hook
---

The `useLocation` method is a hook that returns the current [`location`](./ParsedLocationType.md) object. This hook is useful for when you want to perform some side effect whenever the current location changes.

## useLocation options

The `useLocation` hook accepts an optional `options` object.

### `opts.select` option

- Type: `(state: ParsedLocationType) => TSelected`
- Optional
- If supplied, this function will be called with the [`location`](./ParsedLocationType.md) object and the return value will be returned from `useLocation`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.

### `opts.structuralSharing` option

- Type: `boolean`
- Optional
- In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useLocation`, both when `select` is provided and when it is omitted.
- See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.

## useLocation returns

- The current [`location`](./ParsedLocationType.md) object or `TSelected` if a `select` function is provided.

## Examples

```tsx
import { useLocation } from '@tanstack/react-router'

function Component() {
  const location = useLocation()
  //    ^ ParsedLocation

  // OR

  const pathname = useLocation({
    select: (location) => location.pathname,
  })
  //    ^ string

  // ...
}
```
