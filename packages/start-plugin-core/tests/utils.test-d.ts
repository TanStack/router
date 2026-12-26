import { describe, expectTypeOf, test } from 'vitest'
import { createLogger as createViteLogger } from 'vite'
import { createLogger } from '../src/utils'
import type { BaseLogger } from '../src/utils'
import type { PrerenderHandler } from '../src/prerender'

describe('createLogger', () => {
  test('returns the same logger shape with and without a base logger', () => {
    const consoleLogger = createLogger('prerender')
    const baseLogger: BaseLogger = {
      info: () => {},
      warn: () => {},
      error: () => {},
    }

    expectTypeOf(createLogger('prerender', baseLogger)).toEqualTypeOf(
      consoleLogger,
    )
    expectTypeOf(consoleLogger).toEqualTypeOf<{
      log: (...args: any) => void
      debug: (...args: any) => void
      info: (...args: any) => void
      warn: (...args: any) => void
      error: (...args: any) => void
    }>()
  })

  test("accepts Vite's logger as a base logger", () => {
    expectTypeOf(createViteLogger()).toExtend<BaseLogger>()
    expectTypeOf(createViteLogger()).toExtend<
      NonNullable<PrerenderHandler['logger']>
    >()
  })

  test('rejects a base logger without every forwarded level', () => {
    // @ts-expect-error `error` is required
    createLogger('prerender', { info: () => {}, warn: () => {} })
  })
})
