---
'@tanstack/start-plugin-core': patch
---

Exclude `node_modules` and virtual module IDs in `tanstack-start-core:import-protection-transform-cache`'s `transform.filter` when safe, avoiding unnecessary JS transform hook invocations across third-party modules in Vite/Rolldown builds and dev.
