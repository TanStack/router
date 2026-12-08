import { describe, expectTypeOf, test } from 'vitest'
import { parseSearchWith, stringifySearchWith } from '../src'
import type { RouterOptions, SearchParser, SearchSerializer } from '../src'

type SearchOptions = NonNullable<RouterOptions<any, 'never'>['search']>

describe('search.format', () => {
  test('accepts the json and plain formats', () => {
    expectTypeOf<SearchOptions['format']>().toEqualTypeOf<
      'json' | 'plain' | undefined
    >()
  })
})

describe('parseSearchWith', () => {
  test('returns a SearchParser for existing and new call forms', () => {
    expectTypeOf(parseSearchWith(JSON.parse)).toExtend<SearchParser>()
    expectTypeOf(parseSearchWith()).toExtend<SearchParser>()
    expectTypeOf(
      parseSearchWith(null, { inferTypes: false }),
    ).toExtend<SearchParser>()
  })

  test('accepts a nullable parser and optional inferTypes', () => {
    expectTypeOf(parseSearchWith)
      .parameter(0)
      .toEqualTypeOf<((str: string) => any) | null | undefined>()
    expectTypeOf(parseSearchWith)
      .parameter(1)
      .toEqualTypeOf<{ inferTypes?: boolean } | undefined>()
  })
})

describe('stringifySearchWith', () => {
  test('returns a SearchSerializer for existing and new call forms', () => {
    expectTypeOf(
      stringifySearchWith(JSON.stringify),
    ).toExtend<SearchSerializer>()
    expectTypeOf(
      stringifySearchWith(JSON.stringify, JSON.parse),
    ).toExtend<SearchSerializer>()
    expectTypeOf(stringifySearchWith(null, null)).toExtend<SearchSerializer>()
  })

  test('accepts a nullable serializer and parser', () => {
    expectTypeOf(stringifySearchWith)
      .parameter(0)
      .toEqualTypeOf<((search: any) => string) | null>()
    expectTypeOf(stringifySearchWith)
      .parameter(1)
      .toEqualTypeOf<((str: string) => any) | null | undefined>()
  })
})
