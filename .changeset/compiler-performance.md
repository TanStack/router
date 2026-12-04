---
'@tanstack/router-utils': patch
'@tanstack/router-generator': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Faster builds and dev servers. On generated React and Solid apps of 333 to 1,490 routes, builds are 2.1–5.5× faster and a cold dev server reaches a hydrated page 2.0–5.6× sooner; Start builds end with 3–11× less heap.

- A Start module that reads an export built by reusing one value twice per level (`const a1 = f(a0, a0)`, `const a2 = f(a1, a1)`, …) no longer runs out of memory: each value is keyed and read once.
- Production builds release an environment's compiler state as soon as that environment is built, so a build of several environments (client, SSR, then a server or RSC environment) no longer grows its heap with each one (#8794).
- A long-running dev server or `tsr watch` keeps a digest of each route file instead of its text, and an edit that leaves the route tree unchanged no longer goes over every route file.
- Vite: dependency modules (`node_modules`) no longer pass through the router plugin's transform (Vite and Rolldown leave them out natively, as the webpack and Rspack loader rule does), which lowers build peak memory (LibrePhotos: 9,763 of 10,950 transform calls were dependencies, for 107 route files).
- Rsbuild: Start's client manifest (route preloads and stylesheets), computed after every client compilation, is 3–4× faster: it no longer reads the entry chunk's module graph and stops reading a chunk's modules once it has found every chunk it can import. In dev, an edit shows 37–40% sooner on a 1,485-route app (215–268 ms) and 27–35% sooner on a 338-route app.
- Rsbuild with a primed persistent cache: a build or dev server no longer builds the client route tree, the server-function resolver or the Start manifest again when they were built from the current content (an app of about 450 modules: warm build 3% faster, warm dev start 2% faster). An app's own transform on `routeTree.gen.ts` runs when the tree is built, so not on an unchanged restore.
- A module the compiler derives from a file (a route's split modules, a server function's handler, a `<Hydrate>` module) no longer asks the bundler's resolver again for imports its file already resolved: a third fewer resolver calls on a 338-route app (7,948 to 5,149, Vite), and a cold Vite dev server hydrates its first page about 3% sooner.
