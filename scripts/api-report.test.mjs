import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { findEntries, generateReports, syncReports } from './api-report.mjs'

const isServer = (variant) => ({
  import: { types: `./dist/esm/isServer/${variant}.d.ts` },
  require: { types: `./dist/cjs/isServer/${variant}.d.cts` },
})

const pkg = {
  name: 'core',
  type: 'module',
  exports: {
    '.': {
      solid: { types: './dist/source/index.d.ts' },
      import: { types: './dist/esm/index.d.ts' },
      require: { types: './dist/cjs/index.d.cts' },
    },
    './isServer': {
      development: isServer('development'),
      node: isServer('server'),
      bun: isServer('server'),
      default: isServer('client'),
    },
    './package.json': './package.json',
  },
}

// Declarations as the build writes them.
const files = {
  'package.json': JSON.stringify(pkg),
  'dist/esm/index.d.ts': [
    "export type { RouteMatch } from './Matches.js';",
    "export { joinPaths } from './utils.js';",
    "export type { Router } from './router.js';",
  ].join('\n'),
  // Augmentations, which API Extractor leaves out of its report.
  'dist/esm/router.d.ts': [
    'export interface Router {',
    '    id: string;',
    '}',
    "declare module 'history' {",
    '    interface HistoryState {',
    '        /** Set while a masked location is shown. */',
    '        __tempLocation?: string;',
    "        __tempKey?: { kind: 'temp' };",
    '    }',
    '}',
    'declare global {',
    '    var __CACHE__: { size: number } | undefined;',
    '}',
  ].join('\n'),
  // No entry reaches this file.
  'dist/esm/unreached.d.ts': [
    "declare module 'history' {",
    '    interface HistoryState {',
    '        unreached?: true;',
    '    }',
    '}',
    'export {};',
  ].join('\n'),
  'dist/esm/Matches.d.ts': [
    'interface MatchExtensions {',
    '    meta?: string;',
    '}',
    'export interface RouteMatch extends MatchExtensions {',
    '    id: string;',
    '}',
  ].join('\n'),
  'dist/esm/utils.d.ts':
    'export declare function joinPaths(a: string, b: string): string;',
  'dist/source/index.d.ts': "export type { RouteMatch } from '../esm/Matches';",
  'dist/esm/isServer/development.d.ts':
    'export declare const isServer: boolean | undefined;',
  'dist/esm/isServer/server.d.ts': 'export declare const isServer: true;',
  'dist/esm/isServer/client.d.ts': 'export declare const isServer: false;',
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-report-'))
  for (const [file, content] of Object.entries(files)) {
    const full = path.join(dir, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
  }
  return dir
}

test('reports each declaration file that exports points at once, without the CommonJS twins', (t) => {
  const dir = setup()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const entries = findEntries(dir, pkg)

  assert.deepEqual(
    entries.map(({ file, report, imports }) => ({
      file,
      report,
      imports: imports.map((i) => `${i.specifier} ${i.conditions.join('>')}`),
    })),
    [
      {
        file: 'dist/esm/index.d.ts',
        report: 'api/index.api.md',
        imports: ['core import'],
      },
      {
        file: 'dist/esm/isServer/client.d.ts',
        report: 'api/isServer/client.api.md',
        imports: ['core/isServer default>import'],
      },
      {
        file: 'dist/esm/isServer/development.d.ts',
        report: 'api/isServer/development.api.md',
        imports: ['core/isServer development>import'],
      },
      {
        file: 'dist/esm/isServer/server.d.ts',
        report: 'api/isServer/server.api.md',
        imports: ['core/isServer node>import', 'core/isServer bun>import'],
      },
      {
        file: 'dist/source/index.d.ts',
        report: 'api/source/index.api.md',
        imports: ['core solid'],
      },
    ],
  )
})

test('writes reports of the public API that a second run leaves alone', (t) => {
  const dir = setup()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const { reports, problems } = generateReports(dir)
  assert.deepEqual(problems, [])
  const index = reports.get('api/index.api.md')
  assert.match(index, /> Declarations: `dist\/esm\/index\.d\.ts`/)
  assert.match(index, /> - `core` \(`import`\)/)
  assert.match(
    index,
    /export function joinPaths\(a: string, b: string\): string;/,
  )
  // A public signature that names a type the entry does not export.
  assert.match(
    index,
    /\/\/ Warning: \(ae-forgotten-export\) The symbol "MatchExtensions" needs to be exported by the entry point index\.d\.ts/,
  )
  assert.doesNotMatch(index, new RegExp(dir.replaceAll('\\', '\\\\')))

  assert.equal(syncReports(dir, reports, { write: true }).length, 5)
  assert.deepEqual(syncReports(dir, generateReports(dir).reports), [])
})

test('fails on an added or removed export, a missing report and a leftover report', (t) => {
  const dir = setup()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  syncReports(dir, generateReports(dir).reports, { write: true })

  fs.appendFileSync(
    path.join(dir, 'dist/esm/utils.d.ts'),
    '\nexport declare function cleanPath(path: string): string;',
  )
  fs.appendFileSync(
    path.join(dir, 'dist/esm/index.d.ts'),
    "\nexport { cleanPath } from './utils.js';",
  )
  // What `stripInternal` does to a declaration tagged `@internal`.
  fs.writeFileSync(path.join(dir, 'dist/esm/isServer/client.d.ts'), 'export {}')
  fs.rmSync(path.join(dir, 'api/isServer/server.api.md'))
  fs.writeFileSync(path.join(dir, 'api/removed.api.md'), '')

  const changes = syncReports(dir, generateReports(dir).reports)

  assert.deepEqual(
    changes.map((c) => `${c.report} ${c.kind}`),
    [
      'api/index.api.md changed',
      'api/isServer/client.api.md changed',
      'api/isServer/server.api.md missing',
      'api/removed.api.md leftover',
    ],
  )
  assert.match(
    changes[0].diff,
    /^\+ export function cleanPath\(path: string\): string;$/m,
  )
  assert.match(changes[1].diff, /^- export const isServer: false;$/m)
})

test('lists the augmentations that an entry reaches, and only those', (t) => {
  const dir = setup()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { reports } = generateReports(dir)
  const index = reports.get('api/index.api.md')

  assert.equal(
    index.slice(index.indexOf('## Augmentations')),
    [
      '## Augmentations',
      '',
      '> The `declare module` and `declare global` blocks in the declaration files that this entry reaches in `dist/esm`, which API Extractor leaves out of the report above. Paths are relative to `dist/esm`.',
      '',
      '```ts',
      '',
      '// router.d.ts',
      'declare module "history" {',
      '    interface HistoryState {',
      '        __tempLocation?: string;',
      '        __tempKey?: {',
      '            kind: "temp";',
      '        };',
      '    }',
      '}',
      '',
      '// router.d.ts',
      'declare global {',
      '    var __CACHE__: {',
      '        size: number;',
      '    } | undefined;',
      '}',
      '',
      '```',
      '',
    ].join('\n'),
  )
  assert.doesNotMatch(
    reports.get('api/isServer/server.api.md'),
    /## Augmentations/,
  )

  syncReports(dir, reports, { write: true })
  const router = path.join(dir, 'dist/esm/router.d.ts')
  fs.writeFileSync(
    router,
    fs.readFileSync(router, 'utf8').replace(/^.*__tempKey.*\n/m, ''),
  )
  const changes = syncReports(dir, generateReports(dir).reports)
  assert.deepEqual(
    changes.map((c) => `${c.report} ${c.kind}`),
    ['api/index.api.md changed'],
  )
  assert.match(changes[0].diff, /^-\s+__tempKey\?: \{$/m)
})

test('reads committed reports with Windows line endings as unchanged', (t) => {
  const dir = setup()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { reports } = generateReports(dir)
  syncReports(dir, reports, { write: true })
  const file = path.join(dir, 'api/index.api.md')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('\n', '\r\n'))

  assert.deepEqual(syncReports(dir, reports), [])
})
