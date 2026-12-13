import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { parseDiff, parseFileSpecs } from './git-diff.mjs'
import { summarizeHunks } from './hunks.mjs'
import {
  createUnits,
  parseGroup,
  unboundValueNames,
  undeclaredAfterRevert,
} from './units.mjs'

test('hunks rank initial then total JS and account for each metric separately', () => {
  const totals = new Map([
    [
      'app',
      {
        base: { initialRawBytes: 800, rawBytes: 1000, gzipBytes: 400 },
        current: { initialRawBytes: 780, rawBytes: 862, gzipBytes: 402 },
      },
    ],
  ])
  const rows = [
    { unit: 'failed', error: 'build failed', metrics: {} },
    {
      unit: 'removed JS',
      metrics: { app: { initialRawBytes: -20, rawBytes: -138, gzipBytes: 2 } },
    },
    {
      unit: 'compression only',
      metrics: { app: { initialRawBytes: 0, rawBytes: 0, gzipBytes: -8 } },
    },
    {
      unit: 'lazy growth',
      metrics: { app: { initialRawBytes: 0, rawBytes: 10, gzipBytes: -9 } },
    },
  ]
  const [summary] = summarizeHunks(totals, rows)
  assert.deepEqual(
    rows.map((row) => row.unit),
    ['lazy growth', 'compression only', 'removed JS', 'failed'],
  )
  assert.equal(summary.metrics.initialRawBytes.remainder, 0)
  assert.equal(summary.metrics.rawBytes.remainder, -10)
  assert.equal(summary.metrics.gzipBytes.remainder, 17)
  assert.equal(summary.delta, 2)
  assert.equal(summary.metrics.brotliBytes, undefined)
})

// A rename in a.ts (declaration and use in separate hunks) and a new global
// call in b.ts.
const aBase = 'const x = 1\nkeep()\nuse(x)\n'
const aCurrent = 'const X = 1\nkeep()\nuse(X)\n'
const bBase = 'run()\n'
const bCurrent = 'queueMicrotask(run)\n'
const diff = `diff --git a/p/a.ts b/p/a.ts
--- a/p/a.ts
+++ b/p/a.ts
@@ -1 +1 @@
-const x = 1
+const X = 1
@@ -3 +3 @@
-use(x)
+use(X)
diff --git a/p/b.ts b/p/b.ts
--- a/p/b.ts
+++ b/p/b.ts
@@ -1 +1 @@
-run()
+queueMicrotask(run)
`

function changes() {
  const contents = {
    'p/a.ts': [aBase, aCurrent],
    'p/b.ts': [bBase, bCurrent],
  }
  return parseDiff(diff).map((change) => {
    const [baseContent, currentContent] =
      contents[/** @type {keyof typeof contents} */ (change.file)]
    return { ...change, packageDir: 'p', baseContent, currentContent }
  })
}

/** @param {import('./units.mjs').Unit[]} units */
function summarize(units) {
  return units.map((unit) => [unit.label, Object.fromEntries(unit.reverts)])
}

test('groups take their hunks out of the per-hunk units', () => {
  const units = createUnits(changes(), {
    by: 'hunk',
    groups: [parseGroup('mixed=p/a.ts:3,p/b.ts')],
  })
  assert.deepEqual(summarize(units), [
    [
      'group mixed (2 hunks in 2 files)',
      { 'p/a.ts': 'const X = 1\nkeep()\nuse(x)\n', 'p/b.ts': bBase },
    ],
    ['p/a.ts:1 const X = 1', { 'p/a.ts': 'const x = 1\nkeep()\nuse(X)\n' }],
  ])
})

test('--by file reverts only the selected, ungrouped hunks of a file', () => {
  const units = createUnits(changes(), {
    by: 'file',
    files: parseFileSpecs('p/a.ts'),
    groups: [parseGroup('first=p/a.ts:1')],
  })
  assert.deepEqual(summarize(units).slice(1), [
    ['p/a.ts (1 of 2 hunks)', { 'p/a.ts': 'const X = 1\nkeep()\nuse(x)\n' }],
  ])
})

test('hunks rejects invalid groups before building packages', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-hunks-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const scripts = path.join(root, 'scripts/benchmarks/bundle-size')
  fs.cpSync(import.meta.dirname, scripts, { recursive: true })
  const pkg = 'packages/react-router'
  const file = `${pkg}/src/a.ts`
  fs.mkdirSync(path.join(root, pkg, 'src'), { recursive: true })
  fs.writeFileSync(
    path.join(root, pkg, 'package.json'),
    JSON.stringify({ name: '@tanstack/react-router' }),
  )
  fs.writeFileSync(path.join(root, file), aBase)
  /** @param {string[]} args */
  const git = (...args) => execFileSync('git', args, { cwd: root })
  git('init', '-q', '--template=')
  git('add', file)
  git(
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.com',
    'commit',
    '--no-gpg-sign',
    '-qm',
    'base',
  )
  fs.writeFileSync(path.join(root, file), aCurrent)

  /** @param {string[]} args */
  function groupError(...args) {
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        path.join(scripts, 'hunks.mjs'),
        '--scenario=react-router.minimal',
        '--base=HEAD',
        ...args,
      ],
      { cwd: root, encoding: 'utf8' },
    )
    assert.equal(status, 1, stderr)
    assert.doesNotMatch(stderr, /working tree packages:|base packages:/)
    return stderr
  }

  const groups = [`--group=declaration=${file}:1`, `--group=use=${file}:3`]
  const conflict = groupError(...groups)
  assert.match(conflict, /packages\/react-router\/src\/a\.ts:1-3/)
  assert.match(conflict, /declaration and use/)
  assert.match(conflict, /--unified 0/)
  assert.match(
    groupError(...groups, '--unified', '0', `--group=missing=${file}:2`),
    /--group missing selects no changed hunks/,
  )

  const overlap = groupError(
    `--group=both=${file}:1-3`,
    `--group=use=${file}:3`,
  )
  assert.match(overlap, /both and use/)
  assert.doesNotMatch(overlap, /--unified 0/)

  fs.unlinkSync(path.join(root, file))
  assert.match(
    groupError(`--group=all=${pkg}/src/**`, `--group=one=${file}`),
    /a\.ts \(deleted\).*all and one/,
  )
})

test('separate groups can select nearby hunks outside --files', () => {
  const units = createUnits(changes(), {
    by: 'hunk',
    files: parseFileSpecs('p/b.ts'),
    groups: [parseGroup('declaration=p/a.ts:1'), parseGroup('use=p/a.ts:3')],
  })
  assert.deepEqual(summarize(units), [
    [
      'group declaration (1 hunk in 1 file)',
      { 'p/a.ts': 'const x = 1\nkeep()\nuse(X)\n' },
    ],
    [
      'group use (1 hunk in 1 file)',
      { 'p/a.ts': 'const X = 1\nkeep()\nuse(x)\n' },
    ],
    ['p/b.ts:1 queueMicrotask(run)', { 'p/b.ts': bBase }],
  ])
})

test('rejects groups that select nothing or overlap', () => {
  assert.throws(
    () =>
      createUnits(changes(), { by: 'hunk', groups: [parseGroup('none=q/**')] }),
    /selects no changed hunks/,
  )
  assert.throws(
    () =>
      createUnits(changes(), {
        by: 'hunk',
        groups: [parseGroup('one=p/a.ts'), parseGroup('two=p/a.ts:3')],
      }),
    { message: 'p/a.ts:3 is in more than one --group (one and two).' },
  )
  assert.throws(() => parseGroup('p/a.ts'), /Invalid --group/)
})

test('finds unbound value names and ignores types and declarations', () => {
  const names = unboundValueNames(
    'x.tsx',
    `import { imported } from './y'
type T = Missing
interface I extends AlsoMissing {}
const local = imported + queueMicrotask.length
function f(param: Missing2) { return param + local + undeclared }
export const jsx = <div>{f(1)}</div>
`,
  )
  assert.deepEqual([...names].sort(), ['queueMicrotask', 'undeclared'])
})

test('treats values that only have a type-only import as unbound', () => {
  const names = unboundValueNames(
    'x.ts',
    `import type { Foo } from './foo'
import { type Bar } from './bar'
type T = Foo | Bar
export const value = [Foo, Bar]
`,
  )
  assert.deepEqual([...names].sort(), ['Bar', 'Foo'])
})

test('flags names a revert leaves undeclared, but not globals already used', () => {
  const all = changes()
  const [declaration, use, global] = createUnits(all, { by: 'hunk' })
  assert.deepEqual(undeclaredAfterRevert(declaration, all), ['X'])
  assert.deepEqual(undeclaredAfterRevert(use, all), ['x'])
  assert.deepEqual(undeclaredAfterRevert(global, all), [])
  const [rename] = createUnits(all, {
    by: 'hunk',
    groups: [parseGroup('rename=p/a.ts')],
  })
  assert.deepEqual(undeclaredAfterRevert(rename, all), [])
})
