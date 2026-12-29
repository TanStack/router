import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { promiseHooks } from 'node:v8'
import { countPromises } from './ssr-promises.ts'

test('the external await control isolates an extra promise reaction', async () => {
  const resolved = Promise.resolve()
  const control = await countPromises(() => resolved)
  const reaction = await countPromises(() => resolved.then(() => {}))
  assert.deepEqual(reaction, {
    init: control.init + 1,
    before: control.before + 1,
  })
})

test('a rejected load stops the hook and propagates the error', async (t) => {
  const stop = t.mock.fn()
  t.mock.method(promiseHooks, 'createHook', () => stop)
  const failure = new Error('load failed')
  await assert.rejects(
    countPromises(() => Promise.reject(failure)),
    failure,
  )
  assert.equal(stop.mock.callCount(), 1)
})

// The unit runner selects the browser export. Run the probe in its own isolate.
function probe(nodeEnv: string, ...args: Array<string>) {
  return spawnSync(process.execPath, [...args, 'ssr-promises.ts'], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: nodeEnv },
  })
}

test('the production probe reports repeated server loads separately from the control', () => {
  const result = probe('production')
  assert.equal(result.status, 0, result.stderr)
  const { requests, externalAwait, loads } = JSON.parse(result.stdout)
  assert.ok(requests > 1)
  assert.ok(externalAwait.init > 0 && externalAwait.before > 0)
  const cases = new Map<number, Set<string>>()
  for (const { scenario, depth, init, before } of loads) {
    const names = cases.get(depth) ?? new Set<string>()
    names.add(scenario)
    cases.set(depth, names)
    assert.ok(Number.isInteger(init) && Number.isInteger(before))
  }
  assert.ok(cases.size > 1)
  for (const names of cases.values()) {
    assert.deepEqual(names, new Set(['none', 'leaf', 'mixed']))
  }
})

test('the probe refuses non-production runs', () => {
  const result = probe('development')
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Use NODE_ENV=production/)
})

test('the probe refuses client resolution', () => {
  const result = probe('production', '--conditions=browser')
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Expected the Node server export/)
})
