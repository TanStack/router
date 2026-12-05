---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Split-off route code now loads the same way everywhere. Split loaders (`lazyFn`), lazy route components and `.lazy()` routes each import their chunk once and reuse it, and a failed import is retried by the next load.

Split loaders no longer import their chunk on every navigation. Browsers settle `import()` in a later task even for a loaded module, so every navigation that waited for a split loader rendered at least a frame late.

A missing chunk after a new deployment now reloads the page once for split loaders and `.lazy()` routes too, not just for lazy route components, and the error component no longer flashes while the page reloads. If the chunk is still missing after the reload, the route's error component shows the error. In Vue, a missing lazy route component now shows that error instead of rendering nothing.

The `preload()` method of a React or Solid lazy route component now rejects when its import fails, as it already did in Vue.
