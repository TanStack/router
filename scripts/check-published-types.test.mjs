import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { checkPublishedTypes } from './check-published-types.mjs'

// Published declarations after `stripInternal` removed `PendingTx`,
// `RouteMatch.__beforeLoadContext`, `RouteMatch._strictParams` and
// `isAbsoluteUrl`, while references to them were left behind.
const core = {
  'package.json': JSON.stringify({
    name: 'core',
    type: 'module',
    exports: { '.': { types: './dist/esm/index.d.ts' } },
  }),
  'dist/esm/index.d.ts': [
    "export type { RouteMatch } from './Matches.js'",
    "export type { TxId } from './router.js'",
    // A re-export of a stripped name.
    "export { joinPaths, isAbsoluteUrl } from './utils.js'",
  ].join('\n'),
  'dist/esm/Matches.d.ts': 'export interface RouteMatch { id: string }',
  // A public alias of a stripped type.
  'dist/esm/router.d.ts': "export type TxId = PendingTx['id']",
  'dist/esm/utils.d.ts':
    'export declare function joinPaths(a: string, b: string): string',
  // The shape of TanStack/router#8203: no entry point reaches this file.
  'dist/esm/ssr/types.d.ts': [
    "import type { RouteMatch } from '../Matches.js'",
    "export interface DehydratedMatch { b?: RouteMatch['__beforeLoadContext'] }",
  ].join('\n'),
}

const binding = {
  'package.json': JSON.stringify({ name: 'binding', type: 'module' }),
  'dist/esm/index.d.ts': [
    "import type { RouteMatch } from 'core'",
    // A binding that leaks a stripped core member.
    "export type BindingParams = RouteMatch['_strictParams']",
    // Compiles, but no user has this path.
    "export type { TxId } from '../../../core/dist/esm/index.js'",
    "export type Leak = import('../../../core/dist/esm/index.js').RouteMatch",
    "export type Internal = import('core/dist-ts/index.js').RouteMatch",
  ].join('\n'),
}

const virtual = {
  'package.json': JSON.stringify({ name: 'virtual', type: 'module' }),
  'dist/esm/index.d.ts': "export { runtime } from 'virtual:runtime'",
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'published-types-'))
  for (const [name, files] of Object.entries({ core, binding, virtual })) {
    for (const [file, content] of Object.entries(files)) {
      const full = path.join(root, name, file)
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, content)
    }
  }
  fs.mkdirSync(path.join(root, 'binding/node_modules'))
  fs.symlinkSync(
    path.join(root, 'core'),
    path.join(root, 'binding/node_modules/core'),
    'dir',
  )
  return root
}

function summarize(problems) {
  return problems
    .map((p) => `${p.file}:${p.line.split(':')[0]} ${p.code}`)
    .sort()
}

test('reports references to stripped declarations in the package', (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const result = checkPublishedTypes(path.join(root, 'core'))

  assert.deepEqual(result.trees, [{ name: 'esm', files: 5 }])
  assert.deepEqual(summarize(result.problems), [
    'dist/esm/index.d.ts:3 TS2305',
    'dist/esm/router.d.ts:1 TS2304',
    'dist/esm/ssr/types.d.ts:2 TS2339',
  ])
})

test('reports a leaked core member and specifiers that escape dist, not errors inside the dependency', (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const result = checkPublishedTypes(path.join(root, 'binding'))

  assert.deepEqual(summarize(result.problems), [
    'dist/esm/index.d.ts:2 TS2339',
    'dist/esm/index.d.ts:3 specifier',
    'dist/esm/index.d.ts:4 specifier',
    'dist/esm/index.d.ts:5 TS2307',
    'dist/esm/index.d.ts:5 specifier',
  ])
  assert.match(
    result.problems.find(
      (p) => p.line.startsWith('5:') && p.code === 'specifier',
    ).message,
    /dist-ts/,
  )
})

test('accepts only the named unresolvable specifiers, and each one must be used', (t) => {
  const root = setup()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'virtual')

  assert.deepEqual(summarize(checkPublishedTypes(dir).problems), [
    'dist/esm/index.d.ts:1 TS2307',
  ])
  assert.deepEqual(
    checkPublishedTypes(dir, { unresolvableByDesign: ['virtual:runtime'] })
      .problems,
    [],
  )
  assert.deepEqual(
    checkPublishedTypes(dir, {
      unresolvableByDesign: ['virtual:runtime', 'virtual:unused'],
    }).problems.map((p) => p.code),
    ['allowance'],
  )
})
