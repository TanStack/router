#!/usr/bin/env node

import path from 'node:path'
import { parseArgs } from 'node:util'

import {
  formatTable,
  normalizeMapSources,
  readMappedSources,
} from './attribution.mjs'
import { byRawSize, metricKeys, metricLabels, signed } from './metrics.mjs'
import {
  baseOverlay,
  currentOverlay,
  parseFileSpecs,
  repoRoot,
} from './git-diff.mjs'
import {
  createUnits,
  parseGroup,
  unboundValueNames,
  undeclaredAfterRevert,
} from './units.mjs'
import {
  buildPackageVariant,
  buildPackageVariants,
  collectVariantChanges,
  measureScenarioVariant,
  resolveVariantScenarios,
  sameScenarioPackageDirs,
} from './variants.mjs'

const usage = `Usage: pnpm benchmark:bundle-size:hunks --scenario <ids> [options]

Leave-one-out attribution: reverts each changed hunk (or file) on its own,
rebuilds the affected package and the scenarios, and ranks changes by initial
then total raw bytes. Contributions may not sum to the total delta because
changes interact through minification and compression.

  --scenario <ids>      Comma-separated Vite scenarios (required)
  --base <ref>          Use the merge-base with HEAD instead of automatic selection
                        (stacked PR parent, otherwise merge-base with origin/main)
  --paths <pathspecs>   Comma-separated git pathspecs to diff (default: packages)
  --files <specs>       Comma-separated glob[:from[-to]] specs selecting which
                        changes to test, e.g. 'packages/router-core/src/**' or
                        'packages/react-router/src/link.tsx:100-180' (lines in
                        the working tree file). Alias: --source (default: all)
  --group <name=specs>  Revert every hunk selected by specs together as one
                        unit, e.g. --group 'rename=packages/a/src/x.ts:10-12,packages/a/src/y.ts'.
                        Repeatable. Each group must select at least one hunk
                        and cannot share a hunk with another group. Groups
                        ignore --files and are checked before any builds.
                        Only ungrouped hunks are tested separately.
  --by <unit>           hunk or file: unit for the ungrouped changes (default: hunk)
  --unified <n>         Diff context lines (default: 3). Git joins edits with
                        up to 2n unchanged lines between them. Use --unified 0
                        to separate edits with at least one unchanged line.
  --include-unbundled   Also test files absent from both base and current
                        source maps (e.g. re-exports)
  --brotli              Measure Brotli for each rebuild as well as raw and gzip
  --json                Print JSON
`

/**
 * First meaningful line of a build error.
 * @param {unknown} caught
 */
function errorSummary(caught) {
  const lines = (caught instanceof Error ? caught.message : String(caught))
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return (
    lines.find((line) => !/^Build failed/.test(line)) ||
    lines[0] ||
    'build failed'
  ).slice(0, 200)
}

export function summarizeHunks(totals, rows) {
  const firstId = totals.keys().next().value
  rows.sort((a, b) => {
    if (a.error || b.error) {
      return Number(!!a.error) - Number(!!b.error)
    }
    return byRawSize(a.metrics[firstId], b.metrics[firstId])
  })
  return Array.from(totals, ([id, { base, current }]) => {
    const metrics = Object.fromEntries(
      Object.keys(current).map((key) => {
        const sumOfContributions = rows.reduce(
          (sum, row) => sum + (row.metrics[id]?.[key] ?? 0),
          0,
        )
        const delta = current[key] - base[key]
        return [
          key,
          {
            base: base[key],
            current: current[key],
            delta,
            sumOfContributions,
            remainder: delta - sumOfContributions,
          },
        ]
      }),
    )
    // Keep the original top-level summary fields in total gzip bytes.
    return { id, metrics, ...metrics.gzipBytes }
  })
}

async function main() {
  const { values } = parseArgs({
    allowPositionals: false,
    options: {
      scenario: { type: 'string' },
      base: { type: 'string' },
      paths: { type: 'string' },
      files: { type: 'string' },
      source: { type: 'string' },
      group: { type: 'string', multiple: true },
      by: { type: 'string', default: 'hunk' },
      unified: { type: 'string', default: '3' },
      'include-unbundled': { type: 'boolean' },
      brotli: { type: 'boolean', default: false },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  const by = values.by
  if (by !== 'hunk' && by !== 'file') {
    throw new Error('--by must be hunk or file')
  }
  const unified = Number(values.unified)
  if (!Number.isInteger(unified) || unified < 0) {
    throw new Error('--unified must be a non-negative integer')
  }
  const files = parseFileSpecs(values.files ?? values.source)
  const groups = (values.group || []).map(parseGroup)
  const scenarios = resolveVariantScenarios(values.scenario)
  const log = (/** @type {string} */ message) => console.error(message)
  const started = performance.now()

  const { base, changes, packageDirs } = collectVariantChanges({
    ref: values.base,
    scenarios,
    paths: values.paths,
    unified,
    log,
  })
  const allUnits = createUnits(changes, { by, files, groups })
  const overlay = currentOverlay(changes)
  log('working tree packages:')
  const currentDirs = await buildPackageVariants(packageDirs, overlay, log)
  log('base packages:')
  const baseDirs = await buildPackageVariants(
    packageDirs,
    baseOverlay(changes),
    log,
  )

  const keys = metricKeys.filter((key) => values.brotli || !/brotli/i.test(key))
  const sizes = (build) =>
    Object.fromEntries(keys.map((key) => [key, build[key]]))
  const totals = new Map()
  const sourcemaps = !values['include-unbundled']
  /** @type {Set<string>} */
  const bundledSources = new Set()
  for (const scenario of scenarios) {
    const current = await measureScenarioVariant({
      scenario,
      packageOutDirs: currentDirs,
      label: 'hunks',
      sourcemaps,
      brotli: values.brotli,
    })
    const before = sameScenarioPackageDirs(scenario, currentDirs, baseDirs)
      ? current
      : await measureScenarioVariant({
          scenario,
          packageOutDirs: baseDirs,
          label: 'hunks-base',
          sourcemaps,
          brotli: values.brotli,
        })
    // Removed code may appear only in the base maps.
    for (const build of sourcemaps ? new Set([before, current]) : []) {
      if (!build.inMemoryChunks) {
        for (const source of readMappedSources(
          build.manifestOutDir,
          build.jsFiles,
        )) {
          bundledSources.add(source)
        }
        continue
      }
      for (const file of build.jsFiles) {
        const entry = build.inMemoryChunks.get(file)
        if (!entry) {
          continue
        }
        const { sources } = normalizeMapSources(
          entry.map,
          path.dirname(path.join(build.manifestOutDir, file)),
        )
        for (const source of sources) {
          bundledSources.add(source)
        }
      }
    }
    totals.set(scenario.id, { base: sizes(before), current: sizes(current) })
  }

  const changeByFile = new Map(changes.map((change) => [change.file, change]))
  const units = values['include-unbundled']
    ? allUnits
    : allUnits.filter((unit) =>
        [...unit.reverts.keys()].some(
          (file) =>
            bundledSources.has(file) ||
            changeByFile.get(file)?.status === 'deleted',
        ),
      )
  const skipped = allUnits.length - units.length
  log(
    `testing ${units.length} units${skipped ? ` (${skipped} skipped: not in any scenario bundle)` : ''}`,
  )

  /** @type {Map<string, Set<string>>} */
  const unboundCache = new Map()
  const unbound = (/** @type {string} */ file, /** @type {string} */ text) => {
    const key = `${file}\0${text}`
    let names = unboundCache.get(key)
    if (!names) {
      names = unboundValueNames(file, text)
      unboundCache.set(key, names)
    }
    return names
  }
  /**
   * Builds every package the unit touches with the unit reverted.
   * @param {import('./units.mjs').Unit} unit
   */
  async function buildUnit(unit) {
    const dirs = new Map(currentDirs)
    const unitPackages = new Set(
      [...unit.reverts.keys()].map(
        (file) => /** @type {any} */ (changeByFile.get(file)).packageDir,
      ),
    )
    for (const packageDir of unitPackages) {
      const prefix = path.join(repoRoot, packageDir) + path.sep
      const slice = new Map(
        [...overlay].filter(([file]) => file.startsWith(prefix)),
      )
      for (const [file, reverted] of unit.reverts) {
        if (changeByFile.get(file)?.packageDir === packageDir) {
          slice.set(path.join(repoRoot, file), reverted)
        }
      }
      const { outDir } = await buildPackageVariant(packageDir, slice)
      dirs.set(packageDir, outDir)
    }
    return dirs
  }

  const rows = []
  for (const [index, unit] of units.entries()) {
    const unitStarted = performance.now()
    /** @type {Record<string, Record<string, number>>} */
    const metrics = {}
    let error
    const undeclared = undeclaredAfterRevert(unit, changes, unbound)
    if (undeclared.length > 0) {
      error = `undeclared after revert: ${undeclared.join(', ')}; declared by another change, so --group them or use --by file`
    } else {
      try {
        const dirs = await buildUnit(unit)
        for (const scenario of scenarios) {
          const { base, current } = totals.get(scenario.id)
          const without = sameScenarioPackageDirs(scenario, dirs, baseDirs)
            ? base
            : sameScenarioPackageDirs(scenario, dirs, currentDirs)
              ? current
              : await measureScenarioVariant({
                  scenario,
                  packageOutDirs: dirs,
                  label: 'hunks',
                  brotli: values.brotli,
                })
          metrics[scenario.id] = Object.fromEntries(
            keys.map((key) => [key, current[key] - without[key]]),
          )
        }
      } catch (caught) {
        error = errorSummary(caught)
      }
    }
    log(
      `[${index + 1}/${units.length}] ${unit.label} ${
        error
          ? 'failed'
          : Object.values(metrics)
              .map(
                (m) =>
                  `initial raw=${signed(m.initialRawBytes)} total raw=${signed(m.rawBytes)}`,
              )
              .join(' | ')
      } (${((performance.now() - unitStarted) / 1000).toFixed(1)}s)`,
    )
    // Drop scenarios measured before a failure, so the sum matches the table.
    rows.push({
      unit: unit.label,
      metrics: error ? {} : metrics,
      contributions: error
        ? {}
        : Object.fromEntries(
            Object.entries(metrics).map(([id, m]) => [id, m.gzipBytes]),
          ),
      error,
    })
  }
  log(`done in ${((performance.now() - started) / 1000).toFixed(1)}s`)

  const summary = summarizeHunks(totals, rows)

  if (values.json) {
    process.stdout.write(
      JSON.stringify({ base, by, unified, skipped, summary, rows }, null, 2) +
        '\n',
    )
    return
  }
  process.stdout.write(
    '\n' +
      formatTable(
        [
          'scenario',
          'bytes',
          'base',
          'current',
          'delta',
          'sum of units',
          'remainder',
        ],
        summary.flatMap(({ id, metrics }) =>
          keys.map((key, index) => {
            const row = metrics[key]
            return [
              index === 0 ? id : '',
              metricLabels[key],
              row.base,
              row.current,
              signed(row.delta),
              signed(row.sumOfContributions),
              signed(row.remainder),
            ]
          }),
        ),
        new Set([2, 3, 4, 5, 6]),
      ) +
      '\n\n',
  )
  for (const { id } of scenarios) {
    process.stdout.write(
      formatTable(
        [...keys.map((key) => metricLabels[key]), `${id} unit`],
        rows.map((row) => [
          ...keys.map((key) =>
            row.error ? 'failed' : signed(row.metrics[id][key]),
          ),
          row.error ? `${row.unit} (${row.error})` : row.unit,
        ]),
        new Set(keys.keys()),
      ) + '\n\n',
    )
  }
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
