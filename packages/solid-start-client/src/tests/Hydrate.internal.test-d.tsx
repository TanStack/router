import { expectTypeOf, test } from 'vitest'
import type {
  HydrateProps,
  HydrationStrategy,
} from '@tanstack/solid-start-client/Hydrate'
import type { HydrationStrategy as CoreHydrationStrategy } from '@tanstack/start-client-core/hydration'
import type { JSX } from 'solid-js'

test('Hydrate requires a framework-renderable strategy', () => {
  expectTypeOf<CoreHydrationStrategy>().not.toMatchTypeOf<HydrationStrategy>()

  expectTypeOf<{
    when: CoreHydrationStrategy
    children: JSX.Element
  }>().not.toMatchTypeOf<HydrateProps>()
})
