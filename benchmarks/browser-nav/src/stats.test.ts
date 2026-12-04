import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, median, tCritical95 } from './stats.ts'

const band = { ms: 1, percent: 3 }

test('median handles odd and even lengths', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})

test('t critical values fall back to the normal value beyond the table', () => {
  assert.equal(tCritical95(5), 2.571)
  assert.equal(tCritical95(100), 1.96)
})

test('identical replicas are the same', () => {
  const result = compare([16, 16, 16, 16], [16, 16, 16, 16], band)
  assert.equal(result.verdict, 'same')
  assert.equal(result.low, 0)
  assert.equal(result.high, 0)
})

test('a consistent one-frame delay is slower with a degenerate CI', () => {
  const result = compare([15, 15, 15, 15], [31.7, 31.7, 31.7, 31.7], band)
  assert.equal(result.verdict, 'slower')
  assert.ok(Math.abs(result.delta - 16.7) < 1e-9)
  assert.equal(result.low, result.high)
})

test('a consistent improvement is faster', () => {
  const result = compare([31, 32, 31, 32], [15, 16, 15, 16], band)
  assert.equal(result.verdict, 'faster')
  assert.ok(result.high < 0)
})

test('a small significant change inside the band is not reported as slower', () => {
  const result = compare([10, 10, 10, 10], [10.2, 10.3, 10.2, 10.3], band)
  assert.equal(result.verdict, 'same')
})

test('noisy differences are inconclusive', () => {
  const result = compare([10, 20, 10, 20], [20, 10, 25, 5], band)
  assert.equal(result.verdict, 'inconclusive')
})

test('relative change is null for non-positive baselines', () => {
  assert.equal(compare([0, 0], [1, 1], band).percent, null)
})
