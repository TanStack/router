import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import {
  BENCHMARK_NAME,
  historyEntries,
  parseMaybeDataJs,
} from './history-data.mjs'
import { SCENARIOS } from './measure.mjs'
import { metricKeys } from './metrics.mjs'

/**
 * Return the published measurement of the full commit SHA `sha` when it has
 * every metric of every scenario, so CI does not build that commit again.
 * Abbreviated or partial backfills never qualify.
 * @param {any} history
 * @param {string} sha
 */
export function recordedBaseline(history, sha) {
  const entry = history?.entries?.[BENCHMARK_NAME]?.findLast(
    (/** @type {any} */ point) => point.commit?.id === sha,
  )
  if (!entry) {
    return undefined
  }
  const [{ metrics }] = historyEntries({
    entries: { [BENCHMARK_NAME]: [entry] },
  })
  const complete =
    SCENARIOS.every(({ id }) => metrics.has(id)) &&
    [...metrics.values()].every((metric) =>
      metricKeys.every((key) => Number.isFinite(metric[key])),
    )
  return complete
    ? { source: 'history', sha, metrics: [...metrics.values()] }
    : undefined
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const { values } = parseArgs({
    options: {
      history: { type: 'string' },
      sha: { type: 'string' },
      output: { type: 'string' },
    },
  })
  if (!values.history || !values.sha || !values.output) {
    throw new Error('Expected --history, --sha and --output')
  }
  const history = parseMaybeDataJs(fs.readFileSync(values.history, 'utf8'))
  const baseline = recordedBaseline(history, values.sha)
  if (baseline) {
    fs.writeFileSync(values.output, JSON.stringify(baseline))
    console.log(`Reusing the published bundle sizes of ${values.sha}.`)
  } else {
    console.log(`No complete published bundle sizes for ${values.sha}.`)
  }
}
