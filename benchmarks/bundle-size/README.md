# Bundle Size Benchmarks

This workspace contains deterministic bundle-size fixtures for:

- `@tanstack/react-router`
- `@tanstack/solid-router`
- `@tanstack/vue-router`
- `@tanstack/react-start`
- `@tanstack/solid-start`

Each package has `minimal` and `full` scenarios:

- `minimal`: Small route app with `__root` + index route that renders `hello world`
- `full`: Same route shape plus a broad root-level harness that imports/uses the full hooks/components surface
- Start `full` scenarios also exercise `createServerFn`, `createMiddleware`, and `useServerFn`
- Start `deferred-hydration` scenarios match the minimal route shape and wrap the index route content in `Hydrate`

## Design Notes

- Scenarios use file-based routing as the default app style.
- Router scenarios use `@tanstack/router-plugin/vite` with `autoCodeSplitting: true`.
- Start Vite scenarios use `@tanstack/<framework>-start/plugin/vite` with router code-splitting enabled.
- React Start also includes Rsbuild scenarios using `@tanstack/react-start/plugin/rsbuild`.
- Full-surface coverage is manually maintained (no strict export-coverage gate).
- Primary metrics measure all emitted client JS chunks and are reported as raw/gzip/brotli bytes.
- Initial-load JS graph metrics are also recorded as `initialRawBytes`, `initialGzipBytes`, and `initialBrotliBytes` for context.
- Gzip for all emitted client JS is the primary tracking signal for PR deltas and historical charting.

## Local Run

```bash
pnpm benchmark:bundle-size:run
```

Run one or more scenarios during local optimization:

```bash
pnpm benchmark:bundle-size:run --scenario react-router.minimal
pnpm benchmark:bundle-size:run --scenario react-router.minimal,react-router.full
```

The runner calls `measure.mjs`, which builds the selected package projects through Nx. Full runs build the package projects for all scenarios.
`pnpm benchmark:bundle-size` uses the Nx build cache for the full benchmark, then generates `current.json` with the current commit, branch, dirty status, and report timestamp. CI uses this command as well.

Nx caches the bundles, `measurements.json`, and `benchmark-action.json`. Git metadata does not affect the build cache. The report preserves the original `measuredAt` and build duration when measurements come from cache; `generatedAt` records when the report was generated. Running `pnpm nx run @benchmarks/bundle-size:measure` directly produces only the cacheable outputs; run `node scripts/benchmarks/bundle-size/report.mjs` afterward to refresh `current.json`.

If the required packages are already built and unchanged, skip that step:

```bash
pnpm benchmark:bundle-size:run --scenario react-router.minimal --skip-package-builds
```

This writes:

- `benchmarks/bundle-size/results/measurements.json`
- `benchmarks/bundle-size/results/current.json`
- `benchmarks/bundle-size/results/benchmark-action.json`
- `benchmarks/bundle-size/results/measure.log`

`current.json` includes run status, selected package build projects, per-scenario totals, per-file sizes, and the emitted JS files used for measurement. Dist paths use `scenarioDir`/`outDir`, e.g. `react-router.minimal` maps to `benchmarks/bundle-size/dist/react-router-minimal/`.

The runner sets `CI=1` and `NX_DAEMON=false`. Successful runs print log locations and the existing `query` or `diff` summary.
If a step fails, the runner stops with a nonzero exit code. It prints the last 40 log lines, limited to 8,000 characters.
Full stdout and stderr stay in the log files. A positive bundle-size delta does not cause failure.

For agent runs, use `pnpm --silent benchmark:bundle-size:run ...` to omit the package-manager command echo.

### Phase Timings

To diagnose measurement time, request a fresh run:

```bash
pnpm benchmark:bundle-size:run --scenario react-router.minimal --analysis --timings
```

The runner directly executes `measure.mjs` on every invocation, rebuilding the selected scenarios and recording fresh timings in `measure.log`. Its package-build step still uses Nx and may restore cached packages. Use `--skip-package-builds` only when those packages are already built and unchanged.

`measure.mjs` also accepts `--timings` directly. Alternatively, set `BUNDLE_SIZE_TIMINGS=1`. Timing lines go to stderr with the prefix `[bundle-size:timing]` followed by JSON containing `phase`, `durationMs`, and, for scenario phases, `scenario`. They are diagnostics only and do not add fields to the size metrics.

The cached `pnpm benchmark:bundle-size` / Nx build path can replay terminal output from an earlier execution, including old timing lines. Setting `BUNDLE_SIZE_TIMINGS=1` does not invalidate that cache or guarantee fresh timings. Use the direct runner above for timing investigations; refreshing `current.json` after a cache hit does not remeasure build time.

- `package-builds`: elapsed time for the package-build invocation, including Nx startup/cache handling; omitted when package builds are skipped.
- `scenario-build`: elapsed time for each scenario's build and cleanup.
- `manifest-resolution`: manifest discovery, parsing, entry selection, and collection of all/initial JS file lists.
- `gzip` / `brotli`: accumulated codec time across distinct files for each scenario, using Node's default compression settings. File reads and summation are excluded; initial files reuse already measured sizes.
- `analysis`: source attribution, when `--analysis` is enabled.
- `overall`: measurement execution through report/history writing. Module imports, process startup, and the outer runner's tests/report command are excluded.

Phases that start also report elapsed work on failure; compression reports partial accumulated times before propagating the error. Timing records alone do not indicate success. `overall` contains the other phases, so nested timings must not be added to it. The phase breakdown also excludes overhead such as file reads and result writing, so its sum is not expected to equal `overall`.

## Compare Optimization Candidates

Before you change the implementation, save a named baseline:

```bash
pnpm benchmark:bundle-size:run --name baseline --scenario react-router.minimal,react-router.full
```

After you change the implementation, compare a candidate against that baseline:

```bash
pnpm benchmark:bundle-size:run --name candidate --baseline baseline \
  --scenario react-router.minimal,react-router.full \
  --test-projects @tanstack/router-core,@tanstack/react-router \
  -- tests/path.test.ts tests/link.test.tsx
```

`--test-projects` runs the selected Nx unit-test targets before measurement. Arguments after `--` go only to those tests.
Tests and measurement run sequentially. Failed tests stop the runner before measurement, so old results cannot produce a misleading diff.
Without `--test-projects`, the runner only measures bundles. Type tests, performance benchmarks, and e2e tests remain separate commands.

Named runs store their metrics and logs in `benchmarks/bundle-size/results/runs/<name>/`. Replacing an existing named run requires `--overwrite`. It deletes the old run directory after argument validation and before measuring, so a failed run leaves no stale results behind.
Without `--name`, runs replace `current.json` and the logs for the steps they run.
Emitted bundles still use the shared `dist/` directory. To retain emitted bundles for a candidate, pass a separate `--dist-dir`.

`--baseline` accepts a run name or a JSON file path, such as `--baseline ./baseline.json`.
With `--scenario`, the comparison reports only the scenarios measured in the current run, even when the baseline contains more scenarios. Selected scenarios missing from the baseline remain visible with `n/a` for their baseline and deltas.
Without `--scenario`, comparisons include scenarios from either result file.
`--results-dir <dir>` changes the results root, including the location of named runs.
Use the same scenario selection and measurement flags for the baseline and candidate.

`--build-projects <names>` builds only the listed Nx projects and their dependencies instead of every package the selected scenarios use. For example, `--build-projects @tanstack/react-router` skips rebuilding `@tanstack/router-plugin` when only runtime packages changed. It cannot be combined with `--skip-package-builds`.

For command reference, run:

```bash
pnpm benchmark:bundle-size:run --help
```

## Local Query Tools

```bash
pnpm benchmark:bundle-size:query --id react-router.minimal
pnpm benchmark:bundle-size:diff --baseline /tmp/base-current.json --id react-router.minimal
pnpm benchmark:bundle-size:history --id react-router.minimal --top-deltas 20
```

Use `pnpm benchmark:bundle-size:diff --baseline /tmp/base-current.json --current-only` to compare only scenarios present in the current results. This applies to both text and `--json` output; an explicit `--id` takes precedence.

For source attribution, run an analysis build. This uses hidden source maps and writes source estimates into `current.json`; those estimates are for investigation only, not tracking.

```bash
pnpm benchmark:bundle-size:run --scenario react-router.minimal --analysis
pnpm benchmark:bundle-size:analyze --id react-router.minimal --top-sources 30
```

For a named run, pass `--current benchmarks/bundle-size/results/runs/<name>/current.json` to `query`, `diff`, or `analyze`.

## Fast Iteration and Attribution Tools

Four tools support optimization work on any Vite scenario and any package under `packages/*/src`. Each one answers one question:

| Command                             | Question                                                      |
| ----------------------------------- | ------------------------------------------------------------- |
| `benchmark:bundle-size:probe`       | How much does my working tree change gzip versus the base?    |
| `benchmark:bundle-size:heatmap`     | Which files, functions, or lines cost the most gzip bytes?    |
| `benchmark:bundle-size:branch-diff` | Which bytes in the bundle come from lines my branch changed?  |
| `benchmark:bundle-size:hunks`       | How much gzip would reverting each changed hunk or file save? |

They are for investigation. Report final numbers from `benchmark:bundle-size:run`. Run `pnpm <command> --help` for the full option list. Logs go to stderr and results to stdout, and each tool accepts `--json`.

Shared options:

- `--scenario <ids>` (required): comma-separated Vite scenario ids.
- `--base <ref>` (default `origin/main`): the base is the merge-base of `HEAD` and this ref.
- `--paths <pathspecs>` (default `packages`): which changes count as the working tree.
- `--files <specs>` (heatmap, branch-diff, hunks; `--source` is an alias): comma-separated `glob[:from[-to]]` specs. The glob matches repo-relative source paths, and the optional line range selects lines of the working tree file, for example `packages/router-core/src/**` or `packages/router-core/src/router.ts:900-960`.

### How variant builds work

The tools do not use Nx. They work like this:

1. Diff `packages/` (or `--paths <pathspecs>`) between the working tree and the merge-base of `HEAD` and `--base` (default `origin/main`). Untracked files count as added. The changed file contents are read once at startup, so later edits to them do not mix into a run. Other files of a changed package are read from disk when it is built, so do not edit them during a run. The diff pins its own format (`a/` and `b/` prefixes, no color, no external diff driver, blank context lines kept), so user git settings such as `diff.mnemonicPrefix`, `diff.noprefix`, or `diff.suppressBlankEmpty` do not affect it.
2. Keep only changed packages that the selected scenarios use: the scenario's package and its workspace `dependencies`, `peerDependencies`, and `optionalDependencies`, transitively. Other changed packages are listed as ignored and are not built.
3. Build each remaining changed package with Vite from its own `vite.config.ts`, ES format only, without declarations or CommonJS. If the package's `build` script also runs `tsc -p <config>`, as the Solid packages do for `dist/source`, that output is replayed with per-file TypeScript transpilation.
4. Cache each package build by a hash of `pnpm-lock.yaml` and the root `tsconfig.json` (which pin the build toolchain), the package's top-level files, `src/`, and the overlaid contents in `benchmarks/bundle-size/.work/packages/` (gitignored). Each package keeps its 40 newest builds; builds used in the last hour are never pruned. A cached package costs nothing, and a fresh one usually takes well under a second. A build is written to a private temporary directory and renamed into place when complete, so a cache entry is either complete or absent.
5. Build the scenario with a plugin that redirects imports of a changed package's `dist/` files to its variant build. Files that exist only in the variant build, such as new source files, resolve there too. Modules from a variant build get the `sideEffects` setting of their package's `package.json`, as they would from `dist/`. Standalone router scenarios build in memory, and their measurements (plus emitted JS and source maps for the attribution tools) are cached under `benchmarks/bundle-size/.work/scenarios/` by toolchain, Node zlib/brotli versions, scenario files, variant package hashes, and the `dist/` metadata of unchanged dependencies, so repeated runs of `probe`, `heatmap`, `branch-diff`, and `hunks` skip Vite entirely. TanStack Start scenarios are not cached: they always build, writing to `benchmarks/bundle-size/.work/dist/run-<pid>/`, never to the shared `dist/`, and that output is deleted when the process exits.

Source files and working tree edits are never modified. Reverts and base contents exist only in memory and in `.work/`. The tools share package and scenario caches atomically and never touch the shared `dist/`. Local build and variant scripts [queue behind other benchmarks](../README.md#coordinating-local-work); reading saved results does not.

Limits:

- Unchanged packages come from their existing `dist/`. Build them once after pulling or switching branches, for example with `pnpm benchmark:bundle-size:run --scenario <ids>`, or results mix old and new code.
- Rsbuild scenarios are rejected. Use the matching Vite scenario.
- Only changes under `packages/*/src` count. Package config files such as `vite.config.ts`, `tsconfig*.json`, and `package.json` are read from disk for both the base and the working tree, so changes to them need `benchmark:bundle-size:run`.
- Build-time plugins such as `@tanstack/router-plugin` and the Start plugins are used as built. Changes to them need `benchmark:bundle-size:run`.
- Only the package's main Vite build and its `tsc -p` step are replayed. Extra build steps in a package's `build` script are not.
- `--paths` limits which changes count as the working tree. Other packages still use their `dist/`, so excluding a package that the included changes depend on can fail the build. To focus `hunks` on some files, use its `--files` option instead.
- The dependency closure reads `package.json` only. A package that a scenario imports without declaring it is treated as unused and keeps its `dist/`.
- At the time of writing, probe results match `benchmark:bundle-size:run` byte for byte for `react-router.minimal`, `solid-router.minimal`, and `vue-router.minimal`, including per-file sizes and chunk hashes.
- To reclaim disk space, delete `benchmarks/bundle-size/.work/`.

### Probe: working tree versus base

```bash
pnpm benchmark:bundle-size:probe --scenario react-router.minimal
pnpm benchmark:bundle-size:probe --scenario react-router.minimal,solid-router.minimal --base origin/main
pnpm benchmark:bundle-size:probe --scenario react-router.minimal --baseline baseline
pnpm benchmark:bundle-size:probe --scenario react-router.minimal --name before-inline --overwrite
```

The probe builds the changed packages twice, once with the working tree contents and once with the base contents. It then measures each scenario against both and prints one line per scenario:

```text
react-router.minimal 94649 -> 95007 (+358) initial=+360 raw=+996 brotli=+360
```

The numbers are total gzip bytes for the base and the working tree, followed by the delta in initial gzip, raw, and brotli bytes.

- `--baseline <name|file>` compares against a saved snapshot instead of building the base. It accepts a run name from `benchmark:bundle-size:run --name` or `probe --name`, or a path to a `current.json`. Use it to compare against an uncommitted state, or for a scenario that imports an API the base does not have yet (the base build then fails with `MISSING_EXPORT`).
- `--name <name>` saves the working tree measurement to `results/runs/<name>/current.json` in the same format as `run`. `--overwrite` replaces an existing snapshot, and `--results-dir` changes the results root, as with `run`.

A typical loop saves the current state with `probe --name before --overwrite`, edits, and then runs `probe --baseline before`. A snapshot holds metrics only, without the logs and metadata that `run` saves.

Use it in the edit loop instead of `benchmark:bundle-size:run`. With warm caches, one standalone router scenario finishes in about 0.2 seconds (TanStack Start scenarios always rebuild); a fresh single-file edit with the base cached takes a few seconds, and a comparable `run` with Nx takes 15 seconds or more.

### Heatmap: where the gzip bytes go

```bash
pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal
pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal --group-by file --top 20
pnpm benchmark:bundle-size:heatmap --scenario solid-router.minimal \
  --files 'packages/solid-router/src/**' --marginal
pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal \
  --group-by line --files 'packages/router-core/src/router.ts:900-960'
pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal \
  --files packages/router-core/src/router.ts --match buildLocation --emit
```

The heatmap builds the working tree with source maps and attributes every gzip byte of every emitted JS file to a source location. Example output, abridged:

```text
react-router.minimal: gzip=95007 (sum of per-file gzip=95007)
all sources: gzip cost=95007.0 (100.0%) raw=298064 in 1115 groups

  gzip  share    raw  function
 772.2   0.8%   1874  packages/react-router/src/link.tsx:164 useLinkProps
 689.0   0.7%   1869  packages/router-core/src/load-client.ts:827 createLoaderTask
 630.5   0.7%   1619  packages/router-core/src/router.ts:1957 RouterCore.buildLocation.build
```

Columns:

- `gzip`: estimated gzip bytes for the group. Without `--files`, the values of all groups, including unprinted ones, sum exactly to the measured gzip size.
- `share`: `gzip` as a share of the scenario's gzip size.
- `raw`: minified bytes mapped to the group.
- `marginal` (with `--marginal`): gzip bytes saved by deleting the group's bytes from the emitted files and recompressing. It is computed only for printed rows.
- Last column: the group. `--group-by file` uses the source path, `--group-by line` uses `path:line`, and `--group-by function` (the default) uses `path:line name`, where `name` is the innermost named function, method, class, arrow function assigned to a variable or property, or top-level declaration, qualified by its named parents. Code outside such regions is `(module scope)`. Bytes without a source map segment are `(unmapped)`. Paths inside dependencies start at `node_modules/`.

Filters:

- `--files <specs>` keeps only bytes whose source matches a spec. With a line range, it keeps the bytes mapped to those lines. The summary line then reports the matched share.
- `--match <regex>` keeps only rows whose last column matches, for example a function name.
- `--top <n>` limits the printed rows; `--top 0` prints all of them.

`--emit` prints the minified code emitted for each printed row, to show how Rolldown and Oxc rewrote a construct. Each row prints its key and then one line per emitted chunk, as `chunk@offset: code`. Separate byte ranges of the same chunk are joined with `…`, and a snippet longer than `--emit-chars` (default 2000) is cut with `…`. Combine it with `--group-by line --files <file>:<from>-<to>` to see the output of a line range, or with `--match <name>` for one function. The JSON output contains the same snippets as `emitted`.

```text
== packages/router-core/src/router.ts:1945 RouterCore.buildLocation (gzip 113.9, raw 409)
assets/index-DDFec_Dx.js@262639: this.buildLocation=e=>{{let t=this.staticLocations.get(e);if(t)return t}let t=!1,…r=n(e);if(e.mask)r.maskedLocation=n({from:e.from,...e.mask});else if(this.opti…
```

How the `gzip` estimate works: the tool decodes the deflate stream that gzip produces for each file. A literal costs the bits of its Huffman code. A back-reference's length and distance bits are split evenly across the bytes it copies. Block headers are spread over the bytes of their block, and the gzip header, trailer, and final padding are spread over the whole file. Caveats:

- Repeated code looks cheap where it is copied, but it may become expensive if the first copy is removed. `marginal` captures that, but marginals do not add up, because removing two regions together can save more or less than the sum.
- `marginal` deletes bytes without keeping the JS valid. It measures compression only, not what the minifier would emit without that code.
- Each emitted byte belongs to the source map segment that starts it. Rolldown maps per token, so line and function boundaries are accurate to about one token, and minifier glue such as commas and braces counts toward the neighboring token's source.

### Branch diff: code the branch added

```bash
pnpm benchmark:bundle-size:branch-diff --scenario react-router.minimal
pnpm benchmark:bundle-size:branch-diff --scenario react-router.minimal,solid-router.minimal --top 0
pnpm benchmark:bundle-size:branch-diff --scenario react-router.minimal --files 'packages/router-core/src/**'
```

The branch diff builds the working tree with source maps and splits the emitted bytes by whether their source line was added or modified since the base. Example output, abridged:

```text
react-router.minimal: gzip=95007 raw=298064
branch code:       gzip cost=610.1 marginal=586 raw=1667
pre-existing code: gzip cost=94396.9 raw=296397

 gzip  raw  hunks  file
290.7  727     17  packages/react-router/src/link.tsx
175.5  504      8  packages/router-core/src/load-client.ts

gzip  marginal  raw  hunk (file:new lines first added line)
49.3        58  160  packages/router-core/src/load-client.ts:761-809 evictCache(router, router._cache, true)
45.3        31   97  packages/router-core/src/load-client.ts:1673-1683 function presentMatches(
```

`gzip cost` and `gzip` use the heatmap estimate, and `marginal` is the gzip saved by deleting those bytes. Only files and hunks that reach the bundle are listed. The hunk label shows the added line range in the working tree file and the first added line that is not a comment. Hunks come from `git diff -U0` by default; `--unified <n>` merges nearby changes. With `--files`, only changed lines selected by the specs count as branch code, and the second summary line becomes `everything else`.

Caveats:

- Deleted code does not appear in the bundle, so `branch code` is not the net change. Use the probe for the net delta.
- A modified line counts as branch code in full, even when only one token changed.
- Code that the branch did not touch but that changed in the output, for example because of renamed minified identifiers or newly retained exports, counts as pre-existing.

### Hunks: leave-one-out attribution

```bash
pnpm benchmark:bundle-size:hunks --scenario react-router.minimal
pnpm benchmark:bundle-size:hunks --scenario react-router.minimal,solid-router.minimal \
  --files 'packages/router-core/src/**'
pnpm benchmark:bundle-size:hunks --scenario react-router.minimal --by file
pnpm benchmark:bundle-size:hunks --scenario react-router.minimal \
  --files packages/react-router/src/link.tsx \
  --group 'preload=packages/react-router/src/link.tsx:62,packages/react-router/src/link.tsx:348-487'
```

The hunks tool measures the base and the working tree, then reverts one change at a time on top of the working tree, rebuilds only that package, and measures every selected scenario. A unit's contribution is the working tree's gzip minus the gzip without that unit. Example output, abridged:

```text
scenario               base  current  delta  sum of units  remainder
react-router.minimal  94649    95007   +358           +86  +272

react-router.minimal  unit
                 +86  group preload (5 hunks in 1 file)
                 +23  packages/router-core/src/load-client.ts:2248-2255 matches = result[1 /* matches */]
                  +0  packages/router-core/src/router.ts:646-678 export type CacheEvictFn = (
              failed  packages/router-core/src/load-client.ts:755-809 router._cache.delete(match.id) (...)
```

Unit labels show the lines the hunk added in the working tree file and the first added line that is not a comment. A hunk that only removes code is labeled with the working tree line where the removal happened, for example `link.tsx:62 (removes base lines 61-67)`. Line-range specs in `--files` and `--group` match the lines a hunk touches in the working tree file: the added lines, and for removals the line that follows the removal point. So the label's first number always selects the hunk.

Options:

- `--by hunk` (default) reverts one hunk. `--by file` restores a whole file to the base.
- `--unified <n>` (default 3) sets the diff context, so changes at most 2n unchanged lines apart form one hunk.
- `--files <specs>` tests only the changes the specs select. A line range selects the hunks that touch those lines. All changes still count toward the base and working tree builds.
- `--group <name=specs>` reverts every hunk that the specs select as one unit, so one logical change that spans non-adjacent hunks or files gets one number. Repeat the option for several groups. Grouped hunks are not tested alone, and the remaining selected changes are tested as usual. Before building, the tool rejects groups that select nothing or share a hunk. Groups match all changes in packages used by the selected scenarios, regardless of `--files`.
- Distinct line ranges can select the same hunk. For example, edits on lines 10 and 14 with three unchanged lines between them form one hunk by default. Use `--unified 0` to put them in separate groups. Edits with no unchanged line between them still need to be in the same group.
- With `--by file`, each file's selected hunks that no group claims are reverted together, and the label shows `(k of n hunks)` when that is not the whole file.
- Files that are absent from every selected scenario's source map, such as type-only modules, are skipped because reverting them cannot change the output. `--include-unbundled` tests them anyway.

Each uncached unit typically takes under a second for one standalone router scenario, and cached units take about 0.1 to 0.3 seconds. TanStack Start scenarios are not cached and take longer. Progress goes to stderr.

Caveats:

- Contributions do not sum to the total delta. `remainder` is the delta minus the sum of contributions. It contains interactions between changes, changes outside `--files`, and failed units.
- A unit that depends on another change can break when reverted alone. Before building, each reverted TS or JS file is type-checked on its own for value names it uses but no longer declares. For example, reverting only the declaration hunk of a rename leaves the new name unbound, and Rolldown would treat it as a global and report a bogus delta. Such a unit is reported as `failed` with `undeclared after revert: <names>`, and is not built. Names already unbound in the working tree or base file, such as browser globals, are ignored. Other breakage, such as a missing export used by another file, fails the build and is reported as `failed` with the first error line. Fix either with `--group` for the dependent hunks, `--by file`, or a larger `--unified`.
- The undeclared check sees one file at a time. It does not catch a revert that makes a name resolve to a different declaration, for example by shadowing.
- A unit with a contribution near zero can still matter together with other units. Test combinations with the probe if a group of changes looks related.

## CI Reporting

- PR workflow generates a sticky comment with:
  - current gzip, initial gzip, raw, and Brotli values
  - per-metric deltas from the `main` baseline
  - inline sparkline trend
- Pushes to `main` publish historical chart data to GitHub Pages via `benchmark-action/github-action-benchmark`.

## Manual Update Policy

When router/start public hooks/components evolve, update the corresponding `*-full/src/routes/__root.tsx` harness to keep full scenarios representative.

## Backfill Readiness

The measurement script supports optional interfaces for historical backfilling:

- `--sha`
- `--measured-at`
- `--append-history`
- `--scenario`
- `--analysis`
- `--sourcemap`
- `--skip-package-builds`

These are intended for one-off scripts that replay historical commits and append results to the same history dataset shape used for chart generation.
If `--append-history` points at a `data.js` file, output is written as `window.BENCHMARK_DATA = ...` for direct GitHub Pages compatibility.
