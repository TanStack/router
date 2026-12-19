---
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

List `@tanstack/virtual-file-routes` as a dependency. The published declarations of both packages refer to its types through the router generator's config, and without the dependency those types resolved to nothing, so `virtualRouteConfig` was typed as `any`.
