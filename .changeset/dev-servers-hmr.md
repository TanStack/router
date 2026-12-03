---
'@tanstack/router-core': minor
'@tanstack/router-utils': patch
'@tanstack/router-plugin': patch
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
'@tanstack/start-plugin-core': patch
'@tanstack/solid-start': patch
---

Route HMR and dev servers.

**Route HMR** (development only) runs on a new runtime that the router plugin's dev output imports from new `/hmr` subpaths (`@tanstack/router-core/hmr`, `@tanstack/{react,solid,vue}-router/hmr`). It updates the live route in place and keeps each split component's lazy wrapper across updates. Nothing of it reaches production bundles, and production and server code never load it.

- **React: an edit of a route's component shows.** The router takes the new component once React Refresh ran its refresh pass (or after 200 ms when none comes), and React Refresh alone decides whether the component keeps its state. An update that gives the route no component React Refresh may patch (each one split, as `autoCodeSplitting` does by default, absent or unchanged) applies as soon as the module evaluates. A component React Refresh can't patch (`const Page = flag ? Wide : Narrow`, a factory's result, an unexported class, a layout import switched to another module) kept showing the old code until a reload.
- **Solid: an edit always shows.** The router keeps the component it holds only when solid-refresh patched it in place (both are solid-refresh proxies of the same component name and file). Before, a component chosen by a condition, a swap through a barrel or a rename in an unsplit route could stay stale. After a rename or a removed component in a split route, later edits show only after a reload (solidjs/solid-refresh#88).
- Split chunks carry the route file's `@refresh` comments (`// @refresh granular`, a copy of the comment alone, read where the refresh plugin reads it; the statement it is on still runs once), so a split component keeps its state where an unsplit one does; on React, a split component resets on every edit under `/* @refresh reset */`, as an unsplit one does.
- Solid: a `codeSplitGroupings` edit that moves a component to another chunk (or in or out of the split), or removes a component from a chunk another component stays in, reloads the page; the edits after it stayed stale until a reload. Adding or removing another component (an `errorComponent`) updates in place. Restoring a deleted file a split component reads reloads the page once, on every host, also with Rsbuild's `dev.liveReload: false`; on Vite the page showed the old file until the next edit.
- Lazy route files (`createLazyFileRoute`, `*.lazy.tsx`) update in place instead of reloading the page, on Vite and Rsbuild, for React, Solid and Vue; a React component keeps its state when React Refresh can patch it. The page still reloads when the edit removes an option the route had loaded from the lazy file (the route file's value shows again).
- On Rspack, an edit of a split loader refreshes the route; the page kept the old loader's data.
- An edit of a Vue route file keeps the component of its `*.component.vue` file; the page went blank until a reload.
- An update reaches every router of the page that holds a route the edited file evaluated to (or that loaded its lazy route file's options), whichever router was created last: two routers of one route tree (React StrictMode's state initializer) both show it. Another router's route of the same id from another file (a widget's code router, a second route tree compiled by its own plugin instance, module federation) is left alone (#7921).
- One save that changes a loader's data shape and the component reading it shows in place, React, Solid and Vue; the page could end on the error screen until the next save. In a Start app whose root route renders the document and has no route `errorComponent` (or router `defaultErrorComponent`), React reloads the page once in that save; Solid and Vue can leave the page blank or on the error until the next route save, which reloads.
- After a render error, the edit that fixes it shows in place in a client-only app and wherever a route error component caught it (in a Solid Start app whose root route renders the document in its component, the root's own error component replaces the document, and the fixing edit reloads the page; with React Start on Rsbuild, it keeps its error component until a reload). Before, a route edit after any caught render error reloaded the page, also after the page had recovered.

**Route-set changes reach every dev server:**

- Start on Rsbuild reloads the open tab when the client's route tree changes (a route added, deleted or renamed, a page turned into a server handler or back, a lazy file added), once the client and the server both serve the change. In an app that installed Start, this replaces the reload Rsbuild's client made at the client's compile, with an `HMR update failed` line in the console. With RSC the reload goes over the RSC client's channel. An app that sets `dev.liveReload: false`, for all environments or for the client, is not reloaded; with `dev.hmr: false`, without RSC and with live reload on, Rsbuild's own reload at every client compile stays the only one.
- Vite dev: the modules of the files a generator run replaced are invalidated when the run is published, so a route tree whose watcher event Vite dropped or another plugin held is not served stale.
- Rsbuild dev, `rsbuild build --watch` and `vite build --watch`: a server-only route that gains a component (or a loader, `head` or another client option) reaches the client; only the server compiled again, and the page showed Not Found until another client edit or a restart.
- Rsbuild dev: pages link the preloads and stylesheets of the current client build after an edit; after an edit that added an import of a module in a chunk of its own, a CSS import or a new route, server-rendered pages kept linking the first client build's until a restart.

- In dev, a file created beside a folder whose name has a dot (`x.v2.ts` beside `x.v2/index.ts`) takes the imports that resolved to the folder without a restart.

**Vite dev server:**

- After a `tsr.config.json` edit, saving any file that is not a route file no longer turns every route module into a plain module (no route HMR or code splitting) until a route file is saved: the edit regenerates the routes with the new configuration.
- A module compiled while a file it imports was missing (created later, or removed and created again by a `git stash` and `pop` or a checkout and back) is compiled against the file once it exists. Start's compiler kept the import unresolved until a restart, so what the module imports from it (a server function builder, for example) was not recognised.
- An edit that changes what a module's compile read of another file (a `server-only` marker, an export) reaches that module in every environment: SSR kept its old compile after the update of a virtual module and when the edit was one of more than 32 file events at once (a checkout); a module that imported the file with a query (`./dep.ts?x`) kept its old compile everywhere; and one compiling the module's newest text while an output of its older text was still being requested could keep the file's old answer.
- Without HMR (`server.hmr: false`, as Vitest runs one), an update of a virtual module (a change of a file its `load` watches) reaches the modules that import it, and file changes reach Start's compiler: a module whose import became (or stopped being) a server function builder kept its old compile, with the handler's code in the client module, until a restart.
- Deleting a nested `package.json` whose `imports` or `exports` a module resolved through rebuilds that module in the client and in SSR, when the parent package's mapping points the import at a server function builder (or away from one).
- Solid Start's default client entry no longer contains JSX, so Vite pre-bundles the app's dependencies when the package resolves outside the app's root (a monorepo, a pnpm store at the workspace root); Vite's dependency scan read the JSX as React's, failed on `react/jsx-dev-runtime` and skipped pre-bundling.
- In a Vitest test run, a module the route generator does not list is served as written, as in the app (since 1.173.0 a module outside the routes that called `createFileRoute`, `createRootRoute` or `createRootRouteWithContext` lost its `server`, `ssr` and `headers` options in client code). A route file the generator lists is compiled as in the app, and Vitest's module cache keys a module by the route the generator lists it as: a file that a virtual route config edit made a route kept the code of an earlier run that served it as written.
- A Start `vite build --watch` whose client watcher closes during its first build ends.
- Full-bundle dev (`experimental.bundledDev`): a route file that is a symlink gets its stylesheets in the server-rendered page (it had none).
- A Start app whose `base` contains a `'` (`/it's/`) serves pages in dev: the start manifest module quoted the client entry's URL unescaped and failed to parse.
