import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarizeResults } from './summary.ts'
import type { Level } from './summary.ts'

function level(
  connections: number,
  requestsPerSecond: number,
  busy: Partial<Level> = {},
): Level {
  return {
    connections,
    requestsPerSecond,
    requests: requestsPerSecond,
    p50: 1,
    p95: 2,
    p99: 3,
    cpuMsPerRequest: 1,
    serverBusy: 1,
    clientBusy: 0.5,
    rssMb: 100,
    ...busy,
  }
}

test('takes the best level of each round and pairs rounds for the change', () => {
  // The machine slows down between rounds. The candidate is always 10% faster.
  const drift = [1000, 800, 600]
  const [baseline, candidate] = summarizeResults([
    {
      name: 'base',
      rounds: drift.map((max) => [level(1, 100), level(8, max), level(32, 90)]),
    },
    {
      name: 'new',
      rounds: drift.map((max) => [
        level(1, 100),
        level(8, max * 1.1),
        level(32, 90),
      ]),
    },
  ])
  assert.equal(baseline!.max, 800)
  assert.deepEqual(baseline!.range, [600, 1000])
  assert.equal(baseline!.connections, 8)
  assert.equal(baseline!.change, undefined)
  assert.deepEqual(baseline!.warnings, [])
  for (const value of Object.values(candidate!.change!)) {
    assert.ok(Math.abs(value - 10) < 1e-6)
  }
})

test('warns when the result may not be the maximum', () => {
  const warnings = (...levels: Array<Level>) =>
    summarizeResults([{ name: 'base', rounds: [levels] }])[0]!.warnings.join()
  const slow = level(32, 50)
  assert.match(warnings(level(8, 100, { clientBusy: 1 }), slow), /load client/)
  assert.match(
    warnings(level(8, 100, { serverBusy: 0.5 }), slow),
    /server was not saturated/,
  )
  assert.match(warnings(level(8, 100), level(32, 200)), /more connections/)
})
