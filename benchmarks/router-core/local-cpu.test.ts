import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { readCpuReport } from '../local-cpu-results.ts'

test('local CPU benchmarks select a project file and test without shell expansion', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'local-cpu-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const suite = join(root, 'benchmarks/client-nav')
  const scenario = join(suite, 'scenarios/loaders/react')
  mkdirSync(scenario, { recursive: true })
  writeFileSync(join(suite, 'package.json'), '{"type":"module"}')
  symlinkSync(
    join(import.meta.dirname, 'node_modules'),
    join(suite, 'node_modules'),
    'dir',
  )
  mkdirSync(join(root, 'node_modules/.bin'), { recursive: true })
  const nx = join(root, 'node_modules/.bin/nx')
  writeFileSync(nx, '#!/usr/bin/env node\n', { mode: 0o755 })
  writeFileSync(
    join(scenario, 'vite.config.ts'),
    'export default { root: import.meta.dirname }',
  )
  writeFileSync(
    join(scenario, 'speed.other.bench.ts'),
    `throw new Error('unselected benchmark file')`,
  )
  const file = 'benchmarks/client-nav/scenarios/loaders/react/speed.bench.ts'
  writeFileSync(
    join(root, file),
    `import { test } from 'vitest'
     test('run (one)', async ({ bench }) => {
       console.warn('warning from a successful benchmark')
       await bench('selected workload', () => {}).run({
         time: 0, iterations: 5, warmupTime: 0, warmupIterations: 0
       })
     })
     test('run two', () => { throw new Error('unselected workload') })`,
  )
  const run = (pattern: string, ...args: Array<string>) =>
    spawnSync(
      process.execPath,
      [
        resolve(import.meta.dirname, '../local-cpu.mjs'),
        'client-nav',
        file,
        '--testNamePattern',
        pattern,
        ...args,
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, CI: '1', TSR_BENCHMARK_OWNER: '' },
      },
    )

  const selected = run('^run \\(one\\)$', '--outputFile', 'results.json')
  assert.equal(selected.status, 0, selected.stdout + selected.stderr)
  assert.match(selected.stderr, /warning from a successful benchmark/)
  assert.match(
    selected.stdout,
    /selected workload.*mean .*ms.*max .*ms.*RME .*%.*5 samples/,
  )
  const cases = readCpuReport(
    { cwd: suite, outputFile: join(root, 'results.json') },
    {
      suite: 'client-nav',
      file: 'scenarios/loaders/react/speed.bench.ts',
      testNamePattern: '^run \\(one\\)$',
    },
  )
  assert.deepEqual(
    [...cases.values()].map((row) => row.name),
    ['selected workload'],
  )

  const empty = run('no such test')
  assert.notEqual(empty.status, 0)
  assert.match(empty.stderr, /No benchmarks matched/)

  const rejected = run('run two')
  assert.notEqual(rejected.status, 0)
  assert.match(rejected.stdout + rejected.stderr, /unselected workload/)

  writeFileSync(nx, '#!/usr/bin/env node\nprocess.exit(7)')
  const failed = run('one')
  assert.equal(failed.status, 7)
  assert.doesNotMatch(failed.stdout, /selected workload/)
})
