---
'@tanstack/start-plugin-core': patch
---

Import protection accepts source maps with `null` entries in `sources`, which the types of Vite 8.4's Rolldown version allow.
