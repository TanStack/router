---
'@tanstack/start-plugin-core': patch
---

In a Vitest test run, a module that the route generator does not list is served as written, as in the app: since 1.173.0 a module outside the routes that called `createFileRoute`, `createRootRoute` or `createRootRouteWithContext` lost its `server`, `ssr` and `headers` options in client code. A route file that the generator lists is compiled as in the app, and Vitest's module cache now keys a module by the route the generator lists it as: a file that a virtual route config edit made a route kept the code of an earlier run that served it as written.
