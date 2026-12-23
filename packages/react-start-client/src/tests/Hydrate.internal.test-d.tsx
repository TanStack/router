import { expectTypeOf, test } from 'vitest'
import type {
  HydrateProps,
  HydrationStrategy,
} from '@tanstack/react-start-client/Hydrate'
import type { HydrationStrategy as CoreHydrationStrategy } from '@tanstack/start-client-core/hydration'
import type { ReactNode } from 'react'

test('Hydrate requires a framework-renderable strategy', () => {
  expectTypeOf<CoreHydrationStrategy>().not.toMatchTypeOf<HydrationStrategy>()

  expectTypeOf<{
    when: CoreHydrationStrategy
    children: ReactNode
  }>().not.toMatchTypeOf<HydrateProps>()
})
