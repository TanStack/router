import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const script = join(import.meta.dirname, 'ts-symbol-references.mjs')

/** @param {import('node:test').TestContext} t */
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'symbol-references-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  writeFileSync(
    join(cwd, 'tsconfig.json'),
    '{"compilerOptions":{"noLib":true,"types":[]},"files":["input.ts"]}',
  )
  writeFileSync(
    join(cwd, 'input.ts'),
    `const kept = 'removed'
function first(arg: number) { return kept }
/** @removed */
function second(arg: number) {}
`,
  )

  /** @param {...string} args */
  function run(...args) {
    return spawnSync(
      process.execPath,
      [
        script,
        '--',
        '--project',
        'tsconfig.json',
        '--file',
        'input.ts',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    )
  }

  return { cwd, run }
}

test('only --expect-absent succeeds for a deleted identifier', (t) => {
  const { run } = fixture(t)
  const missing = run('--symbol', 'removed')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /Symbol not found in input\.ts: removed/)

  const absent = run('--symbol', 'removed', '--expect-absent')
  assert.equal(absent.status, 0, absent.stderr)
  assert.match(absent.stdout, /removed.*input\.ts/)

  const present = run('--symbol', 'kept')
  assert.equal(present.status, 0, present.stderr)
  assert.match(present.stdout, /Found 2 references for kept at input\.ts:1:7/)
})

test('--expect-absent reports remaining identifiers, including ambiguous ones', (t) => {
  const { cwd, run } = fixture(t)
  const kept = run('--expect-absent', '--symbol', 'kept')
  assert.equal(kept.status, 1)
  assert.match(kept.stderr, /kept.*input\.ts:1:7/s)

  const ambiguous = run('--expect-absent', '--symbol', 'arg')
  assert.equal(ambiguous.status, 1)
  assert.match(ambiguous.stderr, /arg.*input\.ts:2:16.*input\.ts:4:17/s)

  writeFileSync(join(cwd, 'input.ts'), '/** See {@link removed} */\nremoved()')
  const dangling = run('--expect-absent', '--symbol', 'removed')
  assert.equal(dangling.status, 1)
  assert.match(dangling.stderr, /removed.*input\.ts:1:16.*input\.ts:2:1/s)
})

test('--expect-absent does not turn invalid lookups into success', (t) => {
  const { cwd, run } = fixture(t)
  const args = ['--expect-absent', '--symbol', 'removed']
  const position = run(...args, '--line', '1', '--column', '7')
  assert.equal(position.status, 1)
  assert.match(position.stderr, /--line.*--column/)
  assert.equal(run('--expect-absent', '--symbol', 'kept()').status, 1)
  assert.equal(run(...args, '--symbol', 'other').status, 1)
  assert.equal(run(...args, '--col', '1').status, 1)

  writeFileSync(join(cwd, 'input.ts'), 'const kept = ')
  const malformed = run(...args)
  assert.equal(malformed.status, 1)
  assert.match(malformed.stderr, /TS1109/)

  writeFileSync(join(cwd, 'other.ts'), '')
  writeFileSync(join(cwd, 'tsconfig.json'), '{"files":["other.ts"]}')
  const excluded = run(...args)
  assert.equal(excluded.status, 1)
  assert.match(excluded.stderr, /not in the TypeScript program/)
})
