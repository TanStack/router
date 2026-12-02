---
'@tanstack/router-generator': minor
'@tanstack/router-cli': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

The route generator is rebuilt without Babel.

**`routeTree.gen.ts` formatting changes.** The route tree is printed directly in your `quoteStyle` and `semicolons`, and `enableRouteTreeFormatting` now defaults to `false`: Prettier is loaded only when you set it to `true`. If your formatter ignores the file, as the installation guides recommend, commit the one-time diff. If a formatter runs over it, ignore the file or set `enableRouteTreeFormatting: true`: otherwise the generator and the formatter rewrite each other's output on every run. Custom scaffolding templates are inserted as written, and Start's route tree footer follows `quoteStyle` and `semicolons` too.

**Route files:**

- Route files are recognised by binding: an aliased `createFileRoute` import gets its id fixed; a `createFileRoute` the app declares itself is left alone; a plain template literal path (``createFileRoute(`/posts`)``) that doesn't match the file is rewritten to a string literal in your `quoteStyle`; a computed path (`${…}`, a variable) is reported, not rewritten (#7216). A route id that isn't a string literal builds with a warning (it failed route generation and the build); one with a type assertion (`'/x' as const`) is a literal the generator keeps in sync (it failed route generation).
- The generator repairs a root constructor in a route file to `createFileRoute(path)`, and `createFileRoute` or `createLazyFileRoute` in `__root` to `createRootRoute`, as it repairs `createLazyFileRoute` in a route file. The repair keeps an import a type still references (`typeof createRootRoute`). The root route of a `physical()` mount with a path prefix stays a root route: its `createRootRouteWithContext` is no longer rewritten.
- Empty `.ts` route files get a scaffold without JSX (#8480); `.lazy.vue` files (the route's component; next to a `.component.vue` piece, the route's lazy route as before) and `route.component.vue` pieces belong to their route; a Vue component and a TypeScript route file sharing a name can be two routes; `importRoutesUsingAbsolutePaths` applies to lazy imports; unusual file names give valid trees.
- A route file named `root` with child routes no longer breaks the types of the root route's children (its names took the tree's own `RootRouteChildren`, declared twice): it is now `Root2Route` in the tree (`routeTree.children.Root2Route`).
- A route file the generator adds the router import to keeps a leading `// @ts-nocheck`, `// @ts-check` (in any case, as TypeScript reads them) or `/// <reference …/>` above it; an import added to a file whose `'use client'` directive has a trailing comment goes below that line instead of breaking the file.

**Generation and errors:**

- The tree is rebuilt from the files on every change: deleting a layout keeps its children, a deleted `routeTree.gen.ts` is written again, and edits of a TypeScript virtual route config and of `__virtual.ts` files are picked up (a JavaScript config, `.js`, `.mjs` or `.cjs`, still needs a restart).
- Router-only builds fail on a route tree error (two files for one route, two routes with one id, conflicting paths, a missing root route, whose message names the file to add) or a route file that doesn't parse, naming the files; they built with the route tree on disk, without the route. `tsr generate` also fails on a root route file that doesn't parse. A dev server or watch session prints the error and keeps the last good tree.
- An invalid generator option (`quoteStyle`, `target`, …) fails with one error naming the option and `tsr.config.json` when it is a source, instead of a raw schema dump; an invalid `tsr.config.json` names the file. The `experimental.enableCodeSplitting` and route group errors are printed once.
- Writes work when `tmpDir` is on another filesystem than the project (they failed with `EXDEV`). A dev server or `tsr watch` keeps writing the route tree after its temporary directory (`.tanstack/tmp` by default) is deleted under it (`git stash -u`, `git clean -fd`); every later route change failed until a restart.
- A generator replaced by a `tsr.config.json` change no longer writes, publishes or reports anything for its last run. A cold generation failure followed by another reports the second. A generator session closed before its watcher is ready ends its `watch()`.

**Watching:**

- `tsr watch` and the Rspack and webpack plugins watch every route root, including `physical()` mounts, and every route file a virtual route config names outside them. `vite build --watch` picks up route files created while it watches.
- The route generator's file watcher and the `tsr watch` config watcher report their errors (a path they cannot watch, such as a route file linked into a directory that can be searched but not read) instead of ending the process, and keep watching the other paths.
- `tsr watch` starts again with the new config when `tsr.config.json` is replaced by a save that removes and writes the file, and when the file is created after `tsr watch` started; a config saved while it is starting again makes one more start after it, so starts no longer overlap.
- The Rspack and webpack plugins apply a route config edit after a watching was closed and another opened on the same compiler (a tool that pauses and resumes a compiler); the route tree and splitting followed it only after a restart.
- Deleting or renaming a route file while webpack or Rspack/Rsbuild watches no longer fails a build with `Can't resolve` from the route tree (an event storm, such as a checkout or a rename chain, can still fail one compilation before a clean one; also with `bail`, and with the route tree generated into a linked directory), and on webpack a route file re-created right after its deletion is served again: the compilation of the change builds the route tree, and the route files the generator rewrote, from what the generator wrote.
- The esbuild plugin (`@tanstack/router-plugin/esbuild`) generates the route tree at the start of every build and rebuild (an app without a committed route tree failed to build). esbuild watches only the bundle's files, so a route file created in watch mode joins the tree at the next rebuild (or run `tsr watch` beside it).
- A Vite build whose environments share the plugins from a config file (`builder.sharedPlugins`, as TanStack Start sets it) runs the generator once instead of once per config resolution, so a generator plugin's `onRouteTreeChanged` runs once.

**Start:**

- `tanstackStart()` takes the router options of `tsr.config.json` that its own `router` options leave out (`routesDirectory` and `generatedRouteTree` included) instead of overwriting them with its defaults, and `router.disableTypes: true` builds: the JavaScript route tree gets no TypeScript footer.
- The client's route tree leaves out server-only routes on Rsbuild too (#8545), and orders each sibling list after leaving them out: a pathless layout whose only route below it is server-only no longer takes `/` from the index route. A route whose `server` handlers are in its route file and whose page is in its `.lazy` file (or a piece file) stays in it on Vite and Rsbuild (Vite pruned it, so client-side navigation to it failed). The client's tree is found when `generatedRouteTree` is in a linked directory, one the generator creates included.
- Prerender discovery includes a static route whose component is in its lazy file or a component piece (`about.lazy.tsx`, `about.component.vue`).

**API:** removed `format`, `inferFullPath`, `checkRouteFullPathUniqueness`, `writeIfDifferent` and the `ImportDeclaration`, `ImportSpecifier`, `HandleNodeAccumulator`, `TransformContext` and `TransformOptions` types. A generator plugin's `onRouteTreeChanged` receives `{ model, generator }`, and `afterTransform` is gone. The `Generator` no longer takes an `fs` option (an undocumented file-system override); it takes an optional `logger` and an `onWrite` option, told of each file it replaced. Its `buildRouteTree()`, `getCrawlingResult()` and `targetTemplate` are removed, and so is `RouteNode.createFileRouteProps`; `getRoutesByFileMap()` returns a `ReadonlyMap` (`GetRoutesByFileMapResult`), and `GetRouteNodesResult` has a required `subtreeDirectories`. The generator exports `contentDigest` and `ownersLast`, and answers `sourceDigest`, `treeDigest` and `retire()`.
