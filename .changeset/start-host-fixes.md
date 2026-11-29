---
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Start and router bundler hosts:

- webpack, Rspack and Rsbuild: a module the router's or Start's loader passes through keeps the metadata an earlier loader handed the next one (the loader callback's fourth argument); it arrived as `undefined`.
- Vite `build --watch`: a client rebuild that fails with `emptyOutDir: false` (or `build.write: false`, or an output directory outside the root), where the last client build stays on disk, keeps serving documents that load it; they named no client script, so the page no longer hydrated.
- Rsbuild: a server-only module of a file type Start does not compile (an app rule's `javascript/auto`) may import Start's runtime entry points (`@tanstack/react-start/server`); the build failed, saying its server code would ship to the client.
- Vite: `build.cssCodeSplit: false` is read from the client environment, whose single stylesheet every document now links; set on the client only, no document linked it, and set on the server only, the build failed.
- Rsbuild RSC: an app's SWC rule keeps its own conditions (`issuerLayer`, `resourceQuery`): Start replaced its `issuerLayer` with the RSC layer, so a rule meant for another layer compiled the app's ordinary server code too.
- Rsbuild import protection: a denied non-code file (`*.server.json`, `*.server.css`) that client code reaches through a pattern (`import.meta.webpackContext`, a template `import()`) is mocked or refused, as on Vite; its text shipped to the client.
- Rsbuild: building the server environment without the client (`rsbuild build --environment ssr`) fails, as on Vite; it built a server that answered no client call and failed every page request.
