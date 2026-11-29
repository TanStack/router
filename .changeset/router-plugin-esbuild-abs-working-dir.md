---
'@tanstack/router-plugin': patch
---

esbuild: `tanstackRouter()` reads `tsr.config.json` and resolves relative route paths from esbuild's `absWorkingDir`, as the other bundlers do from their root; `autoCodeSplitting` there is refused when the build starts.
