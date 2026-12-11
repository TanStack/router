# View Caching with TanStack Start

This app tests `@tanstack/react-router/view-cache` with SSR and hydration in TanStack Start. See the [View Caching guide](../../../docs/router/guide/view-caching.md) for the API.

Start a variant on port 3000:

```sh
pnpm dev:default  # createViewCacheOutlet() + viewCachePrerender()
pnpm dev:cold     # Classic Outlet baseline without <Activity>
```

Run the e2e tests for both variants:

```sh
CI=1 NX_DAEMON=false pnpm nx run-many -p tanstack-react-start-e2e-view-cache -t test:e2e --skipRemoteCache
```
