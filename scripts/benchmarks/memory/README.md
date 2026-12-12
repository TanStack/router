# Compare two saved CodSpeed memory runs

From the repository root, with Node from `.nvmrc`:

```sh
node scripts/benchmarks/memory/compare.mjs <directory> <baseline-run-id> <head-run-id>
node --test scripts/benchmarks/memory/compare.test.mjs
```

Use distinct CodSpeed run IDs from the run URLs or the action's `run-id`,
not commit hashes, branch names or GitHub Actions IDs.

## Save the four public responses

For each ID, POST the two queries below to the
[runner's GraphQL endpoint](https://github.com/CodSpeedHQ/codspeed/blob/v5.8.1/src/config.rs#L8)
(`https://gql.codspeed.io/`) with `Content-Type: application/json`. No token
is needed for this public repository. Use the linked query text as `query`
and include `"owner": "TanStack", "name": "router"` in `variables`.
Save each JSON response unchanged outside the checkout:

- [FetchLocalRun](https://raw.githubusercontent.com/CodSpeedHQ/codspeed/v5.8.1/src/queries/FetchLocalRun.gql): set `runId` to this ID. Save as `<id>.json`.
- [CompareRuns](https://raw.githubusercontent.com/CodSpeedHQ/codspeed/v5.8.1/src/queries/CompareRuns.gql): set `headRunId` to this ID and `baseRunId` to the other ID. Save as `<id>.comparison.json`.

Both runs need to appear as a comparison head to check for skipped results.
Only the IDs passed to the command determine the direction of growth.
Stop on HTTP or GraphQL errors, including rate limits.

The command is offline. It doesn't download results, run benchmarks or upload
anything. The action's logs, Vitest placeholders, CLI `--json` events and PR
tables aren't these exports. The runner doesn't provide a CLI to retrieve
these files for past runs. If you don't have both responses for each run,
you can't establish freshness from the raw numbers alone.

## Interpret the comparison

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
