// Writes an API Extractor report of a package's public API, one per
// declaration file that `exports` points at, to `api/<entry>.api.md`. The
// reports are committed, so that every change to the public surface shows up
// as a diff: a new export or member nobody tagged `@internal`, or a public name
// that a stray `@internal` comment removed from the published declarations.
//
// The reports describe the published declarations in `dist` as a user sees
// them: no tsconfig `paths`, dependencies resolved through `node_modules` to
// their published `dist`. Build the package first.
//
// Run it from the repository root with package directories, or from a package
// directory without arguments:
//   node scripts/api-report.mjs packages/router-core packages/history
// `--check` fails when a report is out of date, missing or left over instead of
// writing it.

import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CompilerState,
  Extractor,
  ExtractorConfig,
  ExtractorLogLevel,
  ExtractorMessageCategory,
} from '@microsoft/api-extractor'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)

const reportDir = 'api'
const reportExtension = '.api.md'

// What API Extractor reports, and what fails the check:
// - Compiler diagnostics fail, but with `skipLibCheck` API Extractor sees
//   almost none: it reads only semantic diagnostics, and skips them for
//   declaration files. Compiling the published declarations is the job of
//   check-published-types.mjs, which runs before this script in `test:build`
//   with `skipLibCheck: false`.
// - `ae-forgotten-export` goes into the report and does not fail: a public
//   signature names a type that the entry point does not export. Users cannot
//   name that type, which is worth seeing in a review.
// - `ae-missing-release-tag` and `ae-undocumented` are dropped. The packages
//   use no release tags, so every name counts as `@public`, and the report
//   already marks each item without a doc comment `(undocumented)`.
// - TSDoc syntax messages are dropped. The comments follow JSDoc, not TSDoc.
// - Every other API Extractor message fails, so that a new kind of problem is
//   looked at before it is accepted.
const messages = {
  compilerMessageReporting: {
    default: { logLevel: 'error' },
  },
  extractorMessageReporting: {
    default: { logLevel: 'error' },
    'ae-forgotten-export': { logLevel: 'none', addToApiReportFile: true },
    'ae-missing-release-tag': { logLevel: 'none' },
    'ae-undocumented': { logLevel: 'none' },
  },
  tsdocMessageReporting: {
    default: { logLevel: 'none' },
  },
}

export function generateReports(packageDir) {
  packageDir = fs.realpathSync(packageDir)
  const pkg = readJson(path.join(packageDir, 'package.json'))
  const entries = findEntries(packageDir, pkg)
  const compilerOptions = createCompilerOptions(packageDir)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'api-report-'))
  const reports = new Map()
  const problems = []

  try {
    // One program per declaration tree (`dist/esm`, `dist/source`, ...). The
    // trees repeat the same `declare global` blocks, so a program that mixes
    // them is not what any user compiles.
    const trees = Map.groupBy(entries, (entry) => entry.tree)
    for (const treeEntries of trees.values()) {
      const files = treeEntries.map((entry) =>
        path.join(packageDir, entry.file),
      )
      let compilerState
      for (const [index, entry] of treeEntries.entries()) {
        const reportName = `entry-${index}`
        const config = ExtractorConfig.prepare({
          configObject: {
            projectFolder: packageDir,
            mainEntryPointFilePath: path.join(packageDir, entry.file),
            bundledPackages: [],
            newlineKind: 'lf',
            compiler: {
              overrideTsconfig: { compilerOptions, files },
            },
            apiReport: {
              enabled: true,
              reportFileName: reportName,
              reportFolder: tmp,
              reportTempFolder: path.join(tmp, 'temp'),
            },
            docModel: { enabled: false },
            dtsRollup: { enabled: false },
            tsdocMetadata: { enabled: false },
            messages,
          },
          configObjectFullPath: undefined,
          packageJsonFullPath: path.join(packageDir, 'package.json'),
        })
        compilerState ??= CompilerState.create(config)
        const problemsBefore = problems.length
        const result = Extractor.invoke(config, {
          compilerState,
          localBuild: true,
          messageCallback(message) {
            if (
              message.category !== ExtractorMessageCategory.Console &&
              (message.logLevel === ExtractorLogLevel.Error ||
                message.logLevel === ExtractorLogLevel.Warning)
            ) {
              problems.push(formatMessage(packageDir, entry, message))
            }
            // Keep API Extractor's own console output quiet. Everything that
            // matters is collected above.
            message.handled = true
          },
        })
        if (!result.succeeded && problems.length === problemsBefore) {
          problems.push(`${entry.file}: API Extractor failed`)
        }
        const generated = fs.readFileSync(
          path.join(tmp, reportName + reportExtension),
          'utf8',
        )
        reports.set(entry.report, addEntryHeader(generated, packageDir, entry))
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  return { name: pkg.name, entries, reports, problems }
}

// Compares generated reports with the committed ones. In write mode, writes
// the ones that differ and deletes the ones without an entry point.
export function syncReports(packageDir, reports, { write = false } = {}) {
  packageDir = fs.realpathSync(packageDir)
  const changes = []
  for (const [report, content] of reports) {
    const file = path.join(packageDir, report)
    const current = fs.existsSync(file)
      ? fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
      : undefined
    if (current === content) {
      continue
    }
    changes.push({
      report,
      kind: current === undefined ? 'missing' : 'changed',
      diff: current === undefined ? '' : lineDiff(current, content),
    })
    if (write) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, content)
    }
  }
  for (const report of committedReports(packageDir)) {
    if (reports.has(report)) {
      continue
    }
    changes.push({ report, kind: 'leftover', diff: '' })
    if (write) {
      fs.rmSync(path.join(packageDir, report))
      removeEmptyDirs(path.join(packageDir, reportDir))
    }
  }
  return changes.sort((a, b) => a.report.localeCompare(b.report))
}

// Every distinct declaration file that `exports` points at, except the CommonJS
// twins (`.d.cts`), which declare the same API. A file that several subpaths or
// conditions point at gets one report that lists all of them.
export function findEntries(packageDir, pkg) {
  const byFile = new Map()
  const visit = (value, subpath, conditions) => {
    if (typeof value === 'string') {
      if (!/\.d\.m?ts$/.test(value)) {
        return
      }
      const file = path.posix.normalize(value)
      let entry = byFile.get(file)
      if (!entry) {
        entry = { file, ...reportPath(file), imports: [] }
        byFile.set(file, entry)
      }
      entry.imports.push({
        specifier: pkg.name + subpath.slice(1),
        conditions: conditions.filter((c) => c !== 'types'),
      })
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item, subpath, conditions)
      }
      return
    }
    if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        visit(inner, subpath, [...conditions, key])
      }
    }
  }

  const exportsMap = pkg.exports
  if (typeof exportsMap === 'string' || Array.isArray(exportsMap)) {
    visit(exportsMap, '.', [])
  } else if (exportsMap && typeof exportsMap === 'object') {
    const subpaths = Object.keys(exportsMap)
    if (subpaths.every((key) => key.startsWith('.'))) {
      for (const subpath of subpaths) {
        if (subpath.includes('*')) {
          throw new Error(
            `${pkg.name}: the exports pattern '${subpath}' is not supported`,
          )
        }
        visit(exportsMap[subpath], subpath, [])
      }
    } else {
      visit(exportsMap, '.', [])
    }
  }

  const entries = [...byFile.values()].sort((a, b) =>
    a.report.localeCompare(b.report),
  )
  const seen = new Map()
  for (const entry of entries) {
    if (seen.has(entry.report)) {
      throw new Error(
        `${pkg.name}: ${seen.get(entry.report)} and ${entry.file} would share the report ${entry.report}`,
      )
    }
    seen.set(entry.report, entry.file)
    if (!fs.existsSync(path.join(packageDir, entry.file))) {
      throw new Error(`${pkg.name}: ${entry.file} does not exist. Build first.`)
    }
  }
  return entries
}

// `./dist/<prefix>esm/<path>.d.ts` -> `api/<prefix><path>.api.md`, the same
// mapping from `dist` to source that the Vite build uses. A tree other than
// `esm`, such as Solid's `dist/source`, keeps its name.
function reportPath(file) {
  const relative = file.replace(/^\.\//, '')
  const match = /^dist\/(.+)\.d\.m?ts$/.exec(relative)
  if (!match) {
    throw new Error(`${file} is not a declaration file under dist`)
  }
  const segments = match[1].split('/')
  const esm = segments.indexOf('esm')
  const tree = segments.slice(0, esm === -1 ? 1 : esm + 1).join('/')
  const name =
    esm === -1
      ? segments.join('/')
      : [...segments.slice(0, esm), ...segments.slice(esm + 1)].join('/')
  return {
    file: relative,
    tree,
    report: `${reportDir}/${name}${reportExtension}`,
  }
}

function createCompilerOptions(packageDir) {
  // The same fixed options that check-published-types.mjs compiles with, in
  // tsconfig form. Only the JSX settings come from the package's tsconfig.
  const options = {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    lib: ['ESNext', 'DOM', 'DOM.Iterable', 'DOM.AsyncIterable'],
    types: ['node'],
    typeRoots: [
      path.dirname(path.dirname(require.resolve('@types/node/package.json'))),
    ],
    strict: true,
    skipLibCheck: true,
  }
  const configPath = path.join(packageDir, 'tsconfig.json')
  if (fs.existsSync(configPath)) {
    const { config } = ts.readConfigFile(configPath, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, packageDir)
    if (parsed.options.jsx !== undefined) {
      options.jsx = jsxNames[parsed.options.jsx]
    }
    if (parsed.options.jsxImportSource !== undefined) {
      options.jsxImportSource = parsed.options.jsxImportSource
    }
  }
  return options
}

const jsxNames = {
  [ts.JsxEmit.Preserve]: 'preserve',
  [ts.JsxEmit.React]: 'react',
  [ts.JsxEmit.ReactNative]: 'react-native',
  [ts.JsxEmit.ReactJSX]: 'react-jsx',
  [ts.JsxEmit.ReactJSXDev]: 'react-jsxdev',
}

// Names the declaration file and the import paths that reach it, after API
// Extractor's own header.
function addEntryHeader(report, packageDir, entry) {
  const marker = '> Do not edit this file.'
  const lines = report.split('\n')
  const at = lines.findIndex((line) => line.startsWith(marker))
  if (at === -1) {
    throw new Error(`${entry.file}: unexpected API Extractor report header`)
  }
  const header = [
    '',
    `> Declarations: \`${entry.file}\`. Regenerate with \`node scripts/api-report.mjs ${packageArgument(packageDir)}\` after a build.`,
    '>',
    '> Imported as:',
    '>',
    ...entry.imports.map(
      ({ specifier, conditions }) =>
        `> - \`${specifier}\`${conditions.length > 0 ? ` (${conditions.map((c) => `\`${c}\``).join(' > ')})` : ''}`,
    ),
  ]
  lines.splice(at + 1, 0, ...header)
  return lines.join('\n')
}

// The package directory relative to the repository root, the way the reports
// and messages name it. A package outside the repository, such as a test
// fixture, is named by its folder, so that no absolute path gets written.
function packageArgument(packageDir) {
  const relative = path.relative(repoRoot, packageDir)
  return relative.startsWith('..') || path.isAbsolute(relative)
    ? path.basename(packageDir)
    : relative.split(path.sep).join('/')
}

function formatMessage(packageDir, entry, message) {
  const location = message.sourceFilePath
    ? `${path.relative(packageDir, message.sourceFilePath)}:${message.sourceFileLine ?? '-'}`
    : entry.file
  return `${location} ${message.messageId}: ${message.text}`
}

function committedReports(packageDir) {
  const dir = path.join(packageDir, reportDir)
  if (!fs.existsSync(dir)) {
    return []
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(reportExtension))
    .map((entry) =>
      path
        .relative(packageDir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/'),
    )
}

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) {
    return
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      removeEmptyDirs(path.join(dir, entry.name))
    }
  }
  if (fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir)
  }
}

// The lines that differ between two versions, after the common start and end,
// so that a failing check in CI shows what changed without a local run.
function lineDiff(before, after, limit = 40) {
  const a = before.split('\n')
  const b = after.split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++
  }
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const lines = [
    `@@ line ${start + 1} @@`,
    ...a.slice(start, endA).map((line) => `- ${line}`),
    ...b.slice(start, endB).map((line) => `+ ${line}`),
  ]
  if (lines.length > limit + 1) {
    return [
      ...lines.slice(0, limit + 1),
      `  ... ${lines.length - limit - 1} more line(s)`,
    ].join('\n')
  }
  return lines.join('\n')
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2)
  const check = args.includes('--check')
  const packageDirs = args.filter((arg) => !arg.startsWith('--'))
  let failed = false
  for (const packageDir of packageDirs.length > 0
    ? packageDirs
    : [process.cwd()]) {
    const start = performance.now()
    const { name, reports, problems } = generateReports(packageDir)
    const changes = syncReports(packageDir, reports, { write: !check })
    const seconds = ((performance.now() - start) / 1000).toFixed(1)
    const packageArg = packageArgument(fs.realpathSync(packageDir))

    if (problems.length > 0) {
      failed = true
      console.error(
        `${name}: API Extractor reported ${problems.length} problem(s):\n  ${problems.join('\n  ').replaceAll('\n', '\n    ')}`,
      )
    }
    if (check && changes.length > 0) {
      failed = true
      const describe = {
        changed: 'differs from the published declarations',
        missing: 'is missing',
        leftover: 'has no entry point any more',
      }
      console.error(
        [
          `${name}: ${changes.length} API report(s) out of date:`,
          ...changes.flatMap(({ report, kind, diff }) => [
            `  ${packageArg}/${report} ${describe[kind]}`,
            ...(diff ? [diff.replace(/^/gm, '    ')] : []),
          ]),
          `If the change to the public API is intended, build the package, run \`node scripts/api-report.mjs ${packageArg}\` from the repository root and commit the reports.`,
        ].join('\n'),
      )
    } else if (check) {
      console.log(
        `${name}: ${reports.size} API report(s) up to date (${seconds}s)`,
      )
    } else {
      console.log(
        `${name}: wrote ${changes.length} of ${reports.size} API report(s) (${seconds}s)`,
      )
    }
  }
  if (failed) {
    process.exit(1)
  }
}
