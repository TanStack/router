# Activity caching with TanStack Start

This app tests `@tanstack/react-router/activity` with SSR and hydration in TanStack Start. See the [Activity caching guide](../../../docs/router/guide/activity-caching.md) for the API.

Start a variant on port 3000:

```sh
pnpm dev:default  # createActivityOutlet() + activityPrerender()
pnpm dev:cold     # Classic Outlet baseline without <Activity>
```

Run the e2e tests for both variants:

```sh
CI=1 NX_DAEMON=false pnpm nx run-many -p tanstack-react-start-e2e-activity-caching -t test:e2e --skipRemoteCache
```
