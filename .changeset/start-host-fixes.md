---
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Start and router bundler hosts:

- webpack, Rspack and Rsbuild: a module the router's or Start's loader passes through keeps the metadata an earlier loader handed the next one (the loader callback's fourth argument); it arrived as `undefined`.
