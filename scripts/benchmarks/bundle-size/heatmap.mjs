#!/usr/bin/env node

import path from 'node:path'
import { parseArgs } from 'node:util'

import {
  addMarginalAll,
  buildChunk,
  emittedSnippets,
  findRegions,
  formatTable,
  groupRanges,
  innermostRegion,
  loadChunks,
} from './attribution.mjs'
import { matchesFileSpec, parseFileSpecs } from './git-diff.mjs'
import { byRawSize } from './metrics.mjs'
import {
  buildWorkingTreeVariants,
  measureScenarioVariant,
  resolveVariantScenarios,
} from './variants.mjs'

const usage = `Usage: pnpm benchmark:bundle-size:heatmap --scenario <ids> [options]

Ranks source files, functions, or lines by initial then total minified JS
bytes, with gzip estimates. Packages changed against the base are rebuilt from
the working tree; others use their existing dist/.

  --scenario <ids>      Comma-separated Vite scenarios (required)
  --group-by <mode>     file, function, or line (default: function)
  --files <specs>       Comma-separated glob[:from[-to]] specs of source code to
                        keep, e.g. 'packages/router-core/src/**' or
                        'packages/router-core/src/router.ts:900-960'.
                        Alias: --source
  --match <regex>       Keep only rows whose key matches, e.g. 'buildLocation'
  --top <n>             Rows to print per scenario (default: 40, 0 for all)
  --marginal            Also measure gzip saved by deleting each printed row
  --emit                Print the minified code emitted for each printed row
  --emit-chars <n>      Cut each printed snippet after n characters (default: 2000)
  --base <ref>          Use the merge-base with HEAD instead of automatic selection
                        (stacked PR parent, otherwise merge-base with origin/main)
  --paths <pathspecs>   Comma-separated git pathspecs to diff (default: packages)
  --json                Print JSON
`

/**
 * @param {import('./attribution.mjs').Chunk[]} chunks
 * @param {'file' | 'function' | 'line'} groupBy
 * @param {import('./git-diff.mjs').FileSpec[]} specs
 * @param {string[]} initialJsFiles
 */
function groupChunks(chunks, groupBy, specs, initialJsFiles) {
  /** @type {Map<string, ReturnType<typeof findRegions> | undefined>} */
  const regionsBySource = new Map()

  /**
   * @param {string} source
   * @param {import('./attribution.mjs').Chunk} chunk
   */
  function regionsOf(source, chunk) {
    if (!regionsBySource.has(source)) {
      const content = chunk.contents.get(source)
      regionsBySource.set(
        source,
        content === undefined ? undefined : findRegions(source, content),
      )
    }
    return regionsBySource.get(source)
  }

  return groupRanges(chunks, initialJsFiles, (range, chunk) => {
    if (range.source === undefined) {
      return specs.length === 0 ? '(unmapped)' : undefined
    }
    const source = range.source
    if (
      specs.length > 0 &&
      !specs.some((spec) => matchesFileSpec(spec, source, range.line + 1))
    ) {
      return undefined
    }
    if (groupBy === 'file') {
      return range.source
    }
    if (groupBy === 'line') {
      return `${range.source}:${range.line + 1}`
    }
    const parsed = regionsOf(range.source, chunk)
    const region =
      parsed &&
      innermostRegion(
        parsed.regions,
        (parsed.lineStarts[range.line] ?? 0) + range.column,
      )
    return region
      ? `${range.source}:${region.line} ${region.name}`
      : `${range.source} (module scope)`
  })
}

async function main() {
  const { values } = parseArgs({
    allowPositionals: false,
    options: {
      scenario: { type: 'string' },
      'group-by': { type: 'string', default: 'function' },
      files: { type: 'string' },
      source: { type: 'string' },
      match: { type: 'string' },
      top: { type: 'string', default: '40' },
      marginal: { type: 'boolean' },
      emit: { type: 'boolean' },
      'emit-chars': { type: 'string', default: '2000' },
      base: { type: 'string' },
      paths: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  const groupBy = values['group-by']
  if (groupBy !== 'file' && groupBy !== 'function' && groupBy !== 'line') {
    throw new Error('--group-by must be file, function, or line')
  }
  const top = Number(values.top)
  if (!Number.isInteger(top) || top < 0) {
    throw new Error('--top must be a non-negative integer')
  }
  const emitChars = Number(values['emit-chars'])
  if (!Number.isInteger(emitChars) || emitChars <= 0) {
    throw new Error('--emit-chars must be a positive integer')
  }
  const specs = parseFileSpecs(values.files ?? values.source)
  const match =
    values.match === undefined ? undefined : new RegExp(values.match)
  const filterLabel = [
    specs.length ? (values.files ?? values.source) : 'all sources',
    match ? `rows matching /${match.source}/` : '',
  ]
    .filter(Boolean)
    .join(', ')
  const scenarios = resolveVariantScenarios(values.scenario)
  const log = (/** @type {string} */ message) => console.error(message)

  const { currentDirs } = await buildWorkingTreeVariants({
    ref: values.base,
    scenarios,
    paths: values.paths,
    log,
  })

  const reports = []
  for (const scenario of scenarios) {
    const measured = await measureScenarioVariant({
      scenario,
      packageOutDirs: currentDirs,
      label: 'heatmap',
      sourcemaps: true,
      brotli: false,
    })
    const chunks = measured.inMemoryChunks
      ? measured.jsFiles.map((file) => {
          const entry = /** @type {{code: string, map: any}} */ (
            measured.inMemoryChunks.get(file)
          )
          return buildChunk(
            file,
            entry.code,
            entry.map,
            path.dirname(path.join(measured.manifestOutDir, file)),
          )
        })
      : loadChunks(measured.manifestOutDir, measured.jsFiles)
    const groups = [
      ...groupChunks(chunks, groupBy, specs, measured.initialJsFiles).values(),
    ]
      .filter((group) => !match || match.test(group.key))
      .sort(byRawSize)
    const shown = top === 0 ? groups : groups.slice(0, top)
    if (values.marginal) {
      await addMarginalAll(shown)
    }
    const attributedGzip = groups.reduce(
      (sum, group) => sum + group.gzipCost,
      0,
    )
    const attributedRaw = groups.reduce((sum, group) => sum + group.rawBytes, 0)
    const attributedInitialRaw = groups.reduce(
      (sum, group) => sum + group.initialRawBytes,
      0,
    )
    const chunkGzip = chunks.reduce((sum, chunk) => sum + chunk.gzipBytes, 0)
    reports.push({
      id: scenario.id,
      initialRawBytes: measured.initialRawBytes,
      initialGzipBytes: measured.initialGzipBytes,
      measuredGzipBytes: measured.gzipBytes,
      chunkGzipBytes: chunkGzip,
      rawBytes: measured.rawBytes,
      attributedGzip,
      attributedRaw,
      attributedInitialRaw,
      groupCount: groups.length,
      rows: shown.map((group) => ({
        key: group.key,
        initialRawBytes: group.initialRawBytes,
        rawBytes: group.rawBytes,
        gzipCost: Math.round(group.gzipCost * 10) / 10,
        marginalGzip: group.marginalGzip,
        emitted: values.emit ? emittedSnippets(group, emitChars) : undefined,
      })),
    })
  }

  if (values.json) {
    process.stdout.write(
      JSON.stringify({ groupBy, filter: filterLabel, reports }, null, 2) + '\n',
    )
    return
  }
  for (const report of reports) {
    const share = (/** @type {number} */ value) =>
      `${((value / report.rawBytes) * 100).toFixed(1)}%`
    process.stdout.write(
      `\n${report.id}: initial raw=${report.initialRawBytes} gzip=${report.initialGzipBytes} | total raw=${report.rawBytes} gzip=${report.measuredGzipBytes}\n` +
        `${filterLabel}: initial raw=${report.attributedInitialRaw} total raw=${report.attributedRaw} (${share(report.attributedRaw)}) gzip estimate=${report.attributedGzip.toFixed(1)} in ${report.groupCount} groups\n\n`,
    )
    const headers = ['initial raw', 'total raw', 'share', 'gzip est.']
    if (values.marginal) {
      headers.push('gzip marginal')
    }
    headers.push(groupBy)
    process.stdout.write(
      formatTable(
        headers,
        report.rows.map((row) => [
          row.initialRawBytes,
          row.rawBytes,
          share(row.rawBytes),
          row.gzipCost.toFixed(1),
          ...(values.marginal ? [row.marginalGzip ?? ''] : []),
          row.key,
        ]),
        new Set([0, 1, 2, 3, 4]),
      ) + '\n',
    )
    if (values.emit) {
      for (const row of report.rows) {
        process.stdout.write(
          `\n== ${row.key} (initial raw ${row.initialRawBytes}, total raw ${row.rawBytes}, gzip est. ${row.gzipCost.toFixed(1)})\n`,
        )
        for (const snippet of row.emitted || []) {
          process.stdout.write(
            `${snippet.file}@${snippet.offset}: ${snippet.text}\n`,
          )
        }
      }
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
