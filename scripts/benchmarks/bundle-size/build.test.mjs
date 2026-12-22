import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { build } from './build.mjs'
import { resolveBundleFiles } from './measure.mjs'

test('distinguishes a missing Rsbuild initial graph from an explicitly empty one', async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-rsbuild-'))
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(outDir, 'client'))
  const scenario = { id: 'app', toolchain: 'rsbuild' }
  function resolve(initial) {
    fs.writeFileSync(
      path.join(outDir, 'client/manifest.json'),
      JSON.stringify({
        entries: { index: { initial } },
        allFiles: ['lazy.js'],
      }),
    )
    return resolveBundleFiles({ outDir, scenario })
  }
  await assert.rejects(resolve(undefined), /initial\.js/)
  await assert.rejects(resolve({ js: 'entry.js' }), /initial\.js/)
  const result = await resolve({ js: [] })
  assert.deepEqual(result.initialJsFiles, [])
  assert.deepEqual(result.jsFiles, ['lazy.js'])
})

test('generates a fresh report after a successful Nx run, including cache hits', () => {
  /** @type {string[][]} */
  const calls = []
  const status = build(
    ['--outputStyle=stream', '--skipRemoteCache'],
    (_command, args, options) => {
      calls.push(args)
      assert.equal(options.stdio, 'inherit')
      assert.ok(!('shell' in options))
      return { status: 0 }
    },
  )
  assert.equal(status, 0)
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0], [
    'exec',
    'nx',
    'run',
    '@benchmarks/bundle-size:measure',
    '--outputStyle=stream',
    '--skipRemoteCache',
  ])
  assert.equal(path.basename(calls[1]?.[0] || ''), 'report.mjs')
})

test('does not report stale measurements after a failed or interrupted build', () => {
  for (const exitCode of [2, null]) {
    let calls = 0
    assert.equal(
      build([], () => {
        calls++
        return { status: exitCode }
      }),
      exitCode || 1,
    )
    assert.equal(calls, 1)
  }
})

test('propagates report failures', () => {
  let calls = 0
  assert.equal(
    build([], () => ({ status: ++calls === 1 ? 0 : 3 })),
    3,
  )
})
