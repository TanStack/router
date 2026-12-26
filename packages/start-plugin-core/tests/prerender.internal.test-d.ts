import { describe, expectTypeOf, test } from 'vitest'
import { createLogger as createViteLogger } from 'vite'
import type { PrerenderHandler } from '../src/prerender'

describe('PrerenderHandler', () => {
  test("accepts Vite's logger", () => {
    expectTypeOf(createViteLogger()).toExtend<
      NonNullable<PrerenderHandler['logger']>
    >()
  })
})
