---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Create large route trees with less work and less memory. Production builds create `Link` and the hooks of a route, for example `Route.useSearch`, when one of them is first read.

- In production, `Object.keys(route)` and `{ ...route }` no longer list `Link` and the hooks when the route comes from `createRoute` or `createFileRoute`. In development and in tests they still do, because not every test tool can spy on a getter.
- `init`, `update`, `updateLoader`, `lazy` and `addChildren` are methods now. Call them on their route: `Route.lazy(…)` works, `const { lazy } = Route` does not.
