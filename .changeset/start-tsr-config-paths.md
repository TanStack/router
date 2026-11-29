---
'@tanstack/start-plugin-core': patch
'@tanstack/router-plugin': patch
'@tanstack/router-generator': patch
---

`tanstackStart()` takes `routesDirectory` and `generatedRouteTree` from `tsr.config.json` when its own `router` options leave them out, instead of its `srcDirectory` defaults.
