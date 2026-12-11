#!/usr/bin/env node

import path from 'node:path'
import { parseArgs } from 'node:util'

import {
  addMarginalAll,
  buildChunk,
  formatTable,
  groupRanges,
  loadChunks,
} from './attribution.mjs'
import { describeHunk, matchesFileSpec, parseFileSpecs } from './git-diff.mjs'
import {
  buildWorkingTreeVariants,
  measureScenarioVariant,
  resolveVariantScenarios,
} from './variants.mjs'

const usage = `Usage: pnpm benchmark:bundle-size:branch-diff --scenario <ids> [options]

Splits a scenario's JS into bytes that map to lines added or modified since the
base (branch code) and bytes that map to unchanged lines (pre-existing code),
with totals per changed file and per hunk.

  --scenario <ids>      Comma-separated Vite scenarios (required)
  --base <ref>          Base ref; the merge-base with HEAD is used (default: origin/main)
  --paths <pathspecs>   Comma-separated git pathspecs to diff (default: packages)
  --files <specs>       Comma-separated glob[:from[-to]] specs; only changed lines
                        they select count as branch code, and all other
                        bytes as everything else, e.g.
                        'packages/router-core/src/**'. Alias: --source
  --unified <n>         Diff context lines, which controls hunk size (default: 0)
  --top <n>             Hunks to print per scenario (default: 30, 0 for all)
  --json                Print JSON
`

async function main() {
  const { values } = parseArgs({
    allowPositionals: false,
    options: {
      scenario: { type: 'string' },
      base: { type: 'string', default: 'origin/main' },
      paths: { type: 'string' },
      files: { type: 'string' },
      source: { type: 'string' },
      unified: { type: 'string', default: '0' },
      top: { type: 'string', default: '30' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  const unified = Number(values.unified)
  const top = Number(values.top)
  if (!Number.isInteger(unified) || unified < 0) {
    throw new Error('--unified must be a non-negative integer')
  }
  if (!Number.isInteger(top) || top < 0) {
    throw new Error('--top must be a non-negative integer')
  }
  const specs = parseFileSpecs(values.files ?? values.source)
  const scenarios = resolveVariantScenarios(values.scenario)
  const log = (/** @type {string} */ message) => console.error(message)

  const { base, changes, currentDirs } = await buildWorkingTreeVariants({
    ref: values.base,
    scenarios,
    paths: values.paths,
    unified,
    log,
  })

  /** @type {Map<string, Map<number, string>>} file -> added line -> hunk key */
  const hunkByLine = new Map()
  /** @type {Map<string, string>} */
  const hunkLabels = new Map()
  for (const change of changes) {
    const lines = new Map()
    change.hunks.forEach((hunk, index) => {
      const key = `${change.file}#${index}`
      hunkLabels.set(key, describeHunk(hunk, change.currentContent))
      for (const line of hunk.addedLines) {
        if (
          specs.length === 0 ||
          specs.some((spec) => matchesFileSpec(spec, change.file, line))
        ) {
          lines.set(line, key)
        }
      }
    })
    hunkByLine.set(change.file, lines)
  }

  const reports = []
  for (const scenario of scenarios) {
    const measured = await measureScenarioVariant({
      scenario,
      packageOutDirs: currentDirs,
      label: 'branch-diff',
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
    const hunks = groupRanges(chunks, (range) =>
      range.source === undefined
        ? undefined
        : hunkByLine.get(range.source)?.get(range.line + 1),
    )
    const branch = groupRanges(chunks, (range) =>
      range.source !== undefined &&
      hunkByLine.get(range.source)?.has(range.line + 1)
        ? 'branch'
        : undefined,
    ).get('branch')

    /** @type {Map<string, {file: string, rawBytes: number, gzipCost: number, hunks: number}>} */
    const files = new Map()
    for (const group of hunks.values()) {
      const file = group.key.slice(0, group.key.lastIndexOf('#'))
      const entry = files.get(file) || {
        file,
        rawBytes: 0,
        gzipCost: 0,
        hunks: 0,
      }
      entry.rawBytes += group.rawBytes
      entry.gzipCost += group.gzipCost
      entry.hunks++
      files.set(file, entry)
    }
    const hunkRows = [...hunks.values()].sort((a, b) => b.gzipCost - a.gzipCost)
    const shown = top === 0 ? hunkRows : hunkRows.slice(0, top)
    await addMarginalAll(branch ? [branch, ...shown] : shown)
    const chunkGzip = chunks.reduce((sum, chunk) => sum + chunk.gzipBytes, 0)
    reports.push({
      id: scenario.id,
      gzipBytes: measured.gzipBytes,
      rawBytes: measured.rawBytes,
      branch: {
        rawBytes: branch?.rawBytes ?? 0,
        gzipCost: Math.round((branch?.gzipCost ?? 0) * 10) / 10,
        marginalGzip: branch?.marginalGzip ?? 0,
      },
      preExisting: {
        rawBytes: measured.rawBytes - (branch?.rawBytes ?? 0),
        gzipCost: Math.round((chunkGzip - (branch?.gzipCost ?? 0)) * 10) / 10,
      },
      files: [...files.values()]
        .sort((a, b) => b.gzipCost - a.gzipCost)
        .map((file) => ({
          ...file,
          gzipCost: Math.round(file.gzipCost * 10) / 10,
        })),
      hunks: shown.map((group) => ({
        hunk: `${group.key.slice(0, group.key.lastIndexOf('#'))}:${hunkLabels.get(group.key)}`,
        rawBytes: group.rawBytes,
        gzipCost: Math.round(group.gzipCost * 10) / 10,
        marginalGzip: group.marginalGzip,
      })),
      hunksInBundle: hunkRows.length,
    })
  }

  if (values.json) {
    process.stdout.write(
      JSON.stringify(
        {
          base,
          changedFiles: changes.map((change) => change.file),
          reports,
        },
        null,
        2,
      ) + '\n',
    )
    return
  }
  for (const report of reports) {
    process.stdout.write(
      `\n${report.id}: gzip=${report.gzipBytes} raw=${report.rawBytes}\n` +
        `branch code:       gzip cost=${report.branch.gzipCost.toFixed(1)} marginal=${report.branch.marginalGzip} raw=${report.branch.rawBytes}\n` +
        `${specs.length ? 'everything else:  ' : 'pre-existing code:'} gzip cost=${report.preExisting.gzipCost.toFixed(1)} raw=${report.preExisting.rawBytes}\n\n`,
    )
    if (report.files.length === 0) {
      process.stdout.write('No changed lines reach this bundle.\n')
      continue
    }
    process.stdout.write(
      formatTable(
        ['gzip', 'raw', 'hunks', 'file'],
        report.files.map((file) => [
          file.gzipCost.toFixed(1),
          file.rawBytes,
          file.hunks,
          file.file,
        ]),
        new Set([0, 1, 2]),
      ) + '\n\n',
    )
    process.stdout.write(
      formatTable(
        ['gzip', 'marginal', 'raw', 'hunk (file:new lines first added line)'],
        report.hunks.map((hunk) => [
          hunk.gzipCost.toFixed(1),
          hunk.marginalGzip ?? '',
          hunk.rawBytes,
          hunk.hunk,
        ]),
        new Set([0, 1, 2]),
      ) + '\n',
    )
    if (report.hunksInBundle > report.hunks.length) {
      process.stdout.write(
        `(${report.hunksInBundle - report.hunks.length} more hunks, use --top 0)\n`,
      )
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
