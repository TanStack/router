---
'@tanstack/start-plugin-core': patch
---

Start resolves a relative Vite `root` and an absolute `srcDirectory` to absolute paths: import protection checks packages under the source directory's `node_modules` under a relative root, and an absolute `srcDirectory` finds its entries on Vite and Rsbuild.
