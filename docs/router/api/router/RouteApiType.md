---
id: RouteApiType
title: RouteApi Type
---

The `RouteApi` describes an instance that provides type-safe versions of common hooks like `useParams`, `useSearch`, `useRouteContext`, `useNavigate`, `useLoaderData`, and `useLoaderDeps` that are pre-bound to a specific route ID and corresponding registered route types.

## `RouteApi` properties and methods

The `RouteApi` has the following properties and methods. Call the methods on the route API, as in `routeApi.useSearch()`. They don't know their route when they are taken off it, as in `const { useSearch } = routeApi`. To pass a hook on, wrap it: `() => routeApi.useSearch()`.

### `useMatch` method

```tsx
  useMatch<TSelected = TAllContext>(opts?: {
    select?: (match: TAllContext) => TSelected
  }): TSelected
```

- A type-safe version of the [`useMatch`](./useMatchHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: RouteMatch) => TSelected`
    - If supplied, this function will be called with the route match and the return value will be returned from `useMatch`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useMatch`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `RouteMatch` object or a loosened version of the `RouteMatch` object if `opts.strict` is `false`.

### `useRouteContext` method

```tsx
  useRouteContext<TSelected = TAllContext>(opts?: {
    select?: (search: TAllContext) => TSelected
  }): TSelected
```

- A type-safe version of the [`useRouteContext`](./useRouteContextHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: RouteContext) => TSelected`
    - If supplied, this function will be called with the route context and the return value will be returned from `useRouteContext`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useRouteContext`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `RouteContext` object or a loosened version of the `RouteContext` object if `opts.strict` is `false`.

### `useSearch` method

```tsx
  useSearch<TSelected = TFullSearchSchema>(opts?: {
    select?: (search: TFullSearchSchema) => TSelected
  }): TSelected
```

- A type-safe version of the [`useSearch`](./useSearchHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: TFullSearchSchema) => TSelected`
    - If supplied, this function will be called with the search object and the return value will be returned from `useSearch`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useSearch`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `TFullSearchSchema` object or a loosened version of the `TFullSearchSchema` object if `opts.strict` is `false`.

### `useParams` method

```tsx
  useParams<TSelected = TAllParams>(opts?: {
    select?: (params: TAllParams) => TSelected
  }): TSelected
```

- A type-safe version of the [`useParams`](./useParamsHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: TAllParams) => TSelected`
    - If supplied, this function will be called with the params object and the return value will be returned from `useParams`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useParams`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `TAllParams` object or a loosened version of the `TAllParams` object if `opts.strict` is `false`.

### `useLoaderData` method

```tsx
  useLoaderData<TSelected = TLoaderData>(opts?: {
    select?: (search: TLoaderData) => TSelected
  }): TSelected
```

- A type-safe version of the [`useLoaderData`](./useLoaderDataHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: TLoaderData) => TSelected`
    - If supplied, this function will be called with the loader data and the return value will be returned from `useLoaderData`. In React, the returned value is compared using referential equality (`===`) to determine if the hook should re-render its parent component; when structural sharing is enabled, `replaceEqualDeep` runs first so deeply equal values reuse the previous reference.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useLoaderData`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `TLoaderData` object or a loosened version of the `TLoaderData` object if `opts.strict` is `false`.

### `useLoaderDeps` method

```tsx
  useLoaderDeps<TSelected = TLoaderDeps>(opts?: {
    select?: (search: TLoaderDeps) => TSelected
  }): TSelected
```

- A type-safe version of the [`useLoaderDeps`](./useLoaderDepsHook.md) hook that is pre-bound to the route ID that the `RouteApi` instance was created with.
- Options
  - `opts.select`
    - Optional
    - `(match: TLoaderDeps) => TSelected`
    - If supplied, this function will be called with the loader dependencies and the return value will be returned from `useLoaderDeps`.
  - `opts.structuralSharing`
    - Optional
    - `boolean`
    - In React, configures whether structural sharing (`replaceEqualDeep`) is enabled for the value returned by `useLoaderDeps`, both when `select` is provided and when it is omitted.
    - See the [Render Optimizations guide](../../guide/render-optimizations.md) for more information.
- Returns
  - If a `select` function is provided, the return value of the `select` function.
  - If no `select` function is provided, the `TLoaderDeps` object.

### `useNavigate` method

```tsx
  useNavigate(): // navigate function
```

- A type-safe version of [`useNavigate`](./useNavigateHook.md) that is pre-bound to the route ID that the `RouteApi` instance was created with.

### `redirect` method

```tsx
  redirect(opts?: RedirectOptions): Redirect
```

- A type-safe version of the [`redirect`](./redirectFunction.md) function that is pre-bound to the route ID that the `RouteApi` instance was created with.
- A relative `to` starts at the path of the route, enabling type-safe relative redirects. The path can differ from the route ID: the route `/_auth/settings` has the path `/settings`.
- Options
  - All options from [`redirect`](./redirectFunction.md) except `from`: the redirect always starts at the path of the route.
- Returns
  - A `Redirect` object that can be thrown from `beforeLoad` or `loader` callbacks.

#### Example

```tsx
import { getRouteApi } from '@tanstack/react-router'

const routeApi = getRouteApi('/dashboard/settings')

export const Route = createFileRoute('/dashboard/settings')({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      // Type-safe redirect that starts at '/dashboard/settings'
      throw routeApi.redirect({
        to: '../login', // Relative path to sibling route
      })
    }
  },
})
```
