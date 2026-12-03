# Rsbuild compiler architecture

How TanStack Start's compiler runs on Rsbuild (Rspack): one compile per (compile environment, module) on the shared
compiler core (`@tanstack/router-utils/compiler`, [README](../../../router-utils/src/compiler/README.md), whose terms
this guide uses), through Start's own Rspack loaders.

A compile leaves more than its module: what it read, its server functions, its warnings, import protection's records.
The core answers and writes nothing; this host keeps those facts with the module (`module.buildInfo`, which Rspack
persists and restores with it) and derives every shared state (the registry, the warnings of a report) from the
modules a compilation **holds**: those a connection from no module (an entry, an include, a container) or an RSC
client-reference connection reaches, directly or through their importers (`rspackHolds`). `compilation.modules` is not
that set: it also lists what a rebuild in place left unreachable and what a watch-written cache restored.

## The four rules

1. **A module's record is what the loader served**, written once per loader run at its exit
   (`StartRsbuildCompilerSession.keep`: the loader hands each module to `StartCompilerSession.transform` and keeps the
   answer). Compiled and served as it is: what its compile read (when the compiler checks records: it watches or its
   cache outlives the process), its server functions, the warnings its compile found, a package's Start use, import
   protection's record. Served as its mock: the same, without server functions. Not compiled (served as its bytes):
   nothing, and what an earlier compile left is removed. Failed: its located errors, and what its compile read. The
   asset and edge passes write through it too. A provider module (`?tss-serverfn-handler`, `?tss-serverfn-split`)
   always records what it provides, also nothing: an empty provider and one not built yet are different facts.

   **A module's state belongs to the Rspack compiler that builds it** (`heldBy`, `Held`): the environment's compiler
   holds the environment's, and each child compiler (a worker plugin's) its own, made at its first ask and gone with the
   compiler (no hook ends a child: `runAsChild` fires neither `done` nor `afterDone`). One index per Rspack compiler
   (`Held.index`, by the module's `identifier()`) says which modules' `buildInfo` holds a record, with a count per part
   its readers read (server functions, warnings, a package's Start use), pruned to the modules a watching compiler's
   compilation lists (`retain`; its readers ask which of them it holds, `rspackHolds`) and restored from `buildInfo` on a cache restart (`noteRestored`). Import protection keys its state the
   same way (`ImportProtection.env(name, owner)`): a child's edges, verdicts, importer records and dev report queue are
   its own; `allowImport`'s answers, `onViolation`'s, the dev session's printed reports, the scope cache and the plans
   are the session's.

2. **The registry is derived at settlement from the modules the compilation holds, by one writer** (`deriveServerFns`:
   on this host a compile registers nothing; Vite's host registers each kept answer). A function needs a real caller:
   a defining module declares its functions when an entry reaches it without passing the server-function resolver
   (Start's own module, which imports the provider of everything it lists); a provider is admitted when something asks
   for its file's functions (an admitted defining module, a child compilation, the client's stubs:
   `clientReferenced`), and what an admitted provider imports grounds further modules, until nothing changes. Where the
   compilation holds a provider built, what it provides is the file's (an empty one withdraws them). In a compiler
   without the resolver (the client) a module counts when it is held. So a function whose last caller left leaves the
   registry although the resolver still imports its provider, and the closure builds the resolver without it.

3. **A generated module is as current as the content it was built from** (`generated-module.ts`), and each compiler
   knows what it wrote into its own virtual file system. Start's loader records on the client route tree, the resolver
   and the manifest the digest of the bytes it builds each from; at `finishMake` a module is built again only when that
   differs from the current content (read from a per-compiler index or, for a module the index does not know, from the
   compilation once). `virtual-modules.ts` keeps per environment what the current compiler's virtual file system holds
   and writes only a content that differs. A restored module built from the current content is an ordinary cached
   module: nothing builds it again.

4. **A compilation's warnings are added when it seals, from its held modules' records, and one current compilation
   carries each**: the loader emits none. At `finishModules` a compilation gives the session each warning a held
   module's record has and the "does not declare Start" warning of each package with a held module that uses Start
   (`packageUseWarning`); the session adds it to the compilation then, before it emits, unless a current compilation of
   any compiler carries it already (`warn`). Rsbuild prints the last compilation of each compiler once all are done, so
   every report has each warning once, whichever compilers a rebuild ran; a build remembers nothing from one report to
   the next. A replaced compilation takes nothing with it: at `done` a warning whose carrier was replaced goes to a
   current compilation that holds the module (`finishWarnings`). A dev server counts a warning as reported once Rsbuild
   printed its compilation (`onDevCompileDone`): once per dev session. A child compilation, which Rsbuild does not
   print, gives its modules' warnings on behalf of its owner, and they are added to the owner's compilation. The host's
   own reports take the same path (`warn`, keyed on their text): a custom server function id's error (returned on every
   allocation) and a closure that cannot settle. A deprecated custom id's warning goes there too, but the allocator
   returns it only when it allocates the id (once per session), so it is not in every report (KNOWN-BUGS). Import
   protection's dev reports keep their own reporter.

## Files

- `start-compiler.ts` registers everything on the Rsbuild plugin API: the session, one `pre` loader rule per Start
  environment, the late pass's `post` rule, the import-protection edge modules' rule, the `sideEffects` rules, the host
  plugin of each environment compiler, the client route tree transform. There is one session per Rspack compiler the
  instance creates: a second `build()` configures a new compiler and starts from nothing.
- `compiler-session.ts` is the state every environment compiler shares around the bundler-free Start session
  (`../compiler/session.ts`, also Vite's): the compile environments of each compiler (`envOf`, the one reader of a
  module's Rspack layer), the loader implementation, the intake of file events, each compiler's record check, the
  resolver module content, and the production runs (`beginRun`): the first compiler to start a run generates the
  routes once for all, and a run after another begins with a new bundler-free session, as a new process does (no file
  events come between two runs, so an earlier run's facts, plans and released `allowImport` grants are not this
  run's).
- `host-plugin.ts` holds the Rspack hooks of one environment compiler ("Hooks").
- `compiler-loader.ts` is the static loader file Rspack loads by path; the implementation lives on the compiler
  (`compiler.__tanstackStartCompiler`, `loader-registry.ts`). A child compiler takes its environment's module rules but
  none of its plugins: the loader finds the implementation on its `root`. The loader is raw: a module it does not
  compile goes on as the bytes it came as (a binary file with a JavaScript extension stays intact).
- `asset-query-loader.ts`, a pitch-only loader on ids with an asset query (`x.server.ts?raw`): a denied file's mock
  replaces it before it is read; any other file is left untouched.
- `vue.ts`: the late pass over an SFC's script block under vue-loader's inline match resource
  (`x.vue.js?vue&type=script…`, which neither the `pre` rule nor the `.vue` late rule reads), and the late loader's
  single run per module (vue-loader's pitcher copies a block's loaders into its own request, which the `post` rules
  match again: a late loader that runs again later in its chain passes through).
- `generated-module.ts` (rule 3), `server-fn-resolver-rebuild.ts` (the resolver's part of each closure round),
  `manifest-rebuild.ts` (the Start manifest, in every mode: Rspack's watcher ignores `node_modules`, so a write alone
  never builds it again, and a persistent cache can restore it from an earlier build's manifest).
- `module-record.ts` names where the parts of a module's record live in `buildInfo` (rule 1): each part a field of its
  own, the plan one string.
- `router-generator.ts` runs the route generator and serves the client route tree without its server-only routes; the
  tree transform depends on the files of the routes it left out, which no client module imports.
- `virtual-modules.ts` owns the pure virtual modules (manifest, server-fn resolver, adapters, RSC runtime and HMR)
  under `<root>/node_modules/.virtual/`. Import-protection edge modules are not virtual: each is a query of one file
  Start ships (`EDGE_STUB`, `import-protection/rspack-edge/edge.mjs`, "Import protection").

## Hooks

Taps of `host-plugin.ts` unless named; a child compiler (a worker plugin's) runs the compiler's `finishMake` taps on
its own compilation.

| hook (stage)                 | where                    | what Start does                                                                                                           |
| ---------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `run` (1)                    | production run           | `beginRun`, after Rsbuild's own tap (which awaits `onBeforeBuild`): the run's routes generated once for all compilers     |
| `watchRun`                   | watch compilation        | the listed paths' facts marked stale (`fileEvents`); the route generator runs with the compiler's file events             |
| `make`                       | every compilation        | missing-file facts read again (`forgetMisses`)                                                                            |
| `compilation`                | every one, a child's too | modules compiled and the dev report queue start empty; for a child: restored modules indexed at `finishModules`           |
| `thisCompilation`            | the compiler's own       | the generated-module index; the warnings of this compilation begin (`beginWarnings`)                                      |
| `finishMake` (−30)           | client                   | the client route tree built again when built from another tree than the one served now (rule 3)                           |
| `finishMake` (−20)           | each compiler            | the record check ("Development invalidation"), restored modules' import-protection records replayed, the registry derived |
| `finishMake` (−10)           | each, children too       | the closure ("Server functions")                                                                                          |
| `finishMake` (0)             | server, RSC              | the RSC plugin's client handoff (not Start's)                                                                             |
| `finishMake` (10)            | server                   | `manifest-rebuild.ts`: the manifest built again when built from another manifest than the one written last                |
| `finishMake` (`0x7fffffff`)  | each, children too       | the closure again: what a plugin added since (a provide-shared module); the compilation's modules are final after it      |
| `finishModules`              | every compilation        | rule 4's warnings added; development: import protection's reports printed; the late-pass file-type check                  |
| `seal` (−1000)               | a child's compilation    | Start's located errors moved to the owner's compilation (`moveToOwner`), before other plugins' taps                       |
| `processAssets` (additional) | build                    | the edge modules the chunk graph holds: `onViolation` once per surviving import, reports published                        |
| `processAssets` (optimize)   | build                    | custom server function ids patched, before minification                                                                   |
| `processAssets` (report)     | client build             | the HTTP-callable functions published (`publishClientOutput`)                                                             |
| `done` (−1000)               | each compiler            | `finishWarnings`, before Rsbuild formats the report                                                                       |
| `afterDone`                  | each compiler            | a registry change published after the check asks the idle compiler for a compilation; a production build releases the env |

No reset is keyed on a compiler's `watchRun`: a `build --watch` rebuild of the server alone reports what applies.

## One compile per module

The loader runs for every JavaScript/TypeScript id of an environment, derived ids included (`?tsr-split=`,
`?tss-hydrate=`, `?tss-serverfn-split`, `?tss-serverfn-handler`): each id compiles from the text Rspack hands it, and
derived ids hit the plan of their file at the same revision. The planners run in the core's fixed order; RSC CSS runs
in the `rsc` environment, the router planner in every other one (route HMR in the development client). The loader
composes its source map with the input map, names the absolute file as the map source, writes the module's record
(rule 1), and fails the module on an error diagnostic.

A module depends on no file but its own, the paths its resolutions missed and the manifests they read (Rspack builds it
again for a change of those only): the record check decides which modules a change of what they read makes stale. The
analysis resolves through the resolver a loader's `getResolve()` gives, asked outside the loader (whose resolve context
records every file it looks at as a dependency), with a resolve context of the session's own when the compiler checks
records: its account becomes the readers' dependencies and records.

Dependency modules under `node_modules` that import protection does not check are passed through without a parse when
their text names nothing the planners recognise (`compiler/scope.ts`, the rule the Vite host shares).

## Compile environments and layers

A Start plan belongs to a compile environment: its key names the state (plans, import protection's edges, shared
modules and records,
registry snapshots, edge keys, the configuration digest), its type is the Rsbuild environment's, and one host compiler
builds its modules (its resolver, input file system, virtual files, watcher and record check: `CompilerState`).

- Each Rsbuild environment is one: `client` and `ssr`; without RSC the `ssr` environment is the server-function
  provider.
- With RSC the server compiler builds a second one, `rsc`: the modules of the `react-server-components` layer, where
  server components render and which provides the server functions (their provider modules are the
  `?tss-serverfn-split` provider outputs of their files, placed in the layer by the resource-query rule, with the
  `react-server` conditions and the `'use server-entry'` directive). No router planner runs there (its route modules
  stay unsplit, as in Vite's provider environment); its modules resolve with the layer's rule options. Reports and
  import protection's callbacks name it `rsc` (`info.env`, `envType: 'server'`), as on Vite.
- A module of the `server-side-rendering` layer, or of none, is the `ssr` environment's; any other layer (a user's
  rule) is an environment of its own (`<compiler>:<layer>`), which resolves with the compiler's base options and which
  reports name after its compiler. Its key names it, so a persisted edge-module request of a restored importer finds it
  before any module of the layer was seen (`envOfKey`).
- An import-protection edge module belongs to the environment its id names, whatever layer a user's rule puts the file
  in (`envOfModule`).

A file both layers compile is a module of each environment, with its own plan, record, import-protection records and
registry snapshot: every operation of the host groups modules by environment before it deduplicates by resource.

Import protection reads one graph per compilation (`rspackNodeGraph`, built on its first read): a node is a module of
one environment, and its importers are nodes of their own environments (an SSR-layer module importing the RSC layer's
server-fn module), so a walk goes on through the module it reached, and an entry is an entry of its environment only.
An entry is a module a connection with no origin module arrives at (config and named entries, an unnamed `EntryPlugin`,
`addInclude`, a child compilation's entry); a module with no importer and no such connection is not in the app.
Rspack's RSC plugin adds the SSR-layer module of a `'use client'` file a server component imports, with no importer of
its own: SSR judges that file by itself.

## Server functions

**Settlement.** The registry is derived from the records of the modules the compilation holds, built now or restored,
and of its child compilations, at `finishMake` stage −20 (rule 2). At stage −10 the host closes the compilation, and
again at the last stage, in rounds until one builds nothing (`close`). Each round: the registry is derived again when a
loader ran since; the resolver module is built again when its content differs from the content it was built from
(`server-fn-resolver-rebuild.ts`; a rebuild brings the provider modules it reaches, which may declare more functions);
then import protection forgets the records of what the compilation no longer holds (`hold`). The loop ends when the
resolver's content is current. No count bounds it: a resolver content the closure has seen before (its two runs share
one history) ends it, naming the functions that differ: a build fails, a dev server warns (the next edit starts a new
closure), our test runs throw.

**Layout.** The resolver is a manifest importing each entry's provider module; production builds whose SSR environment
is the provider list only client-referenced functions (the client compiles first: `MultiCompiler.setDependencies`).
Which module that is, by file (`ProviderModule`, `planners/start-env.ts`):

| file                                         | provider module                                               |
| -------------------------------------------- | ------------------------------------------------------------- |
| compiled by the late pass (no JavaScript id) | the file itself, which exports its wrappers in place          |
| with RSC (a separate provider environment)   | its `?tss-serverfn-split` provider output, in the `rsc` layer |
| otherwise (SSR provides)                     | its `?tss-serverfn-handler` handler module (the lazy module)  |

The lazy module re-exports each server function's `createServerRpc` wrapper and is loaded once, on the first call
(direct or through the resolver). The module keeps a server function's chain only when its own remaining code names
it; otherwise the lazy module holds the chain. Handlers move into the lazy module, and what only they read loads then,
except a declaration of this module (not an import, not a plain function) whose evaluation reads, by name, a
declaration the module keeps: it stays and runs at load. What the module keeps is imported back (one instance). A
handler that assigns a binding the module keeps, and the handlers of a module that awaits at its top level, stay in
place. A split route chunk's copy of a server function is a caller: the chain with its middleware and without its
validator, `createSsrRpc(id)` as its handler, calling the one instance through the resolver.

**Ids and the HTTP gate.** Custom ids (`generateFunctionId`) are placeholders in the outputs, allocated per rank
(client first) and patched at `processAssets` before minification. Only functions whose client call survives in the
emitted client bundle are HTTP-callable in production: the client build's publication
(`StartCompilerSession.publishClientOutput`, on the emitted JS) lists the functions whose default id, or gate token
(`gateToken`, which the client stub passes and the runtime stores on the RPC), is in the minified code. The resolver
prints its gate from it. An RSC build's first resolver precedes the client, and the server's last closure builds it
again from the publication (on Vite the provider builds once, before the client: the caller environment fails the
build for a function the publication calls that the provider's resolver did not list, `callableNotProvided`). What that
last run builds comes after the RSC plugin's client handoff: a client component only a server fn it builds renders is
missing from the client manifest Rspack delivers, and the build does not say so (KNOWN-BUGS, the nested chain;
rspack#16786).

## Import protection

Edges are judged in the plan (per output, with the raw specifier the user wrote; file and marker rules on the resolved
target), a request with inline loaders also as the module it loads (`!!raw-loader!./x.ts` loads `./x.ts`). Rsbuild's
`source.transformImport` is not predicted: the module SWC's rewrite loads is judged by its own compile, as any import
the compiler does not read. A violation substitutes the specifier with a
per-edge module: the shipped `EDGE_STUB` file (under a `package.json` that declares no `sideEffects`) with the edge's
content as its query, which the loader's `edge` pass builds (the mock runtime is the same file with its environment as
the query).

- In development a violation is pending until Rspack builds its edge module, which it does only for an import the
  importer kept after SWC: the loader's `edge` pass asks `allowImport` (also in builds, when one is configured) and
  confirms it. Reports are printed at `finishModules`, when the module graph knows the importer's trace. An edge
  `allowImport` allows is a transparent re-export from the start.
- At `finishMake` the records of modules restored from the persistent cache are replayed; a module another session
  judged is built again, and every edge module and runtime it restored, so `allowImport` answers in this session.
- A denied file's module that no import vouched for is an import-protection **shared module** (SPEC J6.6; not a route
  file's `?tsr-split=shared` module): reached by an import the compiler does not read (a pattern import, another
  plugin's, an uncompiled importer's, the RSC client-reference handoff). A loader names no importer, so it is built as
  its mock, and it is the file's own violation, with its trace. In development it is reported at
  `finishModules` from the graph (`reportShared`; under `behavior: 'error'` the compilation fails); its compile reports
  nothing.
- A module's records (edges, violations) are written by its compile, a cached plan's as a fresh one's, and forgotten
  once the compilation no longer holds it (a child's, with its compiler).
- In builds the mock is what the build reads: at `processAssets` the host reads which edge modules the chunk graph
  holds, tells `onViolation` once per surviving import and publishes the reports. Every compilation reports from its
  own graph: a module the app and a worker both hold is reported by each, as one the client and SSR hold.
- A child compiler is served edge modules and mocks as its compiler is, with state of its own (rule 1). Its warnings go
  to its owner's compilation (rule 4); Start's errors of a child (the loader's located failures, a late file-type
  check's, a dev import-protection shared module's) move there at the child's `seal`, and a build's surviving mocks at
  its `processAssets` (`moveToOwner`): the child keeps one error that names the files, so its plugin sees it fail and
  whatever the plugin hands over repeats no located error. A child that ends before it emits reports nothing.

## Development invalidation

One rule, the core's webpack-family record check ([README](../../../router-utils/src/compiler/README.md) "Hosts",
`hosts/records.ts`, which the router plugin's webpack-family host uses too): a module's record is its plan's read list;
the bundler says which paths changed (`modifiedFiles`, `removedFiles`); the entries about those paths are asked again,
and a module whose list holds another answer is built again. On this host:

- At `watchRun` each compiler marks what the caches read of its listed paths stale (another compiler's list of the same
  change repeats it harmlessly).
- At `finishMake` (−20, after the client route tree's rebuild) one pass asks the entries of the listed paths and the
  failed resolutions, and builds again in place each held module whose list holds another answer
  (`rebuildModulesWhere`), in the compilation of the event.
- With a persistent cache each list is also kept in `buildInfo` (a found resolution is its file, with the real file and
  linked paths it leads to where they differ); a dev server or build started again on the cache reads back the lists
  of the restored modules at each compiler's first `finishMake`.
- Under RSC, Rspack's coordinator lists the server compilation's changed files for the client compilation it starts.
- A route-registry change (the generator published new route ids) has each compiler build the modules of the files
  concerned again at its next check (under RSC the server's, which starts the client's); the session listens once for
  all its compilers.
- The generator runs once before a production build and before each watch compilation, with the compiler's file events
  (and its own watcher for files outside the bundle); the client compiler builds its tree module again at `finishMake`
  (−30) when the client's pruned route set changed without the tree file changing (rule 3). A child compiler (a worker)
  builds a tree module of its own, which says nothing of the client's.
