---
'@tanstack/router-core': patch
'@tanstack/router-plugin': patch
'@tanstack/router-devtools-core': patch
---

Create routes, rewrite URLs, share structures and read search params with less code

`id`, `path`, `fullPath` and `to` of a route are ordinary properties, and its unused `rank` and `originalIndex` are gone. Update `@tanstack/router-plugin` together with the router: hot updates of an aliased route need the new version.
