# Compiler core (`@tanstack/router-utils/compiler`)

The shared compiler behind route code splitting and route HMR (`@tanstack/router-plugin`) and every TanStack Start
transform (`@tanstack/start-plugin-core`: server functions, environment separation, `<Hydrate>`, RSC CSS, import
protection). It is built on [SWC Next](https://github.com/swc-project/swc-next) (parser + semantic model), which only
[`../parser.ts`](../parser.ts) imports. The route generator (`@tanstack/router-generator`) uses that parser directly
and does not go through this core.

This file is the map: the model, the rules each subsystem keeps, and where each lives. Leaf rules live in the module
that implements them (each module's header comment). The contract the compilers must satisfy is the oracle's
[SPEC](../../../compiler-test-utils/oracle/SPEC.md); the toy planners and the in-memory host in
[`tests/helpers.ts`](../../tests/helpers.ts) show every interface below in use.

Route splitting reproduces the outcome of **the Babel splitter**, the router plugin's route splitter before this
rewrite: apps' chunk names and their code's run order depend on it. Where a rule below names it, the rule exists for
that compatibility alone.

## The model

**One analysis per (environment, module, input text), one plan, many outputs.** A compile parses its module once with
the parser's semantic model. Every job is a _planner_ that reads that analysis and adds to one shared plan; no job re-parses,
re-prints or reads another job's output. The plan yields:

- the **env module** (the code returned for the requested id);
- every **derived output** of the same source in that env: split chunks (`?tsr-split=…`), the shared module
  (`?tsr-split=shared`), Hydrate chunks (`?tss-hydrate=…`), server-function provider outputs
  (`?tss-serverfn-split`) and handler modules (`?tss-serverfn-handler`);
- **facts**: surviving import edges (import protection), server-function registry entries, diagnostics, file
  dependencies, per-planner data.

Any id of a file may arrive first: a derived id computes (or reuses) the plan of its file at the same revision and
emits its own output. Nothing depends on transform order. Other files are read through summaries of their raw text, a
separate parse ("Values and summaries").

### Terms

- **Root**: what a planner says an output must hold (`addRoot`: a unit, or a generated unit); placement adds what the
  roots read.
- **Home**: the one output where a declaration lives; every other output of the file that reads it imports it from
  there. A generated unit's home is `auto` (placement decides), an output, or `env-readers` (below).
- **Glue**: the imports and exports placement generates between the outputs of one file (each imports another by the
  file's own path with its query, `sameFileSpecifier`).
- **Claim**: a generated unit owning a region; the owner renders the region's text, a placeholder stands where it was.
- **Fallback**: a root placement refuses to move (an output would assign a binding it imports); its planner keeps it in
  place on the next planning round.
- **Provider**, three senses. The _provider environment_ runs server-function handlers (SSR, or with RSC the `rsc`
  environment). An entry's _provider module_ is the module its RPC wrapper is exported from (`ProviderModule`: the
  handler module, the RSC provider output, or the defining file itself under the late pass). A _provider output_ is the
  `?tss-serverfn-split` derived output: the module as the separate RSC provider environment compiles it.
- **The late pass**: Start's second compile, after the framework plugins (a `post` pass), of modules that reach the
  bundler as JavaScript through another plugin (`.vue`, `.mdx`): import protection, and server functions compiled in
  place. Its plans have a config key of their own.
- **The self-checks**: the compiler's internal asserts and output verification, behind one switch
  (`TSR_COMPILER_VERIFY=1`, "Debugging knobs").
- **The shared module** of a route file: the `?tsr-split=shared` output holding the names two split groups read.
  Import protection's "shared module" (a denied file no import vouched for) is another thing, named in full there.

### A route file, end to end

```tsx
// src/routes/posts.tsx
import { db } from '../db'
const getPosts = createServerFn().handler(() => db.posts())
export const Route = createFileRoute('/posts')({
  loader: () => getPosts(),
  component: Posts,
})
function Posts() {
  const posts = Route.useLoaderData()
  /* … */
}
```

In the client environment, phase A parses the file and each planner's `gate` passes; phase B runs the planners in
order on one plan:

- `start-env` replaces the `.handler(…)` call with a client stub (`createClientServerFn(id, chain)`). The handler's
  text is gone from every client output, so the removal rule takes `db`'s import specifier, which only it read.
- `router` claims the `component` value (the default groupings split `component`, `errorComponent` and
  `notFoundComponent`; `loader` stays): a generated unit homed in `?tsr-split=component` renders it, and a placeholder
  calling `lazyRouteComponent` with that chunk's import stands at the option. `Posts`, read only from the claimed text,
  leaves the route module and the chunk copies it; `Posts` reads `Route`, which the route module keeps, so the chunk
  imports it back (glue).
- `import-edges` lists each output's imports for import protection.

Placement decides each output's contents and glue, and freeze writes one recipe per output. The bundler asks for
`posts.tsx`, then for `posts.tsx?tsr-split=component` when it reaches the import the placeholder wrote: that request
hits the same plan and emits its own output. In the SSR environment (the provider, without RSC), `start-env` keeps the
chain, which the loader names, and moves the handler into the file's handler module (`?tss-serverfn-handler`), with
`db`'s import. The route module keeps the function's `createServerRpc` wrapper and passes `.handler(…)` the wrapper and
a loader that imports the handler module; the handler module re-exports the wrapper (glue) and the server-function
resolver imports it from there, so the handler loads on the first call either way. The router splits there too. The facts carry the function's registry entry,
which the host records (Vite: when it keeps the answer; Rsbuild: on the module, "The four rules" in
[COMPILER_ARCHITECTURE.md](../../../start-plugin-core/src/rsbuild/COMPILER_ARCHITECTURE.md)).

## Pipeline (`pipeline.ts` `settleModule`)

| phase | what                                                                                                                                                                                                                                                                                                        |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | identify (canonical id = host id minus compiler-owned query keys), plan memo lookup, parse, Tier 0 analysis (imports/exports/edges/markers), each planner's `gate`, async `prefetch` (resolutions, other files' parts; may withdraw the planner)                                                            |
| B     | synchronous `plan` of every planner in order on an `AnalysisPlan`, `resolve()` (claims, clusters, roots, homes, glue, the removal), `freeze()` (`freeze.ts`) into a plain-data `EmitPlan`, beside the per-output edges the policies read (`edges.ts`, one builder for both tiers; not cached with the plan) |
| C     | per-output edge `policy` (import protection substitutes specifiers), publication to the plan memo                                                                                                                                                                                                           |
| D     | emission of the requested output, on demand                                                                                                                                                                                                                                                                 |

Tier 1 (units, symbols, classified references) is built only when a planner needs it. A compile publishes its plan only
while its text is its key's latest (a newer request, the file's removal: the plan answers its own requests) and, on a
Vite dev server, while it owns its key's reader rows (a later compile of the key began). A request
settles on the module untouched or compiled (a derived id of an untouched module is the empty module) and its host
acts on it while the request is open (`settleModule(input, host, caches, use)`; `compileModule` is its output). A host
writes shared state (Start's server-function registry, import protection's records) only for an answer its bundler
keeps: on a Vite dev server, one whose module Vite has not invalidated since the hook began; a build, Vite's bundled
client and the webpack family keep every result (each runs a module's hooks before it delivers the next event that
could overtake them). A revision is newer by its request's arrival, noted once: a request that waits (a compile it
shares) and then compiles never takes back the latest revision from one that arrived meanwhile. Requests of one text
share one compile: a request (any id of the file) arriving while that text compiles waits for it and emits its own
output from the result.

## Units, regions, edits

- **Units** (`units.ts`): the top level split into the smallest things placement reasons about: one import specifier,
  one declarator, one function/class/enum/namespace (merged declarations together), one export specifier, every other
  statement. **Regions** are ranges planned as one thing: every unit, and the sub-regions planners register (route
  option values, Hydrate children, nested server-fn chains). A sub-region nests in one unit (at most on exactly its
  range); one holding statements is a conflict as it is registered.
- **Text and place** (`rewrite.ts`): every range a planner addresses has two answers per output: its **text** (what it
  reads as wherever it renders) and its **place** (what stands where it is written). A planner edits text through four
  typed edits (`PlanContext`), each naming nodes: `erase` (items out of their list in every output, or a call link
  `.m(…)` in some outputs), `replace` (a node's text in every output), `append` (generated text beside an item, at its
  place) and `replaceExpression` (a factory call replaced by the expression it keeps or by generated text, in the form
  its parent's slot needs: `PlanContext.replaceExpression`). An edit's body names source text only as slices of the
  node it rewrites, next to structured text with symbol references (`SymRef`), glue specifiers and context-aware
  reference rewrites. Planners have no range edit; the core's own edits (removal, reference renames, the import
  attributes keyword) take ranges.
- **Placeholders and claims**: `placeholder` puts generated text at a range's place in some outputs; the range's text
  then renders nowhere there. A generated unit can `claim` a region: the owner renders the region's text whole
  (`{ k: 'region' }`, its only way to name source text), wherever the owner is placed, and the claim's placeholder
  stands at its place, in the outputs of the claim's scope (a scope is all outputs, a list, all but a list, or
  `{ kinds }`: every output of the given kinds, e.g. every split chunk). An erasure enclosing the occurrence kills the
  claim and its owner, unless other generated code reads the owner (the provider's hoisted server fn its RPC wrapper
  calls): then only the placeholder goes. In an output outside the claim's scope the region's text is the text around
  it. Text and place never conflict: a handler that is itself an env-only call has its stub as its place and its
  compiled call as its text. Two edits, or two placeholders (a claim's included), on one range in one output conflict.
  A route option written as a method claims its function; an edit of the property writes the key before the
  placeholder.
- **An `env-readers` home**: placement copies the generated unit into every derived output importing a binding of the
  env module other than the ones it names, once inclusion is decided (route HMR registers the chunks reading what the
  route module keeps); such a unit declares nothing, owns no claim and reads only its own imports.
- **One region tree per plan** (`RegionTable`): every region and the range of every edit, placeholder and claim,
  shared by every output, so two ranges nest or are disjoint whatever outputs they apply in; a partial overlap is a
  conflict as it is registered. **One walk per output** (`OutputView.walk`) is the only way source text enters an
  output: the renderer (`freeze.ts`), placement's reads (`reads.ts`) and the erased parts are its visitors. A slice
  that cuts a node rewritten in that output fails the compile in every mode.
- **Outputs are put together from pieces** (`freeze.ts`): a derived output is its header, glue imports, the statements
  it includes and its generated units in order, export glue; the env module is the walk's text between the statements
  placement rewrites, with the generated units at their anchors and the glue. A planner's node that a piece's position
  cuts fails the compile, as a cutting slice does.
- **Generated code declares its reads** (`SymRef`s); nothing is re-parsed to find them. Names come from one allocator
  per file over every name in every scope (`names.ts`), so a name means the same thing in every output. Glue export
  names avoid the module's export names (`tsr$x` in a module with `export * from …`); a planner can name a binding's
  glue export ahead (`glueExportName`).
- **The server-code check** (`server-code.ts`) is a safety net beside the planners, removable in one deletion: after
  freeze, no output of a client compile may hold text a planner's recognition calls server-only, whatever the planner
  did with it. A hit fails the module. Its header says what it cannot see and how to remove it.

## Placement (`placement.ts`)

Every plan is placed by one `computePlacement`; the module header states each output's rule in full. A plan a planner
marks as a route file (`PlanContext.setRouteModule`, the router planner's split part) is placed as the Babel splitter
places it, judged by outcome: wherever its output runs, ours runs the same way (one instance where it has one, code
runs again in a chunk only where its chunk runs it again, never a declaration already unused). Every other plan
(server-fn handler modules, the RSC provider output, erasure only, `<Hydrate>` chunks) follows the same rules, with no
name a chunk imports and none shared. Placement reads names, references and assignments only, never what code does:
the **clusters** (`clusters.ts`: units declaring one symbol together, a claimed region with its owner), the **write
table** (every assignment of a module binding) and the **reads** (`reads.ts`: what the walk of a cluster's text in an
output renders).

The rules, per output:

- **The env module** loses only what the split made unused (the removal rule, below): a declaration or import specifier
  the source used from text the module no longer holds goes with its initialiser when nothing that stays reads it by
  value. Top-level statements, exports and code already unused stay. In a route module splitting never removes a
  class, enum or namespace declaration, and keeps what it reads (the Babel splitter's removal rule never removes one);
  only erasure does: when text the module erases, or another planner's output claims, reads it by value, or erased text
  names it in a type, and no split chunk reads it by value.
- **A split chunk** takes what its option's value reads, transitively. What the env module also keeps it imports from
  there when the Babel splitter does (`RouteModule.imported`: the route binding, `export const|let|var`) and copies
  otherwise, with every top-level statement, class, enum and namespace whose names reach what it copies, and every
  declaration nothing else in the source reads by value whose names reach it, transitively. An export is a reference,
  as is a read by another output's text (a server fn handler's); its own text and a type are none. A copy drops only
  the `export` (`default`) keywords (comments and annotations stay with it); `export default <expression>` renders as
  `void (<expression>)`; a binding a statement declares (`if (…) { var x }`) is imported. A dead store (an expression statement only
  assigning names nothing reads by value: `let b = a; b = log()`) is not copied, as the Babel splitter's chunk drops it.
- **The shared module** holds the names the Babel splitter shares (`RouteModule.shared`: two option groups read them,
  a staying option counting as one) and nothing else: the env module and the chunks import them, the env module
  re-exports the exported ones. A name code outside the set assigns, or one reading a declaration outside the set,
  leaves the set and is placed like any other.
- A planner renders its own text in split chunks with a `{ kinds }` scope (Start: a split chunk's copy of a server fn
  is a caller, its handler `createSsrRpc(id)` and its validator gone).
- **A `<Hydrate>` chunk** copies every declaration its children reach, by binding and transitively, and no top-level
  statement. It imports only what cannot be a copy (`OutputDecl.imported`, the route binding, a name a statement
  declares, what another module of the file holds). It is no home: two chunks reaching one helper each copy it.
- **The server-fn handler module** imports what the env module keeps (one instance) and takes what it alone needs. A
  declaration it reaches stays in the env module when evaluating it reads, by name and transitively, a declaration of
  this module the env module keeps, or the shared module it imports from holds (`const snapshot = cfg.url; set(cfg)`,
  with `cfg` declared here): it runs at load, as in the source, once: what the env module keeps only for this (and
  that is not exactly a function) a split chunk imports rather than copies. Only the source's declarations with a runtime value
  count; an import never pins. A declaration that is exactly a function (in parentheses or a TypeScript wrapper too)
  moves. A **provider output** copies what it reaches.
- **Code already unused**: an import nothing in the source references (a bare `import './polyfill'` included) moves to
  the shared module when the env module imports it (statically, first), in source order with the shared module's own
  imports, so it runs at the same point, once; a CSS import keeps its cascade position. Otherwise it stays in the env
  module. Chunks and Start's derived outputs load after the env module has run (a handler module through its defining
  module's memoised loader) and get none. Only imports the source wrote count, not a planner's generated ones. A
  declaration nothing references stays in the env module only: a copy would run its initialiser again. React's classic
  JSX runtime is not supported with splitting: a chunk holding JSX has `React` only when its code reads it.
- **A fixed home says where, not whether**: the owner of a claim whose output no longer keeps the claim (`hasClaim`: an
  erasure removed its occurrence) is unused, whatever home its planner gave it.
- **One fallback, on the outcome**: a derived output that would assign a binding homed in another module of the file,
  or its copy of a binding another output holds without the assigning code (two split chunks copying a `let` one of
  them assigns), does not take the root bringing that code (`Placement.fallbacks`, `shared-writer`); its planner keeps
  the root in place. An output holding the assigning code too (a helper both call) writes its own copy.

## Removal (`removal/`, `declarations.ts`)

One algorithm at every level (SPEC G16): a definition the source used from text an output no longer holds leaves that
output when nothing that stays reads it by value. Placement runs it once per plan, before it reads the tree.
`declarations.ts` is the one table of what a declaration is (its spaces: value, type, namespace; whether it runs);
`removal/index.ts` names the four parts (`closure`, `build`, `mark`, `render`) and their order.

- **By provenance**: only what is reached from removed text can leave (`closure.ts`). Code the source never used from
  removed text stays as written. A statement is never removed, at any level; removal takes only definitions. Type
  units stay in the env module as written, and go into a derived output only when a planner roots one there (route HMR
  copies a type statement holding a `@refresh` comment) or when they declare a value: an ambient `declare enum` or
  `declare const` is copied, since the host's TypeScript transform may inline its members.
- **Types never keep a value**: every type position in code that stays is erased text where it stands, and what it
  names was used by the source; an import named in a type stays the host's to drop (`verbatimModuleSyntax`). Type
  export syntax and exported erased declarations are removed text in every module. The pass does not run in a module
  with decorators or with a `React` of its own: types keep what they name there. A route module keeps a class, enum or
  namespace only types name; a value only types name leaves with its initialiser, in every environment. The rules, and
  the reference spaces they rely on, are in `closure.ts` and `declarations.ts`.
- **What a removed definition takes**: its own evaluation, and nothing else. A pattern that stays drops its dead
  positions, what cannot leave is emptied (`{}`, holes), and a plain parameter keeps its place. References are static
  only: an `eval` reads nothing. Each definition gives up its text by its grammar slot (`build.ts` `Slot`,
  `render.ts`).
- **Views**: the mark runs on the edits addressed to every output, and again on the env module's alone when its view
  differs: what only the env module's erasures orphan stays in the outputs that still render the readers.
- **Planning rounds**: a fallback (`ctx.fallbackAt(range)` on the next round) makes `compileModule` re-run the planners
  with that region kept in place, until no new region is reported. Every round keeps one more region, so the rounds end
  within the module's region count; past it is a compiler bug (an `internal-invariant`).

## Emit and source maps (`emit.ts`, `output-builder.ts`)

Each output is a flat recipe of original slices and generated text, rendered by our `OutputBuilder` straight into a v3
source map. User code is never re-printed: comments, escapes and directives survive, and segments start at every word
and punctuator of copied text, so positions in every output map to the user's line:column. Hosts compose the map with
the bundler's input map. The map names the file without its text (`sourcesContent`): Vite reads it, Rollup and
Rolldown take the module's code, and the webpack-family hosts put it in the module map in production and in the
emitted map files in development, where the module map carries a token the emitted maps swap for the text
(`hosts/emitted-maps.ts`). A map's `sources` is the file's path, without the
compiler's query (the Vite hosts compose `sourcemapPathTransform` with `withOwnSourcesNamedByFile`).

Text never needs reading to be separated:

- **Header** (`header.ts`): the hashbang, the comments before the first statement and the directive prologue are one
  block, copied first into every output, less the directives a derived output's planner drops. A JSX pragma there is
  copied as written, and the host's JSX transform decides whether it is in effect.
- **Comments**: an item (`units.ts`, `itemStart`) is its statement from the first comment before it that leads its
  line; a comment after a statement on its line stays there; an annotation (`@__PURE__`, `@__NO_SIDE_EFFECTS__`)
  directly before a statement is the statement's. A file comment (a license, a JSX pragma) stays in the env module
  where it stands; a JSX pragma comment between statements also goes into every derived module. Between the
  declarators of a list, the env module keeps the comments when the list leaves, and a list joined anew keeps them
  after its declarators.
- **Seams** (`SEAM`, `\n0;\n`): a statement the env module removes renders as one, and every other piece of an output
  starts with one. Never the empty statement: a comment keeps its neighbours, and a seam ends a directive prologue.

## Values and summaries (`values.ts`, `summary.ts`, `resolve.ts`, `facts.ts`)

- Recognition is by binding identity, never by name: an abstract value domain over bindings (factory, builder with
  links, isomorphic fn, namespace, function returns, unknown, plus symbolic `importRef`/`member`/`call` terms) with a
  pluggable `RecognizerTable` (Start supplies its kinds; the core ships none).
- Across modules, **summaries**: the export table and the abstract values of exports, computed from the module's _raw_
  text (filesystem read or exact-id virtual load, never the bundler's transform pipeline), environment-independent,
  holding no AST. `ExportResolver` follows re-export chains over summaries. Known TanStack packages are recognised by
  specifier and never resolved. A compiled module is usually parsed twice, once for its raw facts and once for its
  compile; a transform's parse is never reused as a summary. The one import answered without a read is a route file's
  `Route` when the route registry says the router package's constructor made it
  (`RouteRegistry.lookup().routerConstructor`, recorded as a `route-registry` dependency), so the route tree's imports
  read no route file.
- `RawFactsCache` retains, per canonical id, the facts of its last read (no revision: an event marks them stale), and serves summaries and
  import-protection _target facts_ from it (`facts.ts` states its invalidation contract).
- **Parts.** A planner reaches another file only through its context's reads (`FileParts`, an `ExportResolver` lookup,
  `resolve`), never the raw facts. Each read returns one part of the file and records its key: the **marker**,
  **readable** (whether it has a summary), the **shape** (`export *` list, ES module, `'use client'`), its **names** and
  an **entry** per export (`exportKeyOf`: kind, binding and value, sites stripped). No part holds a file's imports (only
  the Vite handler reach reads them, a fold per build) or a position inside a value: a body edit changes no part; an
  export added or removed changes its entry and the names.

## Caches and freshness (`cache.ts`, `host.ts`, `readers.ts`)

- `PlanCache`, the plan memo: one plan per (env, canonical id, config key) at the key's latest text, shared by the
  module's own and derived requests, and never validated.
- **What a plan read** is its read list (`ReadList`, then `EmitPlan.dependencies`): each answer a compile was given,
  once (one answer per fact for the whole compile): its resolutions, failed ones included, the parts read of each file,
  and the route registry digests it read.
- **A reader is recompiled only when an answer it was given changes.** Finding the readers is the host's part, and so
  is dropping their plans:
  - **A Vite dev server** keeps a reader map (`readers.ts`, whose header states its rules): each read notes its reader
    first, and reads a file's part as the file is then (the compile keeps no answer of a file's facts across its reads:
    a part noted after an event would publish the old one unwatched); a file event (`hotUpdate`, or `watchChange` where Vite calls none) compares the parts that have readers
    once for every environment and every module at the file's path (`dep.ts`, `dep.ts?x`), and a reader whose part
    changed loses its plan and is queued for its environment, whose hook invalidates it (`take`). Every event asks
    again, in one pass (`ReadCheck`), the resolutions it may move: failed ones, ones that found a file added or
    removed, ones a new file of their name may take, externals after a `package.json` or `tsconfig` change; a file's
    change asks none of its own importers. A removal drops the file's own rows and plans and evicts its readers. The
    route registry is a file of the map (its parts: its entries by path, `digestFor`), each publication its event. A
    compile across a file event (each may move a resolution: a change may be a removal and a re-creation reported as
    one) runs again before it returns (`epoch`), while it is its key's compile in flight; a request whose text a newer
    one superseded while it waited compiles for itself, without taking the key's rows.
  - **The webpack family** checks its modules' records ("Hosts"). Start's Rsbuild host also drops every plan at a file
    event: Rspack rebuilds a reader of its own, and the same text would take its plan.
  - **A Vite watch build** drops an environment's plans at each rebuild's `buildStart` (`rebuildStarts`): Rolldown
    runs every `load` and `transform` again (`start-build-watch.test.ts` fails if a rebuild stops doing so).
- **Virtual modules** (`isVirtualId`) have one raw-facts entry per environment (each environment's bundler loads the
  id itself), and no file event names one: a Vite dev host evicts the readers of each virtual module its hot update
  lists (without HMR: each environment's virtual importers of the event's file; a bundled environment, which has no
  module graph, every virtual module it read), and a Vite watch rebuild expires the ones it read.
- **Raw facts** change only through `markStale`, `forget`, `retain`, `expireVirtual` and `releaseVirtual`. A read of a
  module that held text and finds it empty reads it again for a moment (an in-place save reported between truncation
  and write). A removal is told to the session (`createCompilerCaches`' `removed`).
- `releaseEnvironment(caches, env)` ends an environment's lifetime: a production build releases its plans as soon as
  that environment's build is finished. Raw facts are shared by the environments and stay, but for its virtual modules.
- An environment has one resolver (Rsbuild's RSC layer, which resolves with `react-server`, is an environment of its
  own), and resolutions are asked again with each plan's own environment's resolver.
- Not cached: resolutions across compiles (a barrel's re-exports are asked once per importing module; the bundler's
  resolver keeps its own cache) and emitted outputs (emission
  from a frozen recipe costs microseconds).
- Invariants: no parser object is reachable from any cache (measured by `benchmarks/compiler-perf`'s `memory` and `leak`
  scenarios); every cache is bounded by the live module set; derived outputs are pure functions of (env, source,
  config, summaries).

## Hosts

| host                     | where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Router, Vite             | `router-plugin/src/hosts/vite.ts` (+ `session.ts`): native plugin, hook filters (no module of `node_modules`), `load` for derived ids, `hotUpdate` invalidation                                                                                                                                                                                                                                                                                                                                                |
| Router, Rspack / webpack | `router-plugin/src/hosts/webpack.ts`, `loader.ts`: the plugin's own loader on every JS module outside `node_modules` (compiles route modules, composes input maps, `addDependency`, records what each compile read); the record check at `finishMake` (`ModuleRecords`)                                                                                                                                                                                                                                        |
| Router, esbuild          | `router-plugin/src/esbuild.ts`: generator only; `autoCodeSplitting` throws                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Start, Vite              | `start-plugin-core/src/vite/compiler-plugin.ts` (+ `compiler-state.ts`, `invalidation.ts`, `late-pass-plugin.ts`, `server-fn-plugins.ts`, `handler-reach.ts`, `planning.ts`, `bundled-dev.ts`) over the Start session (`compiler/session.ts`, both Start hosts): Start planners and the router planner in one compile per module and env; the client build the server embeds is one record of the run (`ClientBuildRecord`), and a watch build's server watches a sentinel the client rewrites when it differs |
| Start, Rsbuild           | `start-plugin-core/src/rsbuild/` ([COMPILER_ARCHITECTURE.md](../../../start-plugin-core/src/rsbuild/COMPILER_ARCHITECTURE.md)): Rspack loaders per compile environment (an Rspack layer is one), facts in `buildInfo` replayed for the persistent cache                                                                                                                                                                                                                                                        |

The bundler-shaped helpers the hosts share (a Vite build's last pass, derived ids' `load`, module-graph invalidation, a
webpack-family loader's map and module id, the webpack-family record check, emitted maps' text, the key of a persistent
cache, a loader's diagnostics at their positions) live in `hosts/`, exported apart from the core model, which uses none
of them.

**The webpack family's freshness** (`hosts/records.ts`, whose header states it) is one rule: a module's record is its
plan's read list (`CompileOutput.reads`); the bundler says which paths changed; the entries about those paths are asked
again (`ReadCheck`), and a module whose list holds another answer is rebuilt (`rebuildModulesWhere`, at `finishMake`),
its plan dropped. A path that would newly take a resolution is the bundler's own dependency of each reader: the host's
resolver says what it looked at (`seen`, which the core never reads), and the host forwards each resolution's missed
paths to the readers of its plan (`addMissingDependency`; its manifests: `addDependency`). A failed resolution is asked
again at every compilation (Rspack's resolver reports nothing to depend on for it). A resolution that found a file may
be asked without the resolver (Start's Rsbuild host: the file is still that file, `present`). A route file whose
registry entry changed has its modules built again at the next check, which an idle compiler is asked for. A compiler
whose cache outlives the process also keeps each list in its module's `buildInfo` and reads it back at its first
compilation; a list of another configuration is stale. A module handed to the bundler's `rebuildModule` is the
bundler's: a rebuild that fails fails its compilation, and the next compilation builds the module. Start's Rsbuild host
adds `compilerCacheKey` (the compiler packages' manifests and built scripts) to the persistent cache's version, since
that cache restores modules without compiling them.

Derived ids and the specifiers that import them keep the Babel splitter's format, which apps' chunk naming reads
(webpack/Rspack `chunkGroup.origins[].request`, Vite module ids): `identity.ts` alone prints and parses it. A split
group is `<path>?tsr-split=<a>---<b>` (the options sorted); the shared module, which the Babel splitter named
`?tsr-shared=1`, follows that style with a value no route option has (`tsr-split=shared`); Hydrate is
`?tss-hydrate=<id>`. An output imports another output of its file by the file's absolute path (`sameFileSpecifier`, a
`#` escaped as `\0#`; under a path with a `!`, by its basename). webpack and Rspack resolve it themselves; the Vite
hosts resolve it with `resolveSameFileSpecifier`, only for the importer's own file.

Hosts decide dev/build from the bundler's mode, never from `process.env.NODE_ENV` at plugin creation. An id without a
language (an asset, or an asset query a script honours: `isAssetId`) is never compiled, and its facts are never read
from its file. A host returns no transform for an env output equal to its input (an output ending where the source
ends gets no line feed). Start's hosts compile a
`node_modules` module only as `start-plugin-core/src/compiler/scope.ts` decides.

## Planners

Fixed order per env (an array the host passes): `start-env` → `hydrate` → `router` → `import-edges`. A planning round
runs each planner's `plan` in that order; a planner sees the regions, edits and generated names of the planners before
it. The router plugin alone runs only the `router` planner.

| planner        | job                                                                            | file                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `router`       | route option splitting (`placement.ts`), `deleteNodes`, route HMR              | `router-plugin/src/planners/router.ts` (`split.ts`, `hmr.ts`); runtime in `router-core/src/hmr.ts` and `{react,solid,vue}-router/src/hmr.ts` |
| `start-env`    | server functions, middleware, isomorphic/env-only fns, `<ClientOnly>`, RSC CSS | `start-plugin-core/src/planners/start-env.ts`; recognition `src/compiler/`; ids/registry/resolver `src/server-fns/`                          |
| `hydrate`      | `<Hydrate>` extraction into chunks                                             | `start-plugin-core/src/planners/hydrate.ts`                                                                                                  |
| `import-edges` | import protection: per-output edges, mock substitution (policy phase)          | `start-plugin-core/src/planners/edges.ts`; rules, verdicts, reports `src/import-protection/`                                                 |

Code moved across a function boundary (Hydrate's children, Start's hoisted chain, the router's split function values)
is read by one walk, `walkMoved` (`moved.ts`), on the language's table of who provides `this`, `super`, `new.target`,
`arguments`, `await`, `yield` and private names, with when each node runs; planners keep their policy and messages.
Under Solid, a `ref={x}` read is marked as possibly assigning `x` (`ClassifiedRef.assigns`), which the mutation model
and placement's write table count.

Server code passed by name (a Start position, a route's server option) whose binding the module assigns outside the
server-only text is refused: one rule, `reassignedServerCode` (`mutation.ts`), on the source alone. The server-only
text is one view of the module, `PlanContext.serverText`: every planner's `serverText` (its recognition alone, the same
in every environment). Each planner words its own refusal.

Composition: `startPlanners()` in `start-plugin-core/src/planners/index.ts`; the router planner and its configuration
builder (`routerPlannerConfigFrom`) are exported from `@tanstack/router-plugin/planners`.

### Adding a planner

1. Implement `Planner` (`host.ts`): `name`, `tier` (0 if you only need import/export tables), a cheap `gate`, an
   optional async `prefetch` (everything cross-module happens here and is recorded as a dependency; resolve to `false`
   to withdraw), an optional `plan(ctx)` (synchronous: register regions, emit edits, `declareOutput`/`addRoot` for
   derived modules, `setFacts`, `diagnostic`), and an optional per-output `policy` (async: it may resolve and read
   other files' parts too, recorded as dependencies the same way).
2. Never walk the whole AST when a semantic query from the import table or a binding's references answers the
   question; never keep a node beyond `plan()`; facts must be JSON data.
3. Declare its `PlannerData` entry (`host.ts`: the types of its config, prefetch result and facts, by its name) next to
   it with `declare module '@tanstack/router-utils/compiler'`, and type it `Planner<typeof NAME>`: `ctx.config`,
   `ctx.prefetched.get(name)`, `setFacts` and `facts.planners[name]` then carry those types, for the planner and for
   the hosts reading its facts. Slot it into the host's planner array at its fixed position.
4. Test the behaviour through the public plugins in the consumers' oracle suites (and keep the invariants above).

## Testing

- Behaviour, planners included, is tested only through the public plugins: the oracle in
  `packages/compiler-test-utils/oracle/` ([README](../../../compiler-test-utils/oracle/README.md),
  [SPEC](../../../compiler-test-utils/oracle/SPEC.md), [KNOWN-BUGS](../../../compiler-test-utils/oracle/KNOWN-BUGS.md),
  harness rules: [AGENTS.md](../../../compiler-test-utils/AGENTS.md)), run by the `test:unit` and `test:integration`
  targets of router-generator, router-plugin, start-plugin-core and react-start-rsc.
- `packages/router-utils/tests/` holds only what no public input reaches, on toy planners and a `MemoryHost`
  (`helpers.ts`): [AGENTS.md](../../AGENTS.md) says what.

## Debugging knobs

Environment variables read by the bundler's Node process (never by a bundle). They are diagnostics, not a supported
API: names and output may change. Unset, they cost one `process.env` read when a cache or session is created and
nothing per compile.

- `TSR_COMPILER_VERIFY=1`, the one switch of the self-checks (`self-checks.ts`): after every compile each emitted
  output is re-parsed and checked against the plan, independently of what placement believes (`verify.ts` lists the
  invariants: every output parses, assigns no import, reads no binding it neither declares nor imports, emits each
  surviving statement where it belongs…), and the test-only asserts run; a violation throws. Every test run sets it.
  Unset (users' dev servers, builds and their own tests; R116): a plan that contradicts itself (no valid output exists)
  and the server code check (R132) fail the compile, naming the file and asking for a bug report; the planning-rounds
  bound is one `internal-invariant` warning for the module (the output may be wrong); the verifier and the test-only
  asserts do not run.
- `TSR_COMPILER_STATS=1`: process-wide counters of the compiler's work (`stats.ts` lists them), counted from when a
  compiler cache is created with the variable set: plain numbers on
  `globalThis[Symbol.for('tanstack.compiler.stats')]`, shared by the copies of the package in one process. Read them
  in the same process with `compilerStats()` from `@tanstack/router-utils/compiler` (e.g. a temporary `setInterval`
  logging them in the bundler config). Every test run sets it, and the
  `perf-guards` tests read it.

## Performance and bytes

- Compiler perf harness: [`benchmarks/compiler-perf/`](../../../../benchmarks/compiler-perf/README.md): generated
  338-route Start/Router apps (React and Solid), dev startup, compile-all, HMR, builds, the _floor_ (compiler outputs
  replayed) and memory/leak checks.
- Client bytes: `pnpm benchmark:bundle-size:run` (18 scenarios); server bytes and cold start:
  `scripts/benchmarks/bundle-size/server.mjs`. Client production bytes must not grow.
- Rules: semantic queries over full-AST walks, cheap planner gates on the Tier 0 tables (after the parse, before Tier 1
  and any cross-module work), no worker pool, `@swc-next/parser` pinned to an exact version, every cache bounded and invalidated.
