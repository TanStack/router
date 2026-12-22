---
id: useLoaderDataHook
title: useLoaderData hook
---

The `useLoaderData` hook returns the loader data from the closest [`RouteMatch`](./RouteMatchType.md) in the component tree.

## useLoaderData options

The `useLoaderData` hook accepts an `options` object.

### `opts.from` option

- Type: `string`
- The route id of the closest parent match
- Optional, but recommended for full type safety.
- If `opts.strict` is `true`, TypeScript will warn for this option if it is not provided.
- If `opts.strict` is `false`, TypeScript will provide loosened types for the returned loader data.

### `opts.strict` option

- Type: `boolean`
- Optional - `default: true`
- If `false`, the `opts.from` option will be ignored and types will be loosened to reflect the shared types of all possible loader data.

### `opts.select` option

- Optional
- `(loaderData: TLoaderData) => TSelected`
- If supplied, this function will be called with the loader data and the return value will be returned from `useLoaderData`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.

### `opts.structuralSharing` option

- Type: `boolean`
- Optional
- In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useLoaderData`, both when `select` is provided and when it is omitted. (In Solid, `useLoaderData` always applies `replaceEqualDeep` and does not accept this option.)
- `@tanstack/router-core` preserves `loaderData` by reference across navigations that do not reload the route (for example, changing a search parameter that is not part of `loaderDeps`), but assigns the new loader result directly when the loader runs again (for example after `router.invalidate()`, when `shouldReload` returns `true`, or when stale data reloads on re-entry, params or `loaderDeps` changes, or reloading the same URL). Enabling `structuralSharing: true` (or `defaultStructuralSharing: true` on the router) stabilizes JSON-compatible `loaderData` across reloads as well as derived objects or arrays returned by `select`.
- Structural sharing (`replaceEqualDeep`) only deep-compares plain objects and dense plain arrays. Non-plain values (such as `Date`, `Map`, `Set`, deferred promises, class instances, or functions) are compared only by reference (`===`) rather than deep-merged; getters on plain objects are invoked during comparison, and plain-object React elements or React Server Components can be traversed. When `select` is omitted, TypeScript does not validate the returned type; set `structuralSharing: false` to opt out when `defaultStructuralSharing: true` is enabled on the router.
- See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.

## useLoaderData returns

- If a `select` function is provided, the return value of the `select` function.
- If no `select` function is provided, the loader data or a loosened version of the loader data if `opts.strict` is `false`.

## Examples

```tsx
import { useLoaderData } from '@tanstack/react-router'

function Component() {
  const loaderData = useLoaderData({ from: '/posts/$postId' })
  //     ^? { postId: string, body: string, ... }
  // ...
}
```
