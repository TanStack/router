# Compare two saved CodSpeed memory runs

From the repository root, with Node from `.nvmrc`:

```sh
node scripts/benchmarks/memory/compare.mjs <directory> <baseline-run-id> <head-run-id>
node --test scripts/benchmarks/memory/compare.test.mjs
```

Use distinct CodSpeed run IDs from the run URLs or the action's `run-id`,
not commit hashes, branch names or GitHub Actions IDs. For **each** ID,
put two saved, unmodified JSON responses for `TanStack/router` in the directory:

- `<id>.json`: [FetchLocalRun](https://github.com/CodSpeedHQ/codspeed/blob/v5.8.1/src/queries/FetchLocalRun.gql) with `runId` set to that ID.
- `<id>.comparison.json`: [CompareRuns](https://github.com/CodSpeedHQ/codspeed/blob/v5.8.1/src/queries/CompareRuns.gql) with that ID as `headRunId`. Its base does not determine the comparison here.

The command is offline. It doesn't download results, run benchmarks or upload
anything. The action's logs, Vitest placeholders, CLI `--json` events and PR
tables aren't these exports. The runner doesn't provide a CLI to retrieve
these files for past runs. If you don't have both responses for each run,
you can't establish freshness from the raw numbers alone.

CodSpeed can [fill missing results from a baseline](https://codspeed.io/docs/features/partial-runs).
The script checks each head for skipped or missing results and matching peak
bytes across all [18 client and 30 server workloads](../../../benchmarks/memory/README.md).
It filters out CPU results and rejects partial, ignored or archived workloads
and result issues other than missing flamegraphs. The exports don't identify
the originating run of each allocation counter or prove the harness and
machines matched. Use trusted exports from successful, comparable runs only.

When interpreting separate local controls, account for the provider's full
[`getV8Flags`](https://github.com/CodSpeedHQ/codspeed-node/blob/v6.1.1/packages/core/src/introspection.ts#L19-L50)
profile, including `--predictable-gc-schedule`, as well as the
[worker overrides](../../../benchmarks/memory/runtime.ts). The memory guide's
flag list is only a subset. A different GC schedule can hide a peak change.

Each cell shows `baseline -> head (growth)` using `100 * (head - baseline) / baseline`.
Positive percentages mean **more** native bytes or allocation calls, not
CodSpeed efficiency or evidence of a retained JavaScript heap.
