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
- `react-router.preload-legacy` and `preload-legacy-intent` build the original Link without importing the new entries. Compare them with `preload-active` and `preload-active-intent` respectively. `preload-control` uses the plain future Link. Compare `preload-prepared` (idle code, hover or focus data), `preload-intent` (50 ms intent), `preload-active` (exact match) and `preload-custom` (custom match) against that control. These cases use the same separately split product loader and component. Compare unchanged scenarios across revisions for the cost to existing users.

## Design Notes

- Scenarios use file-based routing as the default app style.
- Router scenarios use `@tanstack/router-plugin/vite` with `autoCodeSplitting: true`.
- Start Vite scenarios use `@tanstack/<framework>-start/plugin/vite` with router code-splitting enabled.
- React Start also includes Rsbuild scenarios using `@tanstack/react-start/plugin/rsbuild`.
- Full-surface coverage is manually maintained (no strict export-coverage gate).

## Interpreting Results

Preserve correctness, runtime performance and maintainability first. For size, measure how much **minified client JavaScript** the build emits before compression. Prioritize the initial graph. Track all chunks separately so moving code to a lazy chunk is distinguishable from removing it. Total includes initial; don't add the two. Neither measures CPU time.

| Graph                                               | Raw JS            | Brotli               | gzip               |
| --------------------------------------------------- | ----------------- | -------------------- | ------------------ |
| Initial: entry and static imports                   | `initialRawBytes` | `initialBrotliBytes` | `initialGzipBytes` |
| Total: all emitted client JS, including lazy chunks | `rawBytes`        | `brotliBytes`        | `gzipBytes`        |

Report all six deltas where measured. Brotli is the leading transfer estimate, gzip the secondary one. Both are sums of individually compressed chunks. Consumer code, minification, chunk boundaries and compression settings vary. For example, [#9131](https://github.com/TanStack/router/pull/9131) removed 132–138 bytes of total JS in affected scenarios while Brotli moved by -138 to +124 bytes and gzip by -8 to +3 bytes. Report that spread rather than declaring a win or loss based on one compressor.

Small mixed transfer changes need not outweigh a real raw reduction. Investigate meaningful, consistent transfer regressions. A compression-only gain does not remove JS. Don't reorder source, rename identifiers, change codecs or tune fixtures to improve a compression result.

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

`query` prints absolute bytes. `diff`, `probe` and `history` show raw before/after bytes and signed changes for all three metrics, initial then total. History also shows the resulting total gzip bytes (`gzip=+10 => 110`). `n/a` means a measurement or comparison is unavailable. In JSON, `initialRawDelta`, `rawDelta`, `initialBrotliDelta` and `brotliDelta` name their metrics. The original `baseline`, `current`, `delta` and history `value` fields remain total gzip; `initialDelta` remains initial gzip. `history --top-deltas` ranks by absolute change in initial then total JS, then Brotli and gzip, retaining compression-only changes.

For source attribution, run an analysis build. This uses hidden source maps and writes source estimates into `current.json`. `analyze` ranks sources by estimated initial then total JS. These estimates are for investigation only, not tracking.

```bash
pnpm benchmark:bundle-size:run --scenario react-router.minimal --analysis
pnpm benchmark:bundle-size:analyze --id react-router.minimal --top-sources 30
```

For a named run, pass `--current benchmarks/bundle-size/results/runs/<name>/current.json` to `query`, `diff`, or `analyze`.

## Fast Iteration and Attribution Tools

Four tools support optimization work on any Vite scenario and any package under `packages/*/src`. Each one answers one question:

| Command                             | Question                                                     |
| ----------------------------------- | ------------------------------------------------------------ |
| `benchmark:bundle-size:probe`       | How much JS did my working tree add or remove?               |
| `benchmark:bundle-size:heatmap`     | Which files, functions, or lines emit the most JS?           |
| `benchmark:bundle-size:branch-diff` | Which bytes in the bundle come from lines my branch changed? |
| `benchmark:bundle-size:hunks`       | How much JS does each changed hunk or file contribute?       |

They are for investigation. Report final numbers from `benchmark:bundle-size:run`. Run `pnpm <command> --help` for the full option list. Logs go to stderr and results to stdout, and each tool accepts `--json`.

Shared options:

- `--scenario <ids>` (required): comma-separated Vite scenario ids.
- `--base <ref>`: skip PR lookup and use the merge-base of `HEAD` and this ref. For example, `--base origin/main` measures the whole stack; `--base HEAD` isolates uncommitted edits.
- `--paths <pathspecs>` (default `packages`): which changes count as the working tree.
- `--files <specs>` (heatmap, branch-diff, hunks; `--source` is an alias): comma-separated `glob[:from[-to]]` specs. The glob matches repo-relative source paths, and the optional line range selects lines of the working tree file, for example `packages/router-core/src/**` or `packages/router-core/src/router.ts:900-960`.

### Choosing the Git baseline

Without `--base`, the tools use `gh` to look up the open PR on `github.com/TanStack/router` using the configured push destination or, by default, the local branch name. An abbreviated destination such as `top:release` can name a tag, so it requires a matching open PR or an explicit `--base`, even offline. If the local name has no PR, a differently named upstream is eligible only when its tracked and published heads both match `HEAD` exactly.

For a PR targeting another branch instead of `main`, the tools use the exact base SHA from GitHub. This measures the whole layer, even when it contains several commits or reverses a change from its parent. The PR head must be in your local history and the parent must be in the PR head's history. Local commits and working tree edits still count.

Ordinary branches use the merge-base with `origin/main`. A detached HEAD, an unrecognized remote (including forks), or an unavailable `gh` lookup also uses that default with a diagnostic. Check stderr for the selected SHA and reason. For an offline stack, pass `--base <parent-sha>` after verifying that commit is an ancestor of `HEAD`. If the PR is ambiguous, history is missing, or the stack has diverged, the tools stop rather than substitute an older commit. Fetch the missing history, rebase the stack if needed, or choose `--base` explicitly. The tools don't fetch or check out branches.

`probe --baseline <name|file>` compares against the saved metrics without a PR lookup. It uses the merge-base with `origin/main` (or `--base`) only to select changed packages.

### How variant builds work

Before using a scenario for the first time, run `pnpm benchmark:bundle-size:run --scenario <ids>`. After a successful Nx package build, the runner records hashes of each built package's inputs and `dist/` contents in `benchmarks/bundle-size/.work/builds/`. `--skip-package-builds` does not record builds. `--build-projects` only covers the selected projects and their dependencies.

The tools do not use Nx. They work like this:

1. Diff `packages/` (or `--paths <pathspecs>`) between the working tree and the selected Git baseline. Untracked files count as added. The changed file contents are read once at startup, so later edits to them do not mix into a run. Other files of a changed package are read from disk when it is built, so do not edit them during a run. The diff pins its own format (`a/` and `b/` prefixes, no color, no external diff driver, blank context lines kept), so user git settings such as `diff.mnemonicPrefix`, `diff.noprefix`, or `diff.suppressBlankEmpty` do not affect it.
2. Keep only changed packages that the selected scenarios use: the scenario's package and its workspace `dependencies`, `peerDependencies`, and `optionalDependencies`, transitively. Other changed packages are listed as ignored and are not built.
3. Build each remaining changed package with Vite from its own `vite.config.ts`, ES format only, without declarations or CommonJS. If the package's `build` script also runs `tsc -p <config>`, as the Solid packages do for `dist/source`, that output is replayed with per-file TypeScript transpilation.
4. Cache each package build by a hash of the Node version, `pnpm-lock.yaml`, the root and benchmark `tsconfig.json`, the package's top-level files, `src/`, and the overlaid contents in `benchmarks/bundle-size/.work/packages/` (gitignored). Each package keeps its 40 newest builds; builds used in the last hour are never pruned. A build is written to a private temporary directory and renamed into place when complete, so a cache entry is either complete or absent.
5. Before building a scenario or returning a cached measurement, check the recorded inputs and `dist/` contents of dependencies without a variant. If either differs or the build cannot be verified, the tool names the package and stops. Rerun `pnpm benchmark:bundle-size:run --scenario <ids>` without `--skip-package-builds` to refresh it. This also applies after reverting edits or deleting `.work/`.
6. Build the scenario with a plugin that redirects imports of a changed package's `dist/` files to its variant build. Files that exist only in the variant build, such as new source files, resolve there too. Modules from a variant build get the `sideEffects` setting of their package's `package.json`, as they would from `dist/`. Standalone router scenarios build in memory, and their measurements (plus emitted JS and source maps for the attribution tools) are cached under `benchmarks/bundle-size/.work/scenarios/` by toolchain, Node zlib/brotli versions, scenario files, variant package hashes, and verified dependency hashes, so repeated runs of `probe`, `heatmap`, `branch-diff`, and `hunks` skip Vite entirely. TanStack Start scenarios are not cached: they always build, writing to `benchmarks/bundle-size/.work/dist/run-<pid>/`, never to the shared `dist/`, and that output is deleted when the process exits.

Source files and working tree edits are never modified. Reverts and base contents exist only in memory and in `.work/`. The tools share package and scenario caches atomically and never touch the shared `dist/`. Local build and variant scripts [queue behind other benchmarks](../README.md#coordinating-local-work); reading saved results does not.

Limits:

- Rsbuild scenarios are rejected. Use the matching Vite scenario.
- Only changes under `packages/*/src` count. Package config files such as `vite.config.ts`, `tsconfig*.json`, and `package.json` are read from disk for both the base and the working tree, so changes to them need `benchmark:bundle-size:run`.
- Build-time plugins such as `@tanstack/router-plugin` and the Start plugins are used as built. Changes to them need `benchmark:bundle-size:run`.
- Only the package's main Vite build and its `tsc -p` step are replayed. Extra build steps in a package's `build` script are not.
- `--paths` limits which changes count as the working tree. Other packages still use their `dist/`, so excluding a package that the included changes depend on can fail the build. To focus `hunks` on some files, use its `--files` option instead.
- The dependency closure reads `package.json` only. The router plugin's optional React adapter peer does not make Solid or Vue scenarios depend on React. A package that a scenario imports without declaring it is treated as unused and keeps its `dist/`.
- At the time of writing, probe results match `benchmark:bundle-size:run` byte for byte for `react-router.minimal`, `solid-router.minimal`, and `vue-router.minimal`, including per-file sizes and chunk hashes.
- To reclaim disk space, delete `benchmarks/bundle-size/.work/`.

### Probe: working tree versus base

```bash
pnpm benchmark:bundle-size:probe --scenario react-router.minimal
pnpm benchmark:bundle-size:probe --scenario react-router.minimal,solid-router.minimal --base origin/main
pnpm benchmark:bundle-size:probe --scenario react-router.minimal --baseline baseline
pnpm benchmark:bundle-size:probe --scenario react-router.minimal --name before-inline --overwrite
```

The probe builds the changed packages twice, once with the working tree contents and once with the base contents. It then measures each scenario against both and prints one line per scenario. Example with illustrative byte counts:

```text
react-start.minimal initial raw=2700->2710 (+10) brotli=-138 gzip=+3 | total raw=3000->2868 (-132) brotli=+124 gzip=+3
```

Here the total fell by 132 raw bytes but the initial graph grew by 10. The Brotli deltas also differ in sign. Check the per-file output before deciding what to keep.

- `--baseline <name|file>` compares against a saved snapshot instead of building the base. It accepts a run name from `benchmark:bundle-size:run --name` or `probe --name`, or a path to a `current.json`. Use it to compare against an uncommitted state, or for a scenario that imports an API the base does not have yet (the base build then fails with `MISSING_EXPORT`).
- `--name <name>` saves the working tree measurement to `results/runs/<name>/current.json` in the same format as `run`. `--overwrite` replaces an existing snapshot, and `--results-dir` changes the results root, as with `run`.

A typical loop saves the current state with `probe --name before --overwrite`, edits, and then runs `probe --baseline before`. A snapshot holds metrics only, without the logs and metadata that `run` saves.

Use it in the edit loop instead of `benchmark:bundle-size:run`. With warm caches, one standalone router scenario finishes in about 0.2 seconds (TanStack Start scenarios always rebuild); a fresh single-file edit with the base cached takes a few seconds, and a comparable `run` with Nx takes 15 seconds or more.

### Heatmap: where the JS bytes go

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

The heatmap builds the working tree with source maps. Rows rank by initial raw bytes, then total raw bytes. Columns:

- `initial raw`, `total raw`: minified bytes mapped to the group in each graph.
- `share`: the group's share of total raw bytes.
- `gzip est.`: estimated gzip bytes for the group across all chunks. Without filters, the unrounded values of all groups, including unprinted ones, sum to the measured gzip size.
- `gzip marginal` (with `--marginal`): gzip bytes saved by deleting the group's bytes from the emitted files and recompressing. It is computed only for printed rows.
- Last column: the group. `--group-by file` uses the source path, `--group-by line` uses `path:line`, and `--group-by function` (the default) uses `path:line name`, where `name` is the innermost named function, method, class, arrow function assigned to a variable or property, or top-level declaration, qualified by its named parents. Code outside such regions is `(module scope)`. Bytes without a source map segment are `(unmapped)`. Paths inside dependencies start at `node_modules/`.

Filters:

- `--files <specs>` keeps only bytes whose source matches a spec. With a line range, it keeps the bytes mapped to those lines. The summary line then reports the matched share.
- `--match <regex>` keeps only rows whose last column matches, for example a function name.
- `--top <n>` limits the printed rows; `--top 0` prints all of them.

`--emit` prints the minified code emitted for each printed row, to show how Rolldown and Oxc rewrote a construct. Each row prints its key and then one line per emitted chunk, as `chunk@offset: code`. Separate byte ranges of the same chunk are joined with `…`, and a snippet longer than `--emit-chars` (default 2000) is cut with `…`. Combine it with `--group-by line --files <file>:<from>-<to>` to see the output of a line range, or with `--match <name>` for one function. The JSON output contains the same snippets as `emitted`.

```text
== packages/router-core/src/router.ts:1945 RouterCore.buildLocation (initial raw 409, total raw 409, gzip est. 113.9)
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

The branch diff builds the working tree with source maps and splits the emitted bytes by whether their source line was added or modified since the base. Files and hunks rank by initial then total raw bytes.

`gzip est.` uses the heatmap estimate, and `gzip marginal` is the gzip saved by deleting those bytes. These tools decode DEFLATE for attribution; they don't estimate per-source Brotli. Only files and hunks that reach the bundle are listed. The hunk label shows the added line range in the working tree file and the first added line that is not a comment. Hunks come from `git diff -U0` by default; `--unified <n>` merges nearby changes. With `--files`, only changed lines selected by the specs count as branch code, and the second summary line becomes `everything else`.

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

The hunks tool measures the base and the working tree, then reverts one change at a time on top of the working tree, rebuilds only the affected packages, and measures every selected scenario. A unit's contribution is the working tree size minus the size without that unit. Negative means the change removed bytes. Rows rank by initial then total raw contribution in the first scenario, largest additions first.

Each metric has its own delta, sum and remainder. In JSON, `summary[].metrics` holds per-metric totals and `rows[].metrics` holds contributions by scenario and metric. The original summary fields and `contributions` remain total gzip bytes.

Unit labels show the lines the hunk added in the working tree file and the first added line that is not a comment. A hunk that only removes code is labeled with the working tree line where the removal happened, for example `link.tsx:62 (removes base lines 61-67)`. Line-range specs in `--files` and `--group` match the lines a hunk touches in the working tree file: the added lines, and for removals the line that follows the removal point. So the label's first number always selects the hunk.

Options:

- `--brotli` adds initial and total Brotli to the default raw and gzip measurements. It costs an extra compression pass per uncached variant. Omitted measurements are not zero.
- `--by hunk` (default) reverts one hunk. `--by file` restores a whole file to the base.
- `--unified <n>` (default 3) sets the diff context, so changes at most 2n unchanged lines apart form one hunk.
- `--files <specs>` tests only the changes the specs select. A line range selects the hunks that touch those lines. All changes still count toward the base and working tree builds.
- `--group <name=specs>` reverts every hunk that the specs select as one unit, so one logical change that spans non-adjacent hunks or files gets one number. Repeat the option for several groups. Grouped hunks are not tested alone, and the remaining selected changes are tested as usual. Before building, the tool rejects groups that select nothing or share a hunk. Groups match all changes in packages used by the selected scenarios, regardless of `--files`.
- Distinct line ranges can select the same hunk. For example, edits on lines 10 and 14 with three unchanged lines between them form one hunk by default. Use `--unified 0` to put them in separate groups. Edits with no unchanged line between them still need to be in the same group.
- With `--by file`, each file's selected hunks that no group claims are reverted together, and the label shows `(k of n hunks)` when that is not the whole file.
- The fast filter checks source maps from both the base and working tree so removed code still counts. Except for deleted files, it skips files absent from both. Use `--include-unbundled` to also test indirect changes, such as a re-export that affects tree shaking without emitting any mapped bytes.

Each uncached unit typically takes under a second for one standalone router scenario, and cached units take about 0.1 to 0.3 seconds. TanStack Start scenarios are not cached and take longer. Progress goes to stderr.

Caveats:

- Contributions do not sum to the total delta. `remainder` is the delta minus the sum of contributions. It contains interactions between changes, changes outside `--files`, and failed units.
- A unit that depends on another change can break when reverted alone. Before building, each reverted TS or JS file is type-checked on its own for value names it uses but no longer declares. For example, reverting only the declaration hunk of a rename leaves the new name unbound, and Rolldown would treat it as a global and report a bogus delta. Such a unit is reported as `failed` with `undeclared after revert: <names>`, and is not built. Names already unbound in the working tree or base file, such as browser globals, are ignored. Other breakage, such as a missing export used by another file, fails the build and is reported as `failed` with the first error line. Fix either with `--group` for the dependent hunks, `--by file`, or a larger `--unified`.
- The undeclared check sees one file at a time. It does not catch a revert that makes a name resolve to a different declaration, for example by shadowing.
- A unit with a contribution near zero can still matter together with other units. Test combinations with the probe if a group of changes looks related.

## CI Reporting

PR CI measures GitHub's test merge and its first parent in parallel. The first parent is exactly what the PR is merged into: the base branch tip, or the parent PR's test merge when GitHub stacks the merge on it. Deltas therefore cover only the PR's own changes, not earlier layers of a stack. When GitHub Pages already has a complete measurement of exactly that commit, CI reuses it instead of building the base, and the comment labels the baseline `history:` instead of `current:`. The sticky PR comment shows initial and total JS, Brotli and gzip with deltas against that base measurement. Each raw trend ends with the base and the PR, and starts with the earlier `main` history when the base commit has a history entry. Missing values and trends without a prior measurement show `n/a`. Full runs include scenarios missing from either side. Targeted runs compare only the scenarios measured.

Pushes to `main` publish `Bundle Size (initial raw)` to GitHub Pages via `benchmark-action/github-action-benchmark`. Its chart value is `initialRawBytes`; `extra` carries `raw`, `initial_brotli`, `brotli`, `initial_gzip` and `gzip`. The existing `Bundle Size (gzip)` chart stays separate. Readers use its value only as total gzip and recover other metrics from its recorded extras. They never substitute gzip or total bytes for missing initial raw measurements.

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
When appending history, supply the historical time with `--measured-at` or make the measured commit available locally. Without that flag, the script reads the commit time from Git so a later replay does not move the baseline past newer commits. Readers combine unambiguous SHA abbreviations across series and reject ambiguous ones.
If `--append-history` points at a `data.js` file, output is written as `window.BENCHMARK_DATA = ...` for direct GitHub Pages compatibility.
