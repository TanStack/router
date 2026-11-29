---
'@tanstack/start-plugin-core': patch
---

Vite: import protection keeps a denied file out of the client build however it gets there: a file `new URL('./x.server.ts', import.meta.url)` names is no longer inlined or copied into the output; it is reported at the module naming it, emptied in `mock` mode and fails the build in `error` mode (the client keeps your `build.assetsInlineLimit` for every other file).
