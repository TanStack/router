---
name: bundle-size-optimization
description: Use when working in this repository on JS bundle size, gzip regressions, benchmark scenarios, source attribution, treeshaking, dead code elimination, or Rolldown annotations.
---

# Bundle Size Optimization

## Applicability Gate

Skip this skill immediately when all changed runtime files are server-only and unreachable from emitted client bundles:

- Examples that do not affect client JS: server-only modules under `packages/*-router/src/ssr/*` (e.g., `server.ts`, `RouterServer.tsx`, `renderRouterTo*`), `packages/start-server-core/*`, `packages/*-start-server/*`, and server-only `packages/router-core/src/ssr/*` files not reachable from client entrypoints.
- Do **not** skip files under `ssr/` that are still imported by client entrypoints or client modules (e.g., `ssr/client.ts`, `RouterClient.tsx`, shared `<Scripts>` helpers in `packages/router-core/src/ssr/bodyScripts.ts`, `ssr-match-id.ts`, or client serializer modules).
- If client reachability is uncertain, check imports/entrypoints first or run one targeted `pnpm benchmark:bundle-size:run --scenario <scenario>` check before running the full optimization loop.

## Overview

Optimize measured client bundles, not source text. The source of truth is `@benchmarks/bundle-size:measure`, `benchmarks/bundle-size/results/current.json`, and emitted JS in `benchmarks/bundle-size/dist/`.
Use `benchmark:bundle-size:run` for snapshots you report. It uses the same measurement script and builds the selected packages through Nx.
For the inner edit loop and for attribution, use the variant tools below (`probe`, `heatmap`, `branch-diff`, `hunks`). They rebuild only changed packages with Vite, cache the builds, and finish in seconds. `benchmarks/bundle-size/README.md` under "Fast Iteration and Attribution Tools" explains how they work, their output, and their accuracy caveats.

## Commands

| Need                       | Command                                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full benchmark             | `pnpm benchmark:bundle-size:run`                                                                                                                                                            |
| Save baseline              | `pnpm benchmark:bundle-size:run --name baseline --scenario react-router.minimal`                                                                                                            |
| Measure and compare        | `pnpm benchmark:bundle-size:run --baseline baseline --scenario react-router.minimal`                                                                                                        |
| Save a candidate           | `pnpm benchmark:bundle-size:run --name candidate --baseline baseline --scenario react-router.minimal`                                                                                       |
| Test, measure, compare     | `pnpm benchmark:bundle-size:run --baseline baseline --scenario react-router.minimal --test-projects @tanstack/router-core,@tanstack/react-router -- tests/path.test.ts tests/link.test.tsx` |
| Read result                | `pnpm benchmark:bundle-size:query --id react-router.minimal`                                                                                                                                |
| Compare existing results   | `pnpm benchmark:bundle-size:diff --baseline ./baseline.json --id react-router.minimal`                                                                                                      |
| History deltas             | `git fetch --quiet origin gh-pages && pnpm benchmark:bundle-size:history --id react-router.minimal --top-deltas 20`                                                                         |
| Collect source attribution | `pnpm benchmark:bundle-size:run --scenario react-router.minimal --analysis`                                                                                                                 |
| Read source attribution    | `pnpm benchmark:bundle-size:analyze --id react-router.minimal`                                                                                                                              |
| Replace a named run        | `pnpm benchmark:bundle-size:run --name baseline --overwrite --scenario react-router.minimal`                                                                                                |
| Build fewer Nx projects    | `pnpm benchmark:bundle-size:run --scenario react-router.minimal --build-projects @tanstack/react-router`                                                                                    |
| Quick working tree delta   | `pnpm benchmark:bundle-size:probe --scenario react-router.minimal`                                                                                                                          |
| Snapshot without Nx        | `pnpm benchmark:bundle-size:probe --scenario react-router.minimal --name before --overwrite`                                                                                                |
| Delta versus a snapshot    | `pnpm benchmark:bundle-size:probe --scenario react-router.minimal --baseline before`                                                                                                        |
| Gzip cost per function     | `pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal --files 'packages/router-core/src/**' --marginal`                                                                       |
| Minified output of code    | `pnpm benchmark:bundle-size:heatmap --scenario react-router.minimal --files packages/router-core/src/router.ts --match buildLocation --emit`                                                |
| Bytes the branch added     | `pnpm benchmark:bundle-size:branch-diff --scenario react-router.minimal`                                                                                                                    |
| Gzip per hunk (leave out)  | `pnpm benchmark:bundle-size:hunks --scenario react-router.minimal --files 'packages/router-core/src/**'`                                                                                    |
| Gzip per logical change    | `pnpm benchmark:bundle-size:hunks --scenario react-router.minimal --group 'rename=packages/a/src/x.ts:10-12,packages/a/src/y.ts'`                                                           |
| Symbol refs                | `pnpm ts:symbol-references -- --project packages/router-core/tsconfig.json --file packages/router-core/src/utils.ts --symbol last`                                                          |

Named runs save metrics and logs in `benchmarks/bundle-size/results/runs/<name>/`. Replacing one requires `--overwrite`.
Without `--name`, runs replace `results/current.json` and the logs for the steps they run.
`--baseline` accepts a run name or a JSON file path. `--results-dir <dir>` changes the results root for the current and named runs.
Emitted bundles still use `dist/` unless `--dist-dir` specifies another directory.
For named results, pass `--current benchmarks/bundle-size/results/runs/<name>/current.json` to the query, diff, or analysis tools.

## Variant Tools

All four diff the working tree against the merge-base of `HEAD` and `--base` (default `origin/main`). They rebuild only the changed packages that the selected scenarios depend on, under `benchmarks/bundle-size/.work/`, and leave source files, `dist/`, and `results/` alone. New untracked source files are included. They support Vite scenarios only. Several can run at the same time.

`--files <specs>` (alias `--source`) is shared by `heatmap`, `branch-diff`, and `hunks`. It takes comma-separated `glob[:from[-to]]` specs, such as `'packages/router-core/src/**'` or `packages/router-core/src/router.ts:900-960`, where the line range refers to the working tree file.

Which tool to use:

| Question                                                      | Tool                                           |
| ------------------------------------------------------------- | ---------------------------------------------- |
| Did my last edit help, and by how much?                       | `probe` (with `--baseline <snapshot>`)         |
| Where are the gzip bytes, and which function should I shrink? | `heatmap --marginal`                           |
| What did the minifier emit for this function or line range?   | `heatmap --emit` with `--match`/`--files`      |
| What does the branch's added code cost?                       | `branch-diff`                                  |
| Which hunks or logical changes earn their bytes?              | `hunks`, with `--group` for multi-hunk changes |
| Final, reportable numbers                                     | `run --baseline`                               |

- `probe`: prints `base -> current (delta)` gzip per scenario, plus initial, raw, and brotli deltas. `--baseline <name|file>` compares against a saved run or probe snapshot instead of building the base. `--name <name>` (with `--overwrite`) saves the working tree as a snapshot in the same format as `run`, without Nx. Use it after every edit.
- `heatmap`: attributes every gzip byte to a source file, function, or line through source maps (`--group-by file|function|line`, `--files <specs>`, `--match <regex>`, `--top <n>`). The `gzip` column comes from decoding the deflate stream and sums to the measured size. `--marginal` adds the gzip saved by deleting each printed group, which shows the real cost of repeated code. `--emit` prints the minified code emitted for each printed row. Use it to pick targets and to see how Rolldown and Oxc rewrote a construct.
- `branch-diff`: splits emitted bytes into lines the branch added or modified versus pre-existing code, per file and per hunk. `--files` limits which changed lines count. It cannot see deleted code, so use the probe for the net delta. Use it to review what a branch costs.
- `hunks`: reverts each hunk (`--by hunk`) or file (`--by file`) alone, rebuilds, and reports its gzip contribution. `--files <specs>` restricts which changes are tested. `--group <name=specs>` (repeatable) reverts one logical change that spans non-adjacent hunks or files as one unit. Contributions do not sum to the total because of interactions; `remainder` shows the gap. A unit that leaves a name undeclared after revert (`undeclared after revert: x`, for example half of a rename) or that fails to build is marked `failed`. Put its dependent hunks into one `--group`, or use `--by file` or a larger `--unified`.

Accuracy rules:

- Unchanged packages come from their existing `dist/`. Run `benchmark:bundle-size:run` for the scenario once after pulling or switching branches.
- Changes to build plugins such as `@tanstack/router-plugin` are not rebuilt. Measure those with `benchmark:bundle-size:run`.
- Confirm final numbers with `benchmark:bundle-size:run --baseline`, because reported results come from the Nx path.
- Packages that a scenario imports without declaring them in `package.json` are not rebuilt.

The tools measure bytes only. Pair a size change that touches runtime code with a runtime measurement of the same before and after states:

- A focused Vitest benchmark (`*.bench.ts`) for the changed function, as described under Rules.
- `benchmarks/client-nav` for client navigation and rendering cost. See `benchmarks/AGENTS.md` for its targets.
- The `browser-nav-benchmark` skill for click-to-paint latency in a real browser, which is local only.

## Rules

- Run one Nx command at a time.
- Use the runner instead of shell chains for environment variables, redirection, exit codes, log tails, and result queries.
- For agent runs, use `pnpm --silent benchmark:bundle-size:run ...` to omit the package-manager command echo.
- The runner sets `CI=1` and `NX_DAEMON=false`. It saves full output in `tests.log` and `measure.log` beside `current.json`.
- If a step fails, the runner stops and prints at most 40 log lines, limited to 8,000 characters. Read the reported log for more detail.
- Quiet stdout does not indicate an Nx hang. Inspect the reported log for progress before applying the Nx reset/retry guardrail.
- Use `--test-projects` for the packages that changed. Pass unit-test file selectors and flags after `--`.
- The runner does not select tests automatically. Keep type tests, performance benchmarks, and e2e tests separate.
- Keep baseline and candidate scenario selections and measurement flags identical. Use a new `--name` for each retained snapshot, or `--overwrite` to replace a scratch snapshot.
- Do not add `--skip-package-builds` after package source changes. The default rebuilds through Nx and preserves valid package caches.
- Track `gzipBytes` first; also inspect `initialGzipBytes`, `rawBytes`, `brotliBytes`, `jsFiles`, and per-file `files`.
- Dist paths use `scenarioDir`/`outDir`, not metric ids: `react-router.minimal` maps to `dist/react-router-minimal/`.
- For tiny changes, measure after each candidate; gzip can move opposite raw bytes.
- To compare against the base branch, use `benchmark:bundle-size:probe`; it builds the base contents of changed packages itself. For a base that differs in build plugins or unpublished build steps, measure the same scenario in a separate worktree and pass its saved `current.json` path to `--baseline`.
- Use history for prior patterns and baselines, not source attribution. It is commit-level data.
- Runtime performance and security may never be sacrificed for bundle size.
- Do not stop after the first verified win. Keep iterating through reasonable local, emitted-JS, and algorithmic candidates until measured regressions, readability, or risk rule out the remaining paths.
- When inlining helpers or simplifying non-obvious logic, preserve readability with a short comment explaining the meaning/invariant, not the mechanics.
- Before inlining or deleting a helper/function, use the TypeScript language-service script to check references: `pnpm ts:symbol-references -- --project <package>/tsconfig.json --file <decl-file> --symbol <name>`. If the helper is used elsewhere, inlining one use is usually not worth it for bundle size unless measurement proves otherwise.
- After deleting the helper, rerun the same command with `--expect-absent` instead of any `--line` and `--column` arguments. Exit 0 confirms that no matching identifier remains in the specified project file. Remaining matches and lookup errors both fail. This does not check other files for dangling references.
- Run unit/types tests for the package being modified plus relevant e2e tests under `e2e/`.
- Continue optimizing until further reductions would make code unreadable/unmaintainable, or no more reductions remain. A user-provided byte target is not required.
- Be willing to make large, risky architectural or algorithmic changes, but only within the runtime, security, readability, maintainability, and test constraints above.
- If you are unsure whether to land a passing change because runtime semantics might change, add unit/e2e tests and/or ask clarifying questions. If codebase exploration can answer the question, explore instead. For each question, provide your recommended answer.
- If runtime performance implications are unclear, add a focused Vitest benchmark (`*.bench.ts`) comparing candidate implementations across realistic and edge-case inputs, like `packages/router-core/tests/closing-tag-detection.bench.ts`; verify implementations produce identical results before `bench()` cases.
- Do not write ad hoc scripts that slice bundles, patch emitted code, or revert hunks by hand. Use `heatmap`, `branch-diff`, and `hunks`, and extend them if they lack a capability.
- If you learn a reusable bundle-size pattern, hit a tooling gap, or lack analysis capability, ask the user before updating this skill or the benchmark scripts.

## Benchmark Rules

- During iteration, pick one bundle-size scenario that is most likely to contain the changed code. Use `react-router.minimal` for router-core and react-router changes by default; use `solid-router.minimal` for solid-router changes, `vue-router.minimal` for vue-router changes, `react-start.minimal` or `react-start.rsbuild.minimal` for React Start changes, and `solid-start.minimal` for Solid Start changes.
- Override the default targeted scenario when code is only pulled into a fuller scenario. For example, if a hook/function is referenced only by `solid-router.full`, iterate on `solid-router.full` instead of `solid-router.minimal`.
- If a change can affect several package families, pick the smallest scenario that imports the shared code for quick iteration, then spot-check the next most likely affected family before finalizing.
- Before finalizing, run the full bundle-size benchmark without `--scenario` and compare all scenarios. Look for outliers/anomalies even when the targeted scenario improved.
- Benchmark the changed mechanism directly, not just the public API around it.
- Keep broad realistic scenarios as smoke/regression coverage; use focused cases for proof.
- Compare baseline and current with the same benchmark file. Use a separate worktree when only implementation should differ.
- Run noisy benchmark families separately with `-t <pattern>`; all-in-one suites can perturb tiny operations.
- For branchy fast paths, include best-case, worst-case, and expected mixed distributions.
- Batch ultra-fast operations inside one benchmark iteration when single calls are dominated by timer/outlier noise.
- Read `hz`, `mean`, `p99`/`p999`, `rme`, and samples together. Do not trust one noisy `hz` value.
- Treat high `rme` or large p999 outliers as directional only; rerun narrower cases before deciding.
- Name cases after the behavior under test so future readers know what result matters.
- Verify correctness before timed cases so benchmarks do not measure invalid or dead paths.

## Attribution Round

Before calling an optimization final, prove which exact production hunks should remain:

1. Snapshot the unoptimized baseline and the full candidate metrics.
2. Split the production diff into logical hunks or dependent hunk groups. Include syntax-only and readability-only edits if they can affect emitted code.
3. Benchmark each independent hunk alone against the same baseline. `pnpm benchmark:bundle-size:hunks --scenario <ids> --files <specs>` gives a fast leave-one-out estimate (the full candidate minus the candidate with that hunk reverted), and `--group <name=specs>` measures a dependent hunk group as one unit. Leave-one-out equals the standalone effect only when hunks do not interact, so when `remainder` is large or hunks interact, measure the hunk alone or the relevant combinations against the baseline with `probe`.
4. For each hunk/group, record bundle metrics and focused performance results when runtime cost could change.
5. Keep only changes that improve bundle size or performance, or are required for correctness/tests/style and do not regress measured results. Revert neutral or harmful optimization-only changes.
6. Rebuild and remeasure the final composed version. It must not be larger or slower than the pre-attribution candidate unless the retained change is explicitly required for correctness or style.

## Optimization Loop

1. Measure the baseline scenario with `--name baseline`.
2. Inspect diff, emitted JS, and per-file sizes. Run `benchmark:bundle-size:heatmap` with `--files` for the package and `--marginal` to rank functions by gzip cost, and `benchmark:bundle-size:branch-diff` to see what the branch already added.
3. Analyze the algorithm before syntax. Identify redundant loops, duplicate branches, repeated scans/slices/lowercasing, allocation-heavy paths, search order, and data-shape choices.
4. Make the smallest behavior-preserving algorithmic edit that removes work or code shape first; use syntax-only edits only after algorithmic candidates are exhausted.
5. Re-measure with `benchmark:bundle-size:probe --scenario <ids> --baseline baseline` after each edit, then confirm with `benchmark:bundle-size:run --baseline baseline`. `probe` rejects Rsbuild scenarios, so measure them with `run` directly. Keep only proven wins.
6. Run package unit/types, relevant e2e, and `git diff --check`.
7. Run the attribution round, then the post-optimization coverage/perf workflow before finalizing.

## Algorithmic Pass

For hot files, split the code into phases and optimize each phase by work removed, not characters removed:

- Parsing/scanning: prefer one pass over helper scans plus substring allocation; keep offsets into source strings when possible.
- Tree/building: fuse identical node-creation branches when the data shape is shared; cache repeated route/options fields in locals.
- Matching/search: preserve priority order, but merge candidate loops only when stack push order stays identical; avoid allocation in suffix/prefix checks unless correctness needs it.
- Extraction/validation: compute params lazily and carry state only where needed; do not reuse partial params across skipped/pathless branches unless covered by tests.
- Sorting/scoring: replace helper calls and comparator ladders only when measured and still readable.
- Sorting/tree post-processing: if a full tree walk only sorts sparse child arrays, record arrays when they become sortable (length reaches 2) during construction, then sort the recorded arrays once.

After each candidate, run focused perf benchmarks before bundle measurement. Reject wins that hide runtime regressions or make invariants hard to audit.

## Post-Optimization Coverage/Perf Workflow

When done optimizing:

1. Spawn 5 subagents to review the optimization diff against existing tests. Ask each to identify missing unit test cases that could fail with the current changes or newly uncovered edge cases, and missing performance benchmarks that could hide regressions.
2. If a possible regression is unclear, ask the user or explore the codebase until the expected behavior is clear.
3. Use their input to add focused unit tests and benchmarks.
4. Commit only the tests/benchmarks/supporting test-script changes.
5. Stash the implementation changes.
6. Run tests, performance benchmarks, and the relevant bundle-size measurement, then write BEFORE results to `RESULT-optimization-{topic}.md`.
7. Pop the implementation changes.
8. Run the same tests, performance benchmarks, and bundle-size measurement, then append AFTER results to the same file.
9. When reviewing benchmark output, consider statistical quality: standard deviation, margin of error, variance/noise, sample count, and percentiles. Re-run or narrow conclusions when results are noisy.
10. Compare BEFORE and AFTER. If anything regressed, iterate until green or revert the regression.

Useful patterns: remove prod-only strings, remove unused exports, flatten wrappers, inline one-use helpers, avoid duplicate literals, improve treeshaking boundaries, simplify branches after preserving behavior.

## DCE And Annotations

Rolldown removes code only when unused and side-effect-free. Property reads may trigger getters; storage/global access can observe or throw.

| Annotation                                | Valid                                                                       | Unsafe                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `/* @__PURE__ */ call()`                  | immediately before a call/new expression whose unused result can be dropped | declarations, property reads, setup, storage, DOM/history/listener code            |
| `/* @__NO_SIDE_EFFECTS__ */ function f()` | every call of the function is side-effect-free                              | functions touching globals, storage, DOM, history, subscriptions, warnings, caches |
| `sideEffects`/module flags                | module has no import-time effects when unused                               | CSS, polyfills, storage hydration, DOM/history setup                               |

## Red Flags

- Using package `test:build` as a size proxy.
- Trusting source bytes or raw bytes instead of measured `gzipBytes`.
- Inspecting `dist/<metric-id>` instead of `dist/<scenarioDir>`.
- Adding DCE annotations to effectful code because the byte target is small.
- Skipping behavior or benchmark tests because the change is “only bundle size.”
- Skipping hunk-level attribution and keeping changes only because the full candidate improved.
- Trading runtime performance, security, readability, or maintainability for bytes.

## Meta work

If you need to work on the bundle size measurements / workflow themselves,
read `benchmarks/bundle-size/README.md`
