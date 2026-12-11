import { expectTypeOf, test } from 'vitest'
import { getStartContext, runWithStartContext } from '../src/native'
import type { StartStorageContext } from '../src/native'

declare const context: StartStorageContext

test('runWithStartContext resolves the callback result', () => {
  expectTypeOf(runWithStartContext(context, () => 1)).toEqualTypeOf<
    Promise<number>
  >()
  expectTypeOf(
    runWithStartContext(context, async () => 'value' as const),
  ).toEqualTypeOf<Promise<'value'>>()
})

test('getStartContext returns a context by default', () => {
  expectTypeOf(getStartContext()).toEqualTypeOf<StartStorageContext>()
  expectTypeOf(
    getStartContext({ throwIfNotFound: true }),
  ).toEqualTypeOf<StartStorageContext>()
})

test('getStartContext may return undefined when not throwing', () => {
  expectTypeOf(getStartContext({ throwIfNotFound: false })).toEqualTypeOf<
    StartStorageContext | undefined
  >()
})
