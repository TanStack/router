---
'@tanstack/router-core': patch
---

`tsr generate`, the route generator and a CommonJS `require('@tanstack/router-core/isServer')` outside `NODE_ENV=production` no longer print Node's warning about reading `replaceRouteChunk` inside a circular dependency.
