---
'@tanstack/router-generator': patch
---

- The root route of a `physical()` mount with a path prefix stays a root route: its `createRootRouteWithContext` declaration is no longer rewritten.
- A Vue component and a TypeScript route file sharing a name can be used for two routes.
- Route constructor repair keeps an import that a type still references (`typeof createRootRoute`).
