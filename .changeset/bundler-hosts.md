---
'@tanstack/router-utils': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Bundler hosts: Vite, Rsbuild, Rspack and webpack.

**Rspack, webpack and Rsbuild:**

- The router plugin uses its own loader, so project paths with `'` or `#` build (#7754); they build on Vite too.
- The router plugin's loader rule matches every JavaScript module outside `node_modules` (it leaves modules that aren't routes unchanged), so a file stays one module when it becomes a route or stops being one. Because the loader is now part of every app module's request, the deterministic module ids of those modules change with this release, and under pnpm (or any install whose paths hold the package version, such as Yarn Plug'n'Play) with each later update of the plugin too; with npm's `node_modules` layout they change once. The code doesn't change.
- A module the router's or Start's loader passes through keeps the metadata an earlier loader handed the next one (the loader callback's fourth argument); it arrived as `undefined`.
- Development builds keep the route file's text in the maps of split routes when `output.devtoolNamespace` is templated (`app-[name]`, `app-[fullhash:8]`) or a scoped package name (`@scope/app`, the default for a scoped package), and for a file name with a `#`.
- Rsbuild and Rspack dev: a hot update holds only the outputs an edit changes. In a live session, browser DevTools keep a file's previous text after an edit that changes no output's code (a comment, a type) until a reload; a reload or a new tab shows the current text. Start's server environment puts the files' text into its maps only when Rsbuild writes them to disk (`dev.writeToDisk`): Rsbuild runs the server bundles from memory, and Node never reads those maps.
- Development builds whose maps name a source by a `file:` URL of another host (`file://buildhost/x.ts`, from a dependency's map) no longer fail the compilation.
- webpack and Rspack with a persistent cache: a build after a code-splitting configuration change the bundler's cache doesn't see (`tsr.config.json`, options computed from the environment, a bundler config outside `cache.buildDependencies`) splits routes as a build with a fresh cache does (on webpack, not after a change inside a `splitBehavior` callback whose source is unchanged); the cache restored route modules split under the earlier groupings.
- webpack and Rspack with a persistent cache and two router plugins (two route trees): a build on the cache no longer builds every route module of both trees again.
- A webpack or Rspack compiler that has the router plugin's loader rule but not the plugin (a configuration copying another compiler's rules) warns once that it compiles no route there; it passed every module through silently.
- A webpack or Rspack compiler whose target is a versioned Electron main process (`electron30-main`) or a `browserslist` query of Node versions builds the router plugin's server code: its development build no longer adds route HMR (Rspack 1 reads the target as written).
- The router plugin prints a route's warning once per file per run on every host: a server-only webpack or Rspack compiler printed it in its first `run()` only, a `vite build --watch` printed it again at each rebuild, and a Vite build with `plugin.vite.environmentName` printed it in the first build of a plugin object only.

**Start on Rsbuild:**

- Start's Rsbuild loader passes a dependency's module it doesn't compile on as the bytes it came as: a package's binary file with a JavaScript extension imported as an asset (an MPEG transport stream segment named `.ts`, with `type: 'asset/resource'`) is emitted unchanged instead of corrupted, and a byte order mark is kept.
- With `performance.buildCache`, a build after a source edit no longer serves pages that link the previous build's client entry (the persistent cache restored the server's Start manifest, so every page loaded a missing script and never hydrated). A second `build()` on one Rsbuild instance with the persistent cache serves its own client files (prerendered pages still come from the first build's server). Without RSC, a second `createDevServer()` on one Rsbuild instance serves its own Start manifest and server-function resolver.
- With a `#` in the app's path, Rsbuild's `File:` line of a split route's warning or error names the route file's path; it showed the escaped path Rspack uses internally.
- On Windows, or with a `#` in the app's path, the server function resolver and the Start manifest are built again when their content changes, so a server function only server code calls no longer throws `Server function info not found` during SSR (#9038).
- The Start manifest in the server bundle no longer holds the absolute paths of the route files (Vite and Rsbuild).
- Client chunks named with a query (`[name].js?v=[contenthash]`) keep their server functions callable over HTTP and their route stylesheets linked. So do chunks named without a JavaScript extension (`chunkFilename: '[id].bundle'`).
- A dev server drops a server function, and its file, from the server compilation once the last import of it is removed, as on Vite: a later save of the file no longer builds it on the server. With RSC, `build --watch` drops a server function whose only caller an edit removed, as a new build does. A module the client gets as its import-protection mock no longer registers its server functions. In `build --watch`, an installed package's server-only module edited to drop its marker no longer reports a violation.
- Warnings are on a compilation when it seals, and each report (a build's, each `build --watch` rebuild's, a dev server's until it printed them once) has each warning once. A `build --watch` rebuild prints a warning of a module it kept, also when only the server compiled again, and so does the error of an invalid custom server function id. An app plugin that reads a compilation's warnings once it sealed (a "no warnings" policy) sees Start's. When the client and server compilations overlap in a dev server, a package's "does not declare Start" warning is in the first report that can show it. A warning about a module a worker's child compiler imports is printed once, at its file, whatever the worker plugin does with the child's warnings, also from the persistent cache. Start's compile messages are printed with `[tanstack-start]`.
- A server-only module of a file type Start does not compile (an app rule's `javascript/auto`) may import Start's runtime entry points (`@tanstack/react-start/server`); the build failed, saying its server code would ship to the client.
- With RSC, an app's SWC rule keeps its own conditions (`issuerLayer`, `resourceQuery`): Start replaced its `issuerLayer` with the RSC layer, so a rule meant for another layer compiled the app's ordinary server code too.
- Building the server environment without the client (`rsbuild build --environment ssr`) fails, as on Vite; it built a server that answered no client call and failed every page request.
- One `tanstackStart()` plugin object in two Rsbuild instances builds each instance's app; the second built the first app's entries and routes.
- A dev server whose first route generation fails (two files for one route) reports the generator's error and serves the app once the routes are fixed; the client compilation threw and hid the error.
- With RSC, an app's SWC rule with `enforce: 'pre'` keeps its stage; it ran after the app's other loaders.
- A file that is not code which an inline match resource names as a script (`./page.foo.js!=!./loader!./page.foo`) fails the build, naming the file, unless Start's late pass compiled it; it built, and a server function's handler in it shipped to the client.
- With a `#` in the app's path, a route's page preloads the route's split chunks; the Start manifest linked none.
- With `performance.buildCache`, a build after a `build --watch` session whose rebuild removed the last import of a file import protection denies no longer crashes Rspack (`should have connection`): the cache keeps the dropped mock, and Start built it again.
- `server.build.staticNodeEnv: false` leaves the server's `process.env.NODE_ENV` to runtime, as on Vite, and Start resolves its output directories against the app's root, so SPA, prerender and sitemap builds started from another working directory find the server build.

**Start on Vite:**

- `tanstackStart()` may be listed before or after `@vitejs/plugin-react`, which transforms after Start's compiler in either order (listing it after `react()` failed with a plugin-order error). Solid still needs `tanstackStart()` before `vite-plugin-solid` and fails with a plugin-order error otherwise.
- `build.cssCodeSplit: false` is read from the client environment, whose single stylesheet every document now links; set on the client only, no document linked it, and set on the server only, the build failed.
- `build --watch`: a client rebuild that fails with `emptyOutDir: false` (or `build.write: false`, or an output directory outside the root), where the last client build stays on disk, keeps serving documents that load it; they named no client script, so the page no longer hydrated.
- `build --watch`: a file's warnings print once per session (a client rebuild reprinted them; under RSC the client's build reset them mid-run); a server function removed from a module of a type another plugin loads (`.custom`) leaves the server build; a failed rebuild no longer forgets the records of the modules it did not reach. The client-build record follows Vite's own rule for emptying the output directories (a directory named `..client`, the root as `outDir`, an output `dir` outside the root).
- Vite dev: an installed package pre-bundled into a `cacheDir` outside `node_modules` is compiled when an import-protection exemption (`exclude`, `ignoreImporters`) matches its bundle.
- A relative Vite `root` and an absolute `srcDirectory` resolve to absolute paths: import protection checks packages under the source directory's `node_modules` under a relative root, and an absolute `srcDirectory` finds its entries (on Rsbuild too).
