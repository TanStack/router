# Compiler test harness

Shared by the compiler test suites of router-generator, router-plugin, start-plugin-core and react-start-rsc; it has
no tests of its own. What the suite is and how to read it: [oracle/README.md](oracle/README.md). The contract the tests cite:
[oracle/SPEC.md](oracle/SPEC.md).

## Hard rules

- Real tools only: real Vite, Rsbuild, Rspack and webpack builds and dev servers, the framework's own plugin, the
  real HMR client and renderer. Never copy a tool's logic into a test.
- Reach a compiler only through public entry points: the plugins and options a user configures. No compiler
  internals, module ids, queries, generated names, printed code or chunk layout.
- Client code runs in a real browser (`runClient`, `runInPage`, `openPage`); server code in Node, inside real requests
  through Start's server entry. No jsdom, no fake `window` or `import.meta.hot`.
- No tests of the helpers: the tests are of the product (the tests aren't the product).
- Tests never write into the repository. Apps live in the run's temp dir (`./app-directory`); checked-in fixtures run
  on a copy (router-generator `copyFixture`).
- Diagnostics are checked by severity, file and position only, never by wording, except a test whose subject is text the
  docs quote verbatim.
- Edits settle on their outcome within one bound, never on counts of events, compiles or updates.
- No generated or seeded tests in the repository, not even behind a local target: every input is written out in the
  test. A generator (random modules, seeded schedules, fuzzing) is a development tool kept outside the repository;
  each case it finds becomes a static test that names its source.

## Helpers

- `./test`: Vitest's `test` with the shared fixtures (`browser`, one per worker, `./browser`'s too;
  `workerRoot`/`fileRoot`/`appRoot`, `context`, `page`, `pageErrors`): what a fixture opens closes when the test
  ends, `appRoot` last; a package extends it once in `tests/test.ts` (router-plugin's openers `openRouteHmrPage`,
  `openWebpackHmrPage`, the router-generator hosts), and an opener closes what it opened when the test ends.
- `./plugin-host` (`createPluginHost`): the public Vite plugins on a real Vite dev server (server code through the
  environment's module runner, client code in the browser) and `vite build`.
- `./rsbuild-plugin-host` (`createRsbuildPluginHost`): the same through Rsbuild's JavaScript API.
- `./build-harness`: real builds (Vite, Rsbuild, Rspack, webpack), with provenance of emitted modules and the
  dangling-name check (SPEC G8).
- `./dev-server`, `./rsbuild-dev-server`: dev servers on a temp app with `edit`/`settle`; `closeViteServer`.
- `./browser`: Chromium pages; `runInPage` (bounded run pages, a fresh document per run), `openPage`.
- Waits: Playwright's locator waits for what a page shows, `expect.poll` for other outcomes and for a pin's outcome,
  `vi.waitFor` (throwing `SettleTimeout`) for a step before it. `./run-node`'s `SettleTimeout` is what a wait of the
  harness throws at its bound; build-error wrappers let it through (`settleTimeoutIn`).
- `./hmr-sync` (`settlePage`): whether a page reloaded or updated in place, told by the page;
  `errorsOutsideReloads`: a page's errors but for a document's after Vite announced its reload.
- `./diagnostic-channel`, `./diagnostics` (`expectDiagnostic`, `expectNoDiagnostic`, `expectNoProblems`): a tool's
  logger, its compilations and, in serial tests, what the process prints (`captureDiagnostics`: Vitest's spies)
  merged; checks by severity, file and position. An absence check is `expectNoDiagnostic`, not `findDiagnostics(...)`
  equal to `[]`.
- `NODE_ENV`: one value per process. An opener sets what its command sets (`setNodeEnv` of `./build-harness`:
  `development` for a dev server, the mode for a build) and puts back what it found when it closes; concurrent
  projects set it in their config.
- `./importers` (`loadMarker`, `loadedModulesExpression`, `expectNotLoaded`): load markers.
- `./free-names`, `./known-globals`: a module's free names (SWC Next), minus the environment's globals.
- `./global-trap`: trap a page's dev-only globals (SPEC G7).
- `./source-maps`: map assertions through `@jridgewell/trace-mapping`.
- `./determinism`: compare builds across roots and orders (SPEC G4).
- `./dead-code-shapes`: the dependency shapes every removal runs through (SPEC G16); inputs, no judging logic.
- `./app-directory` (`createAppDirectory`, `servedDirectories`): temp app directories that resolve like the package.
- `./run-directory` (Vitest `globalSetup`): the run's temp dir (apps, generator temp files, Node's compile cache), removed
  when the run ends.
- `./test` (fixtures, for concurrent files) and `./test-end` (`closeAtEnd`, for serial files' openers): what a test
  opens closes when it ends; `./test-scope-setup` (`setupFiles`) restores the environment after each file.
- `./workspace-packages`: link built `@tanstack/*` packages into test apps (not declared, to avoid Nx cycles).
- `./run-node`: run built output in a child Node; `./native-import`: Node's own `import()`, outside Vitest's runner.
- `./save-file` (`saveAppFile`): an app file written atomically, as editors save.

Package hosts build on these: router-plugin `tests/route-app.ts` (`loadRoute`), start-plugin-core
`tests/start-host.ts` (`useStartHost`). Start apps use `tanstackStart()` of the built framework package
(`tests/start-plugins.ts`), entries only through `client.entry`/`server.entry`.

## Running

```sh
CI=1 NX_DAEMON=false pnpm nx run @tanstack/router-plugin:test:unit --outputStyle=stream --skipRemoteCache -- tests/code-splitter-scope.test.ts -t "unlike computed keys"
```

- The whole oracle: the commands of [oracle/README.md](oracle/README.md): one build, then its targets at once in two
  phases.
- Always through Nx, one command at a time (the whole oracle's test commands excepted: they build nothing). A file path
  is a substring filter.
- 4 workers by default (`maxWorkers` in each `vite.config.ts`).
- No `|` inside `-t`; run one command per filter.
- `--skip-nx-cache` only for measurements.
- In router-plugin and start-plugin-core, Nx's `test:integration` runs the tier as shards
  (`test:integration--shard-<i>-of-<n>`, Vitest `--shard`), one after another on a machine and spread over CI's agents;
  each shard is cached on its own. `test:integration:whole` runs the tier in one Vitest run: use it for a file filter
  (`-- tests/integration/foo.test.ts`; `test:integration` ignores arguments) and for per-file time measurements.
- Slow tier: at most two `test:integration` runs on the machine at once:
  `until [ "$(pgrep -fc '[v]itest --project integration')" -lt 2 ]; do sleep 30; done`. A whole-oracle run takes the
  machine: start it when none runs (`-lt 1`).
- Tiers: `test:unit` (in process, the inner loop); `test:integration` (`tests/integration/`: real builds, dev servers,
  browser pages; `tests/integration/pages/` is the `integration-pages` project). `integration` projects keep modules
  across files (`isolate: false`): a file leaves nothing behind but what the harness owns. A file that reads
  process-global state runs in a process of its own (start-plugin-core `integration-alone`; `compilerStats()`
  readers: `perf-guards` of start-plugin-core and router-plugin, not part of the oracle):
  Vite 8 keeps the plugins of every finished build and closed server alive.
- Those files share one heap, and it only grows: everything a Vite plugin reaches stays for the rest of the process, and
  native bundler callbacks keep the async contexts they were created in. So what a harness scope or plugin holds is
  released when its work ends (a closed channel, a finished test, a checked recording), however the
  plugin itself lives on. To measure the slow tier's heap, give the worker the limit through `test.execArgv` in the
  config (Vitest's `--execArgv` flag did not reach the workers) and read `v8.getHeapStatistics().heap_size_limit` in
  the worker.

## Setup facts

- Framework packages and tools are test-only devDependencies (`solid-js`, `vite-plugin-solid`, `@rsbuild/plugin-react`,
  `@rsbuild/plugin-solid` ≥ 1.2.2, `@vitejs/plugin-react`, `@vitejs/plugin-vue`, …).
- The integration targets build `@tanstack/react-start` first (linked at test time).
- `@tanstack/compiler-vite-versions` (private, test-only) holds the other Vite majors the router plugin supports as
  aliased packages (`vite6`, `vite7`) for router-plugin's `integration/vite-versions.test.ts`. They live in their own
  package because each ships a `vite` binary that would shadow the workspace's in a package that builds with Vite.
- Harness servers listen on `127.0.0.1` and never pass port 0 to Vite or Rsbuild (Rsbuild runs in middleware mode on
  the harness's own server).
- The Rsbuild hosts stay silent (`logLevel` and `dev.client.logLevel` `silent`); read output through the diagnostic
  channel.
