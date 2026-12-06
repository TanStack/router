---
id: useRouteContextHook
title: useRouteContext hook
---

The `useRouteContext` method is a hook that returns the current context for the current route. This hook is useful for accessing the current route context in a component.

## useRouteContext options

The `useRouteContext` hook accepts an `options` object.

### `opts.from` option

- Type: `string`
- Required
- The RouteID to match the route context from.

### `opts.select` option

- Type: `(context: RouteContext) => TSelected`
- Optional
- If supplied, this function will be called with the route context object and the return value will be returned from `useRouteContext`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.

### `opts.structuralSharing` option

- Type: `boolean`
- Optional
- In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useRouteContext`, both when `select` is provided and when it is omitted. (In Solid, `useRouteContext` always applies `replaceEqualDeep` and does not accept this option.)
- Because `@tanstack/router-core` creates a new `match.context` object on each navigation, enabling `structuralSharing: true` (or `defaultStructuralSharing: true` on the router) can preserve the `match.context` reference when its properties remain equal (including unchanged references such as a `QueryClient`), as well as derived objects or arrays returned by `select`. Set `structuralSharing: false` when opting out of structural sharing (required by TypeScript when `defaultStructuralSharing: true` and `select` returns functions or objects with methods).
- See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.

## useRouteContext returns

- The current context for the current route or `TSelected` if a `select` function is provided.

## Examples

```tsx
import { useRouteContext } from '@tanstack/react-router'

function Component() {
  const context = useRouteContext({ from: '/posts/$postId' })
  //    ^ RouteContext

  // OR

  const selected = useRouteContext({
    from: '/posts/$postId',
    select: (context) => context.postId,
  })
  //    ^ string

  // ...
}
```
