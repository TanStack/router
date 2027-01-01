# Benchmarks

Read the relevant README before running benchmarks. Compare baseline and candidate with the same workload and production builds; add a focused case when existing scenarios miss the changed mechanism. Keep workloads and benchmark names stable for historical comparisons.

| Changed behavior                           | Guide                                | Nx project                                               |
| ------------------------------------------ | ------------------------------------ | -------------------------------------------------------- |
| Headless TanStack Router core hot paths    | [router-core](router-core/README.md) | `@benchmarks/router-core`                                |
| Standalone TanStack Router nav/render CPU  | [client-nav](client-nav/README.md)   | `@benchmarks/client-nav`                                 |
| TanStack Start request/SSR CPU             | [ssr](ssr/README.md)                 | `@benchmarks/ssr`                                        |
| Client/server retention and allocations    | [memory](memory/README.md)           | `@benchmarks/memory-client`, `@benchmarks/memory-server` |
| Start server's maximum requests per second | [ssr-load](ssr-load/README.md)       | local only: `pnpm benchmark:ssr-load` (never CI)         |
| Real-browser click → paint, frames, chunks | [browser-nav](browser-nav/README.md) | local only: `pnpm -s benchmark:browser-nav` (never CI)   |

For [local CPU results](README.md#local-cpu-benchmarks), use `pnpm benchmark:router-core`, `pnpm benchmark:client-nav` or `pnpm benchmark:ssr` from the repo root. Pass an exact benchmark file and/or `-t 'test name regex'` to these scripts, not through Nx. They build through Nx and print Vitest measurements even with summary output. Plain memory runs print the result of every `retained` benchmark; the `peak` ones only smoke-test and require CodSpeed. Client navigation benchmarks do not cover TanStack Start hydration or client server-function calls.

Check `node benchmarks/with-machine.ts status` before heavy local work. Browser-nav, ssr-load, local CPU, bundle builds/variant tools and memory flame scripts [coordinate automatically](README.md#coordinating-local-work). Wrap competing raw installs, builds and direct memory runs with `node benchmarks/with-machine.ts <install|build|memory> -- …` (put `env CI=1` after `--`). Leave ordinary development and read-only commands unwrapped.

For [paired CPU comparisons](README.md#comparing-two-revisions-locally), use `pnpm benchmark:compare router-core --baseline origin/main --candidate HEAD --filter navigation --replicas 6` or select a `client-nav` or `ssr` workload. Both revisions run the committed HEAD harness. Report paired intervals and verdicts, including inconclusive cases.

Use `node benchmarks/local-cpu-doctor.ts` for read-only diagnostics before installing or measuring. [Calibrate](README.md#calibrating-local-cpu-comparisons) with `pnpm benchmark:compare router-core --selftest` on a new machine or after changing the runner. Don't use a failed or inconclusive calibration as evidence of equivalence.

Use `coreBench`, `navigationBench` or `ssrBench` for [dual-series benchmarks](README.md#manual-walltime-profiling). Keep walltime manual-only on non-default branches.

Run `vitest bench` directly only with `--mode benchmark`, as the Nx targets do. Vitest 5 otherwise uses Vite's `test` mode, where vite-plugin-solid injects a jest-dom setup file that benchmark packages cannot resolve.

For real-browser navigation timing (frame scheduling, chunk loading, paint), use the [browser-nav-benchmark skill](../.agents/skills/browser-nav-benchmark/SKILL.md).

For bundle-size work, follow the full optimization skill required by the root guide. Full API fixtures are maintained manually: when public hooks/components change, update matching `bundle-size/scenarios/*-full/src/routes/__root.tsx` fixtures. Save baseline results separately because each run overwrites `bundle-size/results/current.json`.

Report [minified client JS](bundle-size/README.md#interpreting-results) on initial load and across all chunks, with Brotli then gzip transfer deltas for each. Explain growth and mixed results. Small compression shifts can depend on the fixture; investigate consistent, meaningful transfer regressions instead of tuning for a compressor.
