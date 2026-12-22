---
name: browser-nav-benchmark
description: Use to run, calibrate, interpret or report TanStack Router browser-nav benchmarks, or when a change can affect click-to-paint latency, staying layouts, isFetching, frame scheduling, code-split routes/loaders, caching, throttling, search/hash/loaderDeps, preloading, interrupted navigations, redirects, router.navigate(), Element Timing, INP or soft navigations. Local only, never CI.
---

# Browser navigation benchmark

`benchmarks/browser-nav` builds a baseline and a candidate TanStack Router,
then interleaves trusted Playwright clicks in Chromium (ABBA/BAAB). It
measures when the destination heading commits and paints, not when the
whole page finishes rendering or when a user sees the pixels. It
catches what the jsdom/CodSpeed suite (`benchmarks/client-nav`) cannot:

- a loader or render that slips past the next frame, like #9064;
- chunk loading in three states (cold, HTTP-cached, already imported);
- the effect of route code-splitting kinds;
- paint versus commit timing;
- opt-in scenarios for search and hash changes with and without `loaderDeps`,
  interrupted navigations (with the superseded loader's abort), intent and
  viewport preloading at several hover dwells, `router.navigate()`,
  redirects, form submits, back/forward, and default caching.

Read [the guide and worked example](../../benchmarks/browser-nav/README.md#reading-a-run) before reporting a result.

## When to use

- Changes to navigation, loading, lazy routes, `lazyFn`, code splitting
  (router-plugin), the Transitioner/commit path, or anything that adds a task,
  `await`, or timer between a click and the route render.
- Claims like "this makes navigation faster" that need real-browser evidence.
- Pure CPU cost of router internals: prefer `benchmarks/client-nav` (CodSpeed),
  and use this harness as a cross-check.

## Choose the experiment first

1. State the suspected delay, the step that exercises it, and the endpoint
   that would demonstrate it. Use `layouts` for staying parent guards,
   `links-heavy` for active-link updates, `links-fetch` for their overlap
   with a loader, `split-matrix` for chunk scheduling, and `swr` for cached
   revisits. A link count is not a proxy for layout commits. If no scenario
   exercises the mechanism, add an opt-in one.
2. Check `node benchmarks/with-machine.ts status`. The CLI shares the
   [local benchmark lock](../../benchmarks/README.md#coordinating-local-work)
   with CPU, memory flame and size scripts. Wrap competing installs and builds. Pin the
   baseline before editing if it isn't a Git revision. Use the same harness,
   workload, browser mode, CPU and network settings for both arms.
3. On a new host/browser, after instrumentation changes, or if results look
   suspicious, run `bench selftest --trace` first. A/A checks for false
   differences. One injected frame should delay paint without a frame of
   work. A 3 ms spin should add about 3 ms to both commit and busy time.
   The control is the unsplit warm `none` step. A failure invalidates the
   experiment: inspect the log, load and traces; don't tune thresholds to
   pass. Calibration neither corrects scores nor proves a speedup.
4. Use `--quick` to investigate. Confirm the chosen steps without it.
   Use 1x to check frame scheduling and 4x to magnify CPU cost. Repeat with
   more **even** replicas, not just more laps, if precision is insufficient.
   Keep contrary and inconclusive results; do not select the best run.

## Commands

`bench` below stands for `node benchmarks/browser-nav/src/cli.ts`, run from
the repo root. It is the cleanest invocation for agents; `pnpm -s
benchmark:browser-nav` is equivalent but still prints a banner on stderr.

| Need                                    | Command                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| Calibrate timing and renderer work      | `bench selftest --trace`                                                   |
| Staying layouts at normal and 4x CPU    | `bench --scenario layouts --cpu 1,4 --trace`                               |
| Plan and runtime estimate only          | `bench --dry-run`                                                          |
| Inner loop, one scenario                | `bench --scenario split-matrix --quick --json`                             |
| Default scenarios vs merge-base         | `bench` (`split-matrix` and `links-heavy` only)                            |
| Gate on regressions                     | `bench --fail-on-regression` (exit 3)                                      |
| Compare against an uncommitted state    | `bench pin before`, edit, `bench --baseline pinned:before`                 |
| Opt-in scenarios                        | `bench --scenario search,interrupt,preload,entry` (`bench list` shows all) |
| Network presets (cold chunk loads only) | `bench --scenario split-matrix --net fast4g,slow4g --quick`                |
| CPU throttling                          | `bench --cpu 1,4`                                                          |
| Work vs waiting (trace, every state)    | `bench --scenario split-matrix --quick --trace`                            |
| Human debugging in DevTools             | `bench manual` (headed Chrome, overlay, `tsr:*` User Timing)               |
| Compare browser modes, same build       | `bench --baseline X --candidate X --browser-mode headless,headed`          |

Baselines can be `merge-base` (default), any git ref, `pinned:<name>`, `worktree`, or `path:<dir>`.
`--no-build` refuses a worktree build that no longer matches its sources.

Exit codes: 0 completed, 1 failure, 2 usage error or invalid scenario, 3
regression with `--fail-on-regression`, 4 machine too busy. Before building
and before every replica, the CLI waits up to `--load-wait` seconds (default 120) for CPU use to drop below `--max-busy` (default 50%), then gives up
with exit 4 (finished sections are still written, marked "Stopped early").
On exit 4, wait and retry; use `--allow-load` only if noisy
numbers are acceptable, and say so when reporting.

## Read results in this order

1. Check `result.md` and `result.json`: actual variant descriptions and
   `builds` hashes, `stoppedEarly`, CPU busy range, frame intervals, mode,
   `issues` and outliers. Identical JS is an A/A. A missing marker, wrong
   fetch state, different browser modes or an incomplete run cannot support
   a clean code comparison. Use headless Chromium, not `headless-shell`.
2. Start with `*` rows. At 1x these are warm per-step `paint` and `commit`;
   with CPU throttling or `links-heavy`, only `commit`. Network runs gate
   solely on aggregate `cold.paint`. A successful exit is not a verdict.
   Never compare cold (network), cached (HTTP cache) and warm (already
   imported) as if they were the same workload.
3. Report candidate minus baseline in ms, the paired 95% interval, and the
   printed verdict. `same` means inside the noise band, not identical.
   `INCONCLUSIVE` proves neither a win nor equivalence. Trust the verdict
   over the sign, percentage or interval alone: Holm correction is separate
   for gates, other aggregates and other steps. Check retained steps and
   click coverage, especially for thresholded Event Timing and traces.
4. Explain the difference. `commit` is the marker's layout effect, `paint`
   its Element Timing paint, `present` a later presentation timestamp.
   Earlier commit with `same` paint means earlier DOM work, not an earlier
   visible frame. Check `firstRaf`, `loaderAfterFrame`, `chunkStart` and
   loader end in the same step. `staleFrame` is an aggregate. To diagnose
   one step, filter `cells[].arms[].records` by variant (on the arm), state
   and step, then count `firstRaf < commit` where both times are present.
   That counts callbacks, not missed paints. A negative preload time is
   before the click. Missing abort/settlement times are unknown, not zero.
5. With `--trace`, `busy` counts renderer tasks from click to marker paint.
   `workToCommit` ends at the click's **browser frame** commit, not the
   marker's DOM commit. Do not subtract the two. A paint shift of one
   measured frame with little change in `busy` suggests waiting; inspect
   the corresponding trace before assigning a cause. `softNav` may see an
   active link first. `clickDuration` (formerly `inp`) is a rounded click
   event, **not page INP**. Neither replaces destination paint.

## Reporting

Use this format: **baseline → candidate; scenario/step and cache state;
mode, CPU/network, frame interval, replicas × laps and CPU busy range;
commit and paint deltas [95% CI] with verdicts; limitations.** Include
regressions even if another metric improved. Cite the local `result.md`
and exact command. Keep raw JSON/traces local. Don't reuse historical
measurements across collector changes: rerun both builds together.

## Rules

- Never add the harness to CI, `test:ci`, or benchmark workflows. Only its
  `test:types` and `test:unit` targets run in CI.
- Run measuring commands one at a time; the CLI also takes a machine-wide
  lock. Mention the recorded CPU load when reporting results.
- Report the Markdown from `results/<timestamp>/result.md` (gitignored), with
  baseline and candidate descriptions. Do not commit results.
- After editing scenario routes, run `bench generate` instead of editing
  `routeTree.gen.ts`. New scenarios are discovered from
  `scenarios/*/scenario.ts` and validated at startup.
- Harness code runs via Node type stripping: erasable TypeScript only, and
  `.ts` import specifiers.
