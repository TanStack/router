import { expect, test } from 'vitest'
import {
  benchName,
  consumeBenchValue,
  coreBenchOptions,
  createBenchHistory,
  createCoreBenchRouter,
  createMixedRouteTree,
} from './helpers'

const BATCH_SIZE = 64
// `processedTree.matchCache` is a 1000-entry SIEVE cache; cycling 32 x 64 = 2048
// distinct paths guarantees every cold-match call misses the cache and walks
// the segment trie + param extraction instead of measuring cache hits.
const COLD_POOL_BATCHES = 32
const COLD_POOL_SIZE = BATCH_SIZE * COLD_POOL_BATCHES

function createMatchRouter() {
  const history = createBenchHistory('/static-0/overview')
  const router = createCoreBenchRouter({
    routeTree: createMixedRouteTree(100),
    history,
  })
  history.destroy()
  return router
}

// Keep warm-cache and cold-miss routers separate so cold pools never evict
// the warm paths regardless of test execution order.
const warmRouter = createMatchRouter()
const coldRouter = createMatchRouter()

const emptySearch = {}

const warmPaths = Array.from({ length: BATCH_SIZE }, (_, index) => {
  const slot = index % 25
  if (index % 2 === 0) {
    return `/static-${slot * 4}/overview`
  }
  return `/orgs/acme-${index}/items-${slot * 4 + 1}/item-${index}`
})

const coldNestedBatches = Array.from(
  { length: COLD_POOL_BATCHES },
  (_, batch) =>
    Array.from({ length: BATCH_SIZE }, (_, offset) => {
      const id = batch * BATCH_SIZE + offset
      const slot = (id % 25) * 4 + 1
      return `/orgs/acme-${id}/items-${slot}/item-${id}`
    }),
)

const coldOptionalAndAffixBatches = Array.from(
  { length: COLD_POOL_BATCHES },
  (_, batch) =>
    Array.from({ length: BATCH_SIZE }, (_, offset) => {
      const id = batch * BATCH_SIZE + offset
      const slot = (id % 25) * 4 + 2
      if (offset % 2 === 0) {
        return `/catalog-${slot}/en-US/preitem-${id}post`
      }
      return `/catalog-${slot}/preitem-${id}post`
    }),
)

const coldSplatAndNotFoundBatches = Array.from(
  { length: COLD_POOL_BATCHES },
  (_, batch) =>
    Array.from({ length: BATCH_SIZE }, (_, offset) => {
      const id = batch * BATCH_SIZE + offset
      const slot = (id % 25) * 4 + 3
      if (offset % 2 === 0) {
        return `/files-${slot}/prefixdocs%2Fguide%20${id}.txt`
      }
      return `/missing-${id}/unknown/path`
    }),
)

// Pre-warm the warm-cache router, verify match results on public APIs, and
// pre-fill the cold router's 1000-entry SIEVE cache with throwaway paths so
// every cold benchmark runs against a full cache (miss + eviction) regardless
// of test order or mode.
{
  for (const path of warmPaths) {
    warmRouter.matchRoutes(path, emptySearch)
  }

  const staticMatch = warmRouter.matchRoutes(warmPaths[0]!, emptySearch)
  expect(staticMatch).toHaveLength(2)
  expect(staticMatch[1]?.routeId).toBe('/static-0/overview')

  const nestedMatch = coldRouter.matchRoutes(
    coldNestedBatches[COLD_POOL_BATCHES - 1]![0]!,
    emptySearch,
  )
  expect(nestedMatch).toHaveLength(2)
  expect(nestedMatch[1]?.params).toEqual({
    orgId: `acme-${COLD_POOL_SIZE - BATCH_SIZE}`,
    itemId: `item-${COLD_POOL_SIZE - BATCH_SIZE}`,
  })

  const withLocale = coldRouter.matchRoutes(
    coldOptionalAndAffixBatches[COLD_POOL_BATCHES - 1]![0]!,
    emptySearch,
  )
  expect(withLocale[1]?.params).toEqual({
    locale: 'en-US',
    slug: `item-${COLD_POOL_SIZE - BATCH_SIZE}`,
  })

  const withoutLocale = coldRouter.matchRoutes(
    coldOptionalAndAffixBatches[COLD_POOL_BATCHES - 1]![1]!,
    emptySearch,
  )
  expect(withoutLocale[1]?.params).toEqual({
    locale: undefined,
    slug: `item-${COLD_POOL_SIZE - BATCH_SIZE + 1}`,
  })

  const splatMatch = coldRouter.matchRoutes(
    coldSplatAndNotFoundBatches[COLD_POOL_BATCHES - 1]![0]!,
    emptySearch,
  )
  expect(splatMatch[1]?.params).toEqual({
    '*': `docs/guide ${COLD_POOL_SIZE - BATCH_SIZE}`,
    _splat: `docs/guide ${COLD_POOL_SIZE - BATCH_SIZE}`,
  })

  const missingMatch = coldRouter.matchRoutes(
    coldSplatAndNotFoundBatches[COLD_POOL_BATCHES - 1]![1]!,
    emptySearch,
  )
  expect(missingMatch).toHaveLength(1)
  expect(missingMatch[0]?.routeId).toBe('__root__')
  expect(missingMatch[0]?._notFound).toBe(true)

  for (let i = 0; i < 1024; i++) {
    coldRouter.matchRoutes(`/prefill-${i}/unknown`, emptySearch)
  }
}

let nestedBatchCursor = 0
let optionalBatchCursor = 0
let splatBatchCursor = 0

test('matchRoutes: warm cache hits (64 paths)', async ({ bench }) => {
  await bench(benchName('matchRoutes: warm cache hits (64 paths)'), () => {
    let matchedCount = 0
    for (const path of warmPaths) {
      const matches = warmRouter.matchRoutes(path, emptySearch)
      matchedCount += matches.length
    }
    consumeBenchValue(matchedCount)
  }).run(coreBenchOptions)
})

test('matchRoutes: cold nested params (64 paths)', async ({ bench }) => {
  await bench(benchName('matchRoutes: cold nested params (64 paths)'), () => {
    const batch = coldNestedBatches[nestedBatchCursor]!
    nestedBatchCursor = (nestedBatchCursor + 1) % COLD_POOL_BATCHES
    let matchedCount = 0
    for (const path of batch) {
      const matches = coldRouter.matchRoutes(path, emptySearch)
      matchedCount += matches.length
    }
    consumeBenchValue(matchedCount)
  }).run(coreBenchOptions)
})

test('matchRoutes: cold optional + prefixed/suffixed params (64 paths)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'matchRoutes: cold optional + prefixed/suffixed params (64 paths)',
    ),
    () => {
      const batch = coldOptionalAndAffixBatches[optionalBatchCursor]!
      optionalBatchCursor = (optionalBatchCursor + 1) % COLD_POOL_BATCHES
      let matchedCount = 0
      for (const path of batch) {
        const matches = coldRouter.matchRoutes(path, emptySearch)
        matchedCount += matches.length
      }
      consumeBenchValue(matchedCount)
    },
  ).run(coreBenchOptions)
})

test('matchRoutes: cold encoded splats + not-found fallback (64 paths)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'matchRoutes: cold encoded splats + not-found fallback (64 paths)',
    ),
    () => {
      const batch = coldSplatAndNotFoundBatches[splatBatchCursor]!
      splatBatchCursor = (splatBatchCursor + 1) % COLD_POOL_BATCHES
      let matchedCount = 0
      for (const path of batch) {
        const matches = coldRouter.matchRoutes(path, emptySearch)
        matchedCount += matches.length
      }
      consumeBenchValue(matchedCount)
    },
  ).run(coreBenchOptions)
})
