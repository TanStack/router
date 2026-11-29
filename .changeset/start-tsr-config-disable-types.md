---
'@tanstack/start-plugin-core': patch
---

`tanstackStart()` takes the router options of `tsr.config.json` that its own `router` options leave out, instead of overwriting them with defaults, and `router.disableTypes: true` builds: the JavaScript route tree gets no TypeScript footer.
