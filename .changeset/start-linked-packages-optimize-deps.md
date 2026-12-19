---
'@tanstack/start-plugin-core': patch
---

Keep linked workspace packages that depend on Start out of the client's `optimizeDeps.exclude`, so Vite's dependency scan follows their imports instead of finding those dependencies mid-run and reloading.
