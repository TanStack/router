---
name: browser-nav-benchmark
description: Use when a TanStack Router change can affect click-to-paint latency in a real browser, including frame scheduling, deferred tasks after input, code-split route/loader chunks, cold or HTTP-cached chunk loading, CPU or network throttling, search/hash/loaderDeps changes, preloading, interrupted navigations, redirects, router.navigate(), or Element Timing/INP/soft-navigation behavior. Local only, never CI.
---

# Browser navigation benchmark

`benchmarks/browser-nav` builds a baseline and a candidate TanStack Router,
then clicks real `<Link>`s in Chromium with Playwright, interleaved ABBA. It
reports click → new route painted, with confidence intervals and verdicts. It
catches what the jsdom/CodSpeed suite (`benchmarks/client-nav`) cannot:

- a loader or render that slips past the next frame, like #9064;
- chunk loading in three states (cold, HTTP-cached, already imported);
- the effect of route code-splitting kinds;
- paint versus commit timing;
- opt-in scenarios for search and hash changes with and without `loaderDeps`,
  interrupted navigations (with the superseded loader's abort), intent and
  viewport preloading at several hover dwells, `router.navigate()`,
  redirects, form submits, back/forward, and default caching.

Full documentation: [benchmarks/browser-nav/README.md](../../benchmarks/browser-nav/README.md).

## When to use

- Changes to navigation, loading, lazy routes, `lazyFn`, code splitting
  (router-plugin), the Transitioner/commit path, or anything that adds a task,
  `await`, or timer between a click and the route render.
- Claims like "this makes navigation faster" that need real-browser evidence.
- Pure CPU cost of router internals: prefer `benchmarks/client-nav` (CodSpeed),
  and use this harness as a cross-check.

## Commands

`bench` below stands for `node benchmarks/browser-nav/src/cli.ts`, run from
the repo root. It is the cleanest invocation for agents; `pnpm -s
benchmark:browser-nav` is equivalent but still prints a banner on stderr.

| Need                                    | Command                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| Check the harness works on this machine | `bench selftest`                                                           |
| Plan and runtime estimate only          | `bench --dry-run`                                                          |
| Inner loop, one scenario                | `bench --scenario split-matrix --quick --json`                             |
| Full A/B vs merge-base with origin/main | `bench`                                                                    |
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

## Reading results

- Primary metrics are warm `paint` (Element Timing, click → new route
  painted) and warm `commit` (DOM committed). With CPU throttling, only
  `commit`. Verdicts are per step: `same`, `FASTER`, `SLOWER`, or
  `INCONCLUSIVE`.
- `loaderAfterFrame` going from 100% to 0% means a loader no longer waits for
  a frame (the #9064 signature). Use `paint` against `busy`/`workToCommit`
  (from `--trace`) to tell extra work from waiting.
- Verdicts are Holm-adjusted within three families per section (aggregate,
  gating per-step rows marked `*`, other per-step rows), so chance hits in
  A/A runs become `INCONCLUSIVE`. A small real effect may need more
  `--replicas`.
- The timeline table (median ms after the click of navigate, loader start,
  chunk request start/end, loader end, commit, first frame, paint) shows
  where a navigation spends its time, e.g. a chunk waterfall behind
  `beforeLoad` (`chunkStart`).
- The per-step table shows which code-splitting kind changed. The within-build
  table shows what each kind costs compared with the unsplit `none` route.
- The default browser mode is new headless (60 Hz, GPU). In headed mode on
  a 120 Hz display, the frame interval halves, so waits for a frame halve,
  but work and loader time do not: total `paint` latency depends on the
  navigation. `present`/`inp` also include a per-launch display latency. Compare A/B results
  within one mode only, and state effects in frames. Never use
  `headless-shell` for results.
- INP and soft-navigation paint can miss one-frame route delays. Do not judge
  navigation latency by them.
- `INCONCLUSIVE` usually means machine load or too few replicas. Check the
  "CPU busy per replica" header and the hot-replica note, then rerun with
  more `--replicas` on a quieter machine rather than reporting a guess.
- In the timeline, `preload`/`preload end` show when the clicked path was
  preloaded (negative: before the click), and `prev abort`/`prev end` when an
  interrupted navigation's loader was aborted and settled.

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
