import { expect, test } from 'vitest'
import {
  defaultParseSearch,
  defaultStringifySearch,
} from '@tanstack/router-core'
import { benchName, consumeBenchValue, coreBenchOptions } from './helpers'

const PARSE_ROUNDS = 32
const STRINGIFY_ROUNDS = 32
const ROUND_TRIP_ROUNDS = 16

const sampleSearchObjects: Array<Record<string, unknown>> = [
  { tab: 'specs', filter: 'available', category: 'hardware', sort: 'newest' },
  {
    tab: 'specs',
    page: 2,
    filters: ['available', 'featured'],
    exactPage: '2',
  },
  {
    nested: { active: true, depth: 3, tags: ['router', 'core'] },
    enabled: true,
    empty: '',
  },
  {
    file: '.env',
    path: '/products/alpha',
    positive: '+1',
    priority: '!important',
  },
  {
    numberStr: '123',
    boolStr: 'true',
    objectStr: '{"nested":true}',
    arrayStr: '[1,2,3]',
  },
  {
    truthy: 'true_value',
    falsy: 'false-value',
    nullable: 'null.value',
    count: 42,
  },
  {
    q: 'hello world & more',
    cursor: 'eyJwYWdlIjozfQ==',
    includeArchived: false,
    limit: 50,
  },
  {
    first: '',
    second: 'framework',
    third: 'name',
    fourth: 'table',
  },
]

const sampleQueryStrings = sampleSearchObjects.map((obj) =>
  defaultStringifySearch(obj),
)

// Pre-bench sanity assertions: parse(stringify(x)) round-trips every sample.
for (let i = 0; i < sampleSearchObjects.length; i++) {
  expect(defaultParseSearch(sampleQueryStrings[i]!)).toEqual(
    sampleSearchObjects[i],
  )
}

test('searchParams: defaultParseSearch mixed queries (256 calls)', async ({
  bench,
}) => {
  await bench(
    benchName('searchParams: defaultParseSearch mixed queries (256 calls)'),
    () => {
      let keyCount = 0
      for (let round = 0; round < PARSE_ROUNDS; round++) {
        for (const queryString of sampleQueryStrings) {
          const parsed = defaultParseSearch(queryString)
          keyCount += Object.keys(parsed).length
        }
      }
      consumeBenchValue(keyCount)
    },
  ).run(coreBenchOptions)
})

test('searchParams: defaultStringifySearch mixed objects (256 calls)', async ({
  bench,
}) => {
  await bench(
    benchName('searchParams: defaultStringifySearch mixed objects (256 calls)'),
    () => {
      let totalLength = 0
      for (let round = 0; round < STRINGIFY_ROUNDS; round++) {
        for (const searchObject of sampleSearchObjects) {
          totalLength += defaultStringifySearch(searchObject).length
        }
      }
      consumeBenchValue(totalLength)
    },
  ).run(coreBenchOptions)
})

test('searchParams: parse + stringify round trip (128 calls)', async ({
  bench,
}) => {
  await bench(
    benchName('searchParams: parse + stringify round trip (128 calls)'),
    () => {
      let totalLength = 0
      for (let round = 0; round < ROUND_TRIP_ROUNDS; round++) {
        for (const searchObject of sampleSearchObjects) {
          const serialized = defaultStringifySearch(searchObject)
          const parsed = defaultParseSearch(serialized)
          totalLength += serialized.length + Object.keys(parsed).length
        }
      }
      consumeBenchValue(totalLength)
    },
  ).run(coreBenchOptions)
})
