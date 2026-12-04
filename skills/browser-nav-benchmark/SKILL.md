---
name: browser-nav-benchmark
description: Use when a TanStack Router change can affect click-to-paint latency in a real browser, including frame scheduling, deferred tasks after input, code-split route/loader chunks, cold or HTTP-cached chunk loading, CPU or network throttling, or Element Timing/INP/soft-navigation behavior. Local only, never CI.
---

# Browser navigation benchmark

`benchmarks/browser-nav` builds a baseline and a candidate TanStack Router,
then clicks real `<Link>`s in Chromium with Playwright, interleaved ABBA. It
reports click → new route painted, with confidence intervals and verdicts. It
catches what the jsdom/CodSpeed suite (`benchmarks/client-nav`) cannot:

- a loader or render that slips past the next frame, like #9064;
- chunk loading in three states (cold, HTTP-cached, already imported);
- the effect of route code-splitting kinds;
- paint versus commit timing.

Full documentation: [benchmarks/browser-nav/README.md](../../benchmarks/browser-nav/README.md).
Design and review history: [HARNESS-PLAN.md](../../benchmarks/browser-nav/HARNESS-PLAN.md).

## When to use

- Changes to navigation, loading, lazy routes, `lazyFn`, code splitting
  (router-plugin), the Transitioner/commit path, or anything that adds a task,
  `await`, or timer between a click and the route render.
- Claims like "this makes navigation faster" that need real-browser evidence.
- Pure CPU cost of router internals: prefer `benchmarks/client-nav` (CodSpeed),
  and use this harness as a cross-check.

## Commands

| Need                                    | Command                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| Check the harness works on this machine | `pnpm -s benchmark:browser-nav selftest`                                             |
| Plan and runtime estimate only          | `pnpm -s benchmark:browser-nav --dry-run`                                            |
| Inner loop, one scenario                | `pnpm -s benchmark:browser-nav --scenario split-matrix --quick --json`               |
| Full A/B vs merge-base with origin/main | `pnpm -s benchmark:browser-nav`                                                      |
| Gate on regressions                     | `pnpm -s benchmark:browser-nav --fail-on-regression` (exit 3)                        |
| Compare against an uncommitted state    | `pnpm -s benchmark:browser-nav pin before`, edit, `… --baseline pinned:before`       |
| Network presets (cold chunk loads only) | `pnpm -s benchmark:browser-nav --scenario split-matrix --net fast4g,slow4g --quick`  |
| CPU throttling                          | `pnpm -s benchmark:browser-nav --cpu 1,4`                                            |
| Work vs waiting (trace)                 | `pnpm -s benchmark:browser-nav --scenario split-matrix --quick --trace`              |
| Human debugging in DevTools             | `pnpm -s benchmark:browser-nav manual` (headed Chrome, overlay, `tsr:*` User Timing) |

Baselines can be `merge-base` (default), any git ref, `pinned:<name>`, `worktree`, or `path:<dir>`.
Exit codes: 0 completed, 1 failure, 2 usage, 3 regression with `--fail-on-regression`.

## Reading results

- Primary metrics are warm `paint` (Element Timing, click → new route
  painted) and warm `commit` (DOM committed). With CPU throttling, only
  `commit`. Verdicts are per step: `same`, `FASTER`, `SLOWER`, or
  `INCONCLUSIVE`.
- `loaderAfterFrame` going from 100% to 0% means a loader no longer waits for
  a frame (the #9064 signature). Use `paint` against `busy`/`workToCommit`
  (from `--trace`) to tell extra work from waiting.
- The per-step table shows which code-splitting kind changed. The within-build
  table shows what each kind costs compared with the unsplit `none` route.
- INP and soft-navigation paint can miss one-frame route delays. Do not judge
  navigation latency by them.
- `INCONCLUSIVE` usually means machine load or too few replicas. Rerun with
  more `--replicas` on a quieter machine rather than reporting a guess.

## Rules

- Never add the harness to CI, `test:ci`, or benchmark workflows. Only its
  `test:types` and `test:unit` targets run in CI.
- Run measuring commands one at a time; the CLI also takes a machine-wide
  lock. Mention the load warning when reporting results.
- Report the Markdown from `results/<timestamp>/result.md` (gitignored), with
  baseline and candidate descriptions. Do not commit results.
- After editing scenario routes, run `pnpm -s benchmark:browser-nav generate`
  instead of editing `routeTree.gen.ts`.
- Harness code runs via Node type stripping: erasable TypeScript only, and
  `.ts` import specifiers.
