import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyHolm, compare, median, tCritical95, tTestP } from './stats.ts'

const band = { ms: 1, percent: 3 }

test('median handles odd and even lengths', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})

test('t critical values beyond the table are Student-t, not normal', () => {
  assert.equal(tCritical95(5), 2.571)
  assert.ok(Math.abs(tCritical95(31) - 2.0395) < 1e-3)
  assert.ok(Math.abs(tCritical95(100) - 1.984) < 1e-3)
})

test('identical replicas are the same', () => {
  const result = compare([16, 16, 16, 16], [16, 16, 16, 16], band)
  assert.equal(result.verdict, 'same')
  assert.equal(result.low, 0)
  assert.equal(result.high, 0)
})

test('a short run of identical differences is not proof of a regression', () => {
  const result = compare([15, 15, 15, 15], [31.7, 31.7, 31.7, 31.7], band)
  assert.equal(result.verdict, 'inconclusive')
  assert.ok(Math.abs(result.delta - 16.7) < 1e-9)
  assert.equal(result.p, 0.125)
  assert.equal(compare([0, 50], [50, 100], band).verdict, 'inconclusive')
  const a = [15, 16, 15, 16]
  const b = [31.7, 32.7, 31.7, 32.7]
  assert.equal(compare(a, b, band).p, 0.125)
  assert.equal(compare(b, a, band).p, 0.125)
  const elapsed = [1000, 2000, 3000, 4000].map((start) => start + 2.1 - start)
  assert.equal(compare([1, 1, 1, 1], elapsed, band).p, 0.125)
})

test('a consistent improvement is faster', () => {
  const result = compare([31, 32, 31, 32], [15, 16, 15, 16.1], band)
  assert.equal(result.verdict, 'faster')
  assert.ok(result.high < 0)
})

test('a small significant change inside the band is not reported as slower', () => {
  const result = compare([10, 10, 10, 10], [10.2, 10.3, 10.2, 10.3], band)
  assert.equal(result.verdict, 'same')
  const a = Array<number>(8).fill(3.4)
  const b = Array<number>(8).fill(4.4)
  assert.equal(compare(a, b, band).verdict, 'same')
  assert.equal(compare(b, a, band).verdict, 'same')
})

test('noisy differences are inconclusive', () => {
  const result = compare([10, 20, 10, 20], [20, 10, 25, 5], band)
  assert.equal(result.verdict, 'inconclusive')
})

test('relative change is null for non-positive baselines', () => {
  assert.equal(compare([0, 0], [1, 1], band).percent, null)
})

test('t-test p-values match the critical value table', () => {
  assert.ok(Math.abs(tTestP(2.571, 5) - 0.05) < 1e-3)
  assert.ok(Math.abs(tTestP(12.706, 1) - 0.05) < 1e-3)
  assert.ok(Math.abs(tTestP(0, 7) - 1) < 1e-9)
  assert.equal(tTestP(Number.NaN, 5), 1)
})

test('Holm keeps strong effects and drops chance findings in a large family', () => {
  const strong = compare([15, 15.2, 15.1, 15], [32, 31.8, 31.9, 32.1], band)
  // p ≈ 0.03: significant alone, not among 50 comparisons.
  const chance = compare([30, 31, 30, 31], [31.5, 32, 31.8, 32.9], band)
  const nulls = Array.from({ length: 48 }, () =>
    compare([10, 11, 10, 11], [10.5, 10.4, 11.2, 10.6], band),
  )
  assert.equal(chance.verdict, 'slower')
  applyHolm([strong, chance, ...nulls])
  assert.equal(strong.verdict, 'slower')
  assert.equal(chance.verdict, 'inconclusive')
})
