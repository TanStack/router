#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { signed } from './attribution.mjs'
import { baseOverlay, repoRoot } from './git-diff.mjs'
import {
  buildPackageVariants,
  buildWorkingTreeVariants,
  measureScenarioVariant,
  resolveVariantScenarios,
  sameScenarioPackageDirs,
} from './variants.mjs'

const usage = `Usage: pnpm benchmark:bundle-size:probe --scenario <ids> [options]

Measures the working tree against a base revision without Nx or package
declaration builds. Packages with source changes that the scenarios use are
built twice (base and working tree, cached by content); every other package
uses its existing dist/.

  --scenario <ids>        Comma-separated Vite scenarios (required)
  --base <ref>            Base ref; the merge-base with HEAD is used (default: origin/main)
  --paths <pathspecs>     Comma-separated git pathspecs to diff (default: packages)
  --baseline <name|file>  Compare against a saved snapshot (a run or probe --name
                          result, or a current.json path) instead of building the base
  --name <name>           Save the working tree measurement as a named snapshot
                          in <results-dir>/runs/<name>/current.json
  --overwrite             Replace an existing --name snapshot
  --results-dir <dir>     Results root for run names (default: benchmarks/bundle-size/results)
  --json                  Print JSON
`

/**
 * @param {string} resultsRoot
 * @param {string} value run name or JSON file path
 */
function snapshotPath(resultsRoot, value) {
  if (/[/\\]|\.json$/i.test(value)) {
    return path.resolve(value)
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value)) {
    throw new Error(
      'Run names must start with a letter or digit and contain only letters, digits, hyphens, or underscores.',
    )
  }
  return path.join(resultsRoot, 'runs', value, 'current.json')
}

/** @param {string} file */
function readBaseline(file) {
  const metrics = JSON.parse(fs.readFileSync(file, 'utf8')).metrics
  if (!Array.isArray(metrics) || metrics.length === 0) {
    throw new Error(`Baseline contains no metrics: ${file}`)
  }
  return new Map(
    metrics.map((/** @type {any} */ metric) => [metric.id, metric]),
  )
}

async function main() {
  const { values } = parseArgs({
    allowPositionals: false,
    options: {
      scenario: { type: 'string' },
      base: { type: 'string', default: 'origin/main' },
      paths: { type: 'string' },
      baseline: { type: 'string' },
      name: { type: 'string' },
      overwrite: { type: 'boolean' },
      'results-dir': { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }

  const scenarios = resolveVariantScenarios(values.scenario)
  const log = (/** @type {string} */ message) => console.error(message)
  const started = performance.now()
  const resultsRoot = values['results-dir']
    ? path.resolve(values['results-dir'])
    : path.join(repoRoot, 'benchmarks/bundle-size/results')
  const baseline = values.baseline
    ? readBaseline(snapshotPath(resultsRoot, values.baseline))
    : undefined
  if (values.overwrite && values.name === undefined) {
    throw new Error('--overwrite requires --name.')
  }
  const savePath =
    values.name === undefined
      ? undefined
      : snapshotPath(resultsRoot, values.name)
  if (savePath && !values.overwrite && fs.existsSync(savePath)) {
    throw new Error(
      `Named run already exists: ${values.name}. Pass --overwrite to replace it.`,
    )
  }
  const { base, changes, packageDirs, currentDirs } =
    await buildWorkingTreeVariants({
      ref: values.base,
      scenarios,
      paths: values.paths,
      log,
    })
  let baseDirs
  if (!baseline) {
    log('base packages:')
    baseDirs = await buildPackageVariants(
      packageDirs,
      baseOverlay(changes),
      log,
    )
  }

  const rows = []
  const metrics = []
  for (const scenario of scenarios) {
    const current = await measureScenarioVariant({
      scenario,
      packageOutDirs: currentDirs,
      label: 'probe-current',
    })
    const before = baseline
      ? baseline.get(scenario.id)
      : sameScenarioPackageDirs(
            scenario,
            currentDirs,
            /** @type {Map<string, string>} */ (baseDirs),
          )
        ? current
        : await measureScenarioVariant({
            scenario,
            packageOutDirs: /** @type {Map<string, string>} */ (baseDirs),
            label: 'probe-base',
          })
    metrics.push({
      id: scenario.id,
      rawBytes: current.rawBytes,
      gzipBytes: current.gzipBytes,
      brotliBytes: current.brotliBytes,
      initialRawBytes: current.initialRawBytes,
      initialGzipBytes: current.initialGzipBytes,
      initialBrotliBytes: current.initialBrotliBytes,
      jsFiles: current.jsFiles,
      initialJsFiles: current.initialJsFiles,
      files: current.files,
    })
    rows.push({
      id: scenario.id,
      baseline: before?.gzipBytes,
      current: current.gzipBytes,
      delta: before ? current.gzipBytes - before.gzipBytes : undefined,
      initialDelta: before
        ? current.initialGzipBytes - before.initialGzipBytes
        : undefined,
      rawDelta: before ? current.rawBytes - before.rawBytes : undefined,
      brotliDelta: before
        ? current.brotliBytes - before.brotliBytes
        : undefined,
    })
  }
  log(`done in ${((performance.now() - started) / 1000).toFixed(1)}s`)
  if (savePath) {
    fs.mkdirSync(path.dirname(savePath), { recursive: true })
    fs.writeFileSync(
      savePath,
      JSON.stringify(
        {
          generatedBy: 'benchmark:bundle-size:probe',
          generatedAt: new Date().toISOString(),
          base,
          packages: packageDirs,
          metrics,
        },
        null,
        2,
      ) + '\n',
    )
    log(`saved: ${path.relative(process.cwd(), savePath)}`)
  }

  if (values.json) {
    process.stdout.write(
      JSON.stringify({ base, packages: packageDirs, rows }, null, 2) + '\n',
    )
    return
  }
  for (const row of rows) {
    process.stdout.write(
      `${row.id} ${row.baseline ?? 'n/a'} -> ${row.current} (${signed(row.delta)}) initial=${signed(row.initialDelta)} raw=${signed(row.rawDelta)} brotli=${signed(row.brotliDelta)}\n`,
    )
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
