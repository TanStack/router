import assert from 'node:assert/strict'
import test from 'node:test'

import { parseDiff, parseFileSpecs } from './git-diff.mjs'
import {
  createUnits,
  parseGroup,
  unboundValueNames,
  undeclaredAfterRevert,
} from './units.mjs'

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
    /more than one --group/,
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
