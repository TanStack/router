---
'@tanstack/router-utils': patch
'@tanstack/router-generator': patch
'@tanstack/router-plugin': minor
'@tanstack/start-plugin-core': patch
---

Route code splitting keeps its rules: the same options split, as your groupings say; root routes aren't split; code only one split option uses moves into its chunk, and what several options read is one shared module, now `<route file>?tsr-split=shared` (`?tsr-shared=1` before: chunk naming that reads module ids sees the new one). Top-level statements stay in the route module, and a declaration or import leaves it only when splitting made it unused.

**Route files are recognised as the route generator recognises them:** a file is split only when the generator lists it and its `Route` is the router's own `createFileRoute`, `createLazyFileRoute`, `createRootRoute` or `createRootRouteWithContext` call for that kind of file, imported from the configured framework's router package (an aliased import counts). A file the generator doesn't list, or a `Route` made by a helper the app imports, is served as written.

- A `createFileRoute` imported through a module of the app that re-exports the router's, from another package or from a subpath isn't recognised: the route is served as written, not split, and under TanStack Start its `server`, `ssr` and `headers` options ship to the client, with no warning (such a Start build used to fail). Import it from the framework's router package.
- A route file whose `Route` export is assigned outside its declaration (`export let Route = createFileRoute('/a')({ … }); Route = page`, `let Route; Route = …`, a write in a function or by destructuring) fails the builds that remove server options (`codeSplittingOptions.deleteNodes`, TanStack Start's client) at the write: which options the export ends up with isn't read, so they could ship to the client. Elsewhere it builds as written, unsplit, with a warning at the write. Write `export const Route = createFileRoute(…)({ … })` once.
- A second call of a route file's route constructor (`createFileRoute` or the root constructor, also as `Router.createFileRoute(…)`) fails the build at that call, on every host. Write one call per file, bound to `Route`.
- A route file whose `Route` the splitter can't read builds unsplit with a warning naming the cause and the call to write: the options call missing, a constructor imported as a type only, a root constructor called the wrong way (`createRootRouteWithContext<Ctx>()({ … })` for the context form), a call wrapped, made inside a function of the file or stored in another `const`, a route made with `createRoute`, a `Route` declared by a destructuring (`export const { Route } = …`, left out of the route tree before) or declared twice (a build error before). A route made inside a function of the file (a route factory) was split and threw at runtime. Under Start the warning says that the route's `server`, `ssr` and `headers` options ship to the client, and it is reported once (in a Start app, every router warning comes from the client's compile of the file); a wrapped route a build does nothing to (a root or lazy route file without Start) is not reported, and a root route is not said to be "not code-split".
- While route generation has never succeeded (a dev server started with a route file that doesn't parse, or without a root route), a module that exports `Route` fails with the generator's error instead of being served as written with its `server` code (or, with the router plugin alone, the options `deleteNodes` removes); once generation succeeds, it is compiled as a route again.

**Now split:**

- Options written as methods: `component() {…}`, `loader() {…}`, `async loader() {…}` (#8623).
- The `handler` of a loader object written in the route options (`loader: { handler, staleReloadMode }`): the handler and what only it uses load with the loader's chunk; the object with its other keys stays in the route module, where the router reads them (#8753). A loader object held by a local `const` stays whole in the route module. An object the compiler can't read in the route file (imported, returned by a call such as `Object.freeze(…)`, chosen by a condition) isn't supported when the loader is split: write it in the route options.
- Route options named through several `const`s or a cast (`const options = base as any`): split, and the options `deleteNodes` lists are removed, as when written inline.
- A route option whose value is a server function written in place: the client splits it (only the server's module keeps it), and it is no longer reported as not code-split.
- A fallback value behind a TypeScript wrapper (`component: undefined as any`, `errorComponent: false as never`) stays as written, as `undefined` does: the route got a lazy component from a chunk exporting `undefined`.

**Values that failed the build now stay in the route module and work:** a member access (`pages.Home`), `satisfies`, `!`, a class, a namespace member, an array-pattern binding, a sequence, a call holding JSX or TypeScript syntax (`memo(() => <p />)`; `memo(Page)` still splits), and an option whose chunk would assign a variable the route module or another chunk also uses (`count++` on a module `let` the `component` reads). Only the option whose own code would make that assignment stays: on the server, a server function's handler assigning such a variable no longer keeps the route's other options from splitting there as they do on the client.

**Not split, with a warning:**

- An option whose value the route file exports: reported once, at the export (the first one listed), with how to split it: "`Page` stays in the route module because src/routes/x.tsx exports it. To split it, remove its export, or move it to another module and import it here."
- A function or method that uses its own `this` or `super` (#8688): splitting changes what `this` refers to. Use an arrow function, or avoid `this`. This includes a `function` loader whose nested class decorates a parameter with the loader's `this`.
- A route file under `node_modules` (a `physical()` mount of an installed package, a routes package resolved with `resolve.preserveSymlinks`), on Vite, webpack and Rspack: one warning per file. A routes package of a pnpm or Yarn workspace resolves to its real path outside `node_modules` and is split.
- Route options the compiler can't read statically: built by a call (`createFileRoute('/x')(makeOptions())`), imported, written to after their declaration or used by other code of the file (`const z = options; z.server = …`, `export const defaults = options`), and what a spread or a computed key holds ("If the spread holds `ssr`, `server` or `headers`, they stay in client code"). The options written next to a spread or computed key still split, and a `deleteNodes` option written there is still removed. Under `deleteNodes` (every Start client build), the warning says the listed options it can't see aren't removed, so the code they read ships to the client: write them as literal properties of the route options.
- A Solid split route component whose `ref` names a module `let`, or a function declaration the module reassigns, that `beforeLoad` reads stays in the route module.

**Other changes:**

- A Solid directive written with spaces around its colon (`<p use : tip>`) brings its function into the split chunk, where it was undefined; `use:x` in React JSX no longer counts as a read of `x`.
- A declaration nothing used before splitting stays in the route module only and runs once (`const unused = register('x')`); split chunks no longer run it again. An import nothing uses (`import './polyfill'`, a stylesheet) runs once, with the route file.
- `codeSplittingOptions.deleteNodes` applies with `autoCodeSplitting: false` too: the listed options are removed from route files in dev and builds.
- Options removed by `deleteNodes` take what only they read out of every output of the route file, split chunks included: a destructuring default only a `server` handler reads (`const { title, secret = readSecret() } = …`) no longer brings its server-only import into a client chunk.
- Under `verbatimModuleSyntax`, a value import only split code used in types is no longer loaded. Import a module you need for its side effects with `import './x'`.
- Production source maps name a split chunk's source by the route file's path, not `route.tsx?tsr-split=…`, so devtools show one file and error trackers group by it.
- A route option already wrapped in `lazyRouteComponent` or `lazyFn` is no longer wrapped again, so its `preload()` loads its module.
- A route option written as a method that stays in the route module no longer moves a value it shares with a split option into a shared module that runs before the route module's earlier statements.
- A reassigned handler named under a computed key of a route's `server` option (`{ ['GET']: get }`) fails the build like one under a plain key.
- `codeSplitGroupings` accepts a parenthesized group (`[(['loader']), ['component']]`). Invalid `codeSplitGroupings` fail the module at the value, naming the option; invalid `codeSplittingOptions` fail with one readable error naming each option instead of a raw schema dump.
- A plugin that gives a route file different text under different module ids gets a warning.

**Router plugin options and hosts:**

- An options callback (`tanstackRouter(() => ({ ... }))`, Rspack's `TanStackRouterGeneratorRspack(() => …)` and `TanStackRouterCodeSplitterRspack(() => …)`) takes the defaults and `tsr.config.json` for what it leaves out, on every host: Vite splits routes again, and esbuild refuses `autoCodeSplitting` set in `tsr.config.json`.
- esbuild: `tanstackRouter()` reads `tsr.config.json` and resolves relative route paths from esbuild's `absWorkingDir`, as the other bundlers do from their root; `autoCodeSplitting` there is refused when the build starts.
- webpack and Rspack resolve the router config and relative route paths against the compiler's `context`, not the working directory, and a `mode: 'none'` build no longer includes route HMR code.
- webpack and Rspack persistent caches: a module the cache restores that has since become a route (listed in `virtualRouteConfig`) is built again, and split.
- A Vite app that registers `tanstackRouter()` next to `tanstackStart()` fails with an error saying to remove `tanstackRouter()` (Start includes it), instead of a `MISSING_EXPORT` build error.
- Two router plugin instances whose routes directories nest (`src/routes/-widget` inside `src/routes`, which ignores it) split each tree in dev, in either plugin order: an instance serves a split request of a file that is no route as an empty module only for a file its own scan could list (an outer instance with a `virtualRouteConfig` still claims its whole directory).
