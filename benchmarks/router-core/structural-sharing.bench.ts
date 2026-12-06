import { expect, test } from 'vitest'
import { deepEqual, replaceEqualDeep } from '@tanstack/router-core'
import { benchName, consumeBenchValue, coreBenchOptions } from './helpers'

const CALLS_PER_ITERATION = 512

function createSnapshot(page: number) {
  return {
    pathname: '/catalog/hardware',
    search: {
      page,
      sort: 'newest',
      filters: {
        inStock: true,
        priceRange: { min: 100, max: 1_500 },
        tags: ['featured', 'usb-c', 'wireless', 'pro'],
      },
    },
    matches: [
      {
        id: '__root__',
        params: {},
        context: { locale: 'en-US', theme: 'system' },
      },
      {
        id: '/catalog/$category',
        params: { category: 'hardware' },
        context: { section: 'store', pageSize: 24 },
      },
    ],
  }
}

const baseline = createSnapshot(1)
const identicalClone = createSnapshot(1)
const partialUpdate = createSnapshot(2)

// Pre-bench sanity assertions verify referential sharing guarantees.
{
  const unchanged = replaceEqualDeep(baseline, identicalClone)
  expect(unchanged).toBe(baseline)

  const shared = replaceEqualDeep(baseline, partialUpdate)
  expect(shared).not.toBe(baseline)
  expect(shared.search.page).toBe(2)
  expect(shared.search.filters).toBe(baseline.search.filters)
  expect(shared.matches).toBe(baseline.matches)

  expect(deepEqual(baseline, identicalClone)).toBe(true)
  expect(deepEqual(baseline, partialUpdate)).toBe(false)
}

test('structuralSharing: replaceEqualDeep unchanged tree (512 calls)', async ({
  bench,
}) => {
  await bench(
    benchName('structuralSharing: replaceEqualDeep unchanged tree (512 calls)'),
    () => {
      let reused = 0
      for (let i = 0; i < CALLS_PER_ITERATION; i++) {
        const result = replaceEqualDeep(baseline, identicalClone)
        if (result === baseline) {
          reused++
        }
      }
      consumeBenchValue(reused)
    },
  ).run(coreBenchOptions)
})

test('structuralSharing: replaceEqualDeep partial leaf update (512 calls)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'structuralSharing: replaceEqualDeep partial leaf update (512 calls)',
    ),
    () => {
      let sharedCount = 0
      for (let i = 0; i < CALLS_PER_ITERATION; i++) {
        const result = replaceEqualDeep(baseline, partialUpdate)
        if (result.matches === baseline.matches) {
          sharedCount += result.search.page
        }
      }
      consumeBenchValue(sharedCount)
    },
  ).run(coreBenchOptions)
})

test('structuralSharing: deepEqual equal + unequal trees (512 calls)', async ({
  bench,
}) => {
  await bench(
    benchName('structuralSharing: deepEqual equal + unequal trees (512 calls)'),
    () => {
      let equalCount = 0
      for (let i = 0; i < CALLS_PER_ITERATION / 2; i++) {
        if (deepEqual(baseline, identicalClone)) {
          equalCount++
        }
        if (deepEqual(baseline, partialUpdate)) {
          equalCount++
        }
      }
      consumeBenchValue(equalCount)
    },
  ).run(coreBenchOptions)
})
