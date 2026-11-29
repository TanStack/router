---
'@tanstack/router-plugin': patch
---

An options callback (`tanstackRouter(() => ({ ... }))`) takes the defaults and `tsr.config.json` on Vite and esbuild too, as on webpack and Rspack: Vite splits routes again, and esbuild refuses `autoCodeSplitting` set in `tsr.config.json`.
