---
'@tanstack/router-generator': minor
'@tanstack/router-cli': minor
'@tanstack/router-plugin': minor
'@tanstack/router-vite-plugin': minor
'@tanstack/start-plugin-core': minor
'@tanstack/react-start': minor
'@tanstack/react-start-rsc': minor
'@tanstack/solid-start': minor
'@tanstack/vue-start': minor
---

Raised Node and bundler requirements.

- **Node `>=22.22.0`** for the router CLI, generator and plugins and for Start. Before: `^20.19.0 || >=22.12.0` (`@tanstack/router-cli`, `@tanstack/router-generator`, `@tanstack/router-plugin`), `>=20.19` (`@tanstack/router-vite-plugin`), `>=22.12.0` (Start). The route generator and the CLI now depend on chokidar 6, which requires Node 22.22; Yarn 1 refuses to install these packages on older Node.
- chokidar 6 fixes two changes the route generator's watcher could miss (it runs under `tsr watch`, Rspack and webpack watch mode, Rsbuild dev and `vite build --watch`, not Vite dev; tested on Linux): a route file saved again within 50 ms (a format-on-save, a script) now reaches the route tree (a route file that is a symlink can still miss the second save); a routes directory deleted and created again (a branch switch) is watched again.
- **Start's bundler peers:** `vite` `>=8.1.0` (8.0.x fails Start's dev and build suites); `@rsbuild/core` `^2.2.13`, the first Rsbuild that requires Rspack 2.2.9; `@rspack/core` `>=2.2.9` for `@tanstack/react-start-rsc`. Earlier Rspack 2 releases leave dev builds stuck after a rebuild, fail RSC builds, and can report a stale client build after a server component's CSS edit, so the page keeps the old styles (web-infra-dev/rspack#15865). The router plugin's ranges are unchanged: it still supports Rsbuild 1.
