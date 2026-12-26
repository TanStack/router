---
'@tanstack/router-core': patch
---

Preload lazy `pendingComponent` chunks on the server for `ssr: false` and `ssr: 'data-only'` boundary routes without triggering `component` or `lazyFn` imports.
