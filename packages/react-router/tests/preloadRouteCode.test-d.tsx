import { expectTypeOf, test } from 'vitest'
import {
  Link,
  createRootRoute,
  createRoute,
  createRouter,
  linkOptions,
  preloadRouteCode,
} from '../src'
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
  preloadPlan,
} from '../src/triggers'
import type { PreloadPlan, PreloadTrigger } from '../src'

test('loaders can compare factory identities without registering them', () => {
  const setup = () => {}
  const custom = createTrigger(setup)
  expectTypeOf(custom).toExtend<PreloadTrigger>()
  expectTypeOf(setup).not.toExtend<PreloadTrigger>()
  expectTypeOf(idle()).not.toExtend<PreloadTrigger>()
  expectTypeOf('idle').not.toExtend<PreloadTrigger>()
  createRootRoute({
    loader: ({ preloadTrigger }) => {
      expectTypeOf(preloadTrigger).toEqualTypeOf<PreloadTrigger | undefined>()
      return preloadTrigger === idle || preloadTrigger === custom
    },
  })
})

test('the router and links accept the same preload plans', () => {
  const defaults = { code: idle(), data: hover() } satisfies PreloadPlan
  const routeTree = createRootRoute()
  const prepared = preloadPlan(defaults)
  createRouter({ routeTree, defaultPreload: prepared })
  ;<Link to="/" preload={prepared} />
  ;<Link to="/" preload={preloadPlan({ ...defaults, data: false })} />
  // @ts-expect-error Spread the original options, not a plan whose targets are already combined.
  preloadPlan({ ...prepared, data: false })
  // @ts-expect-error A trigger belongs under a target, not alongside one.
  preloadPlan({ ...hover(), code: idle() })
  linkOptions({
    to: '/',
    preload: preloadPlan({ data: any(focus(), hover()) }),
  })
  // @ts-expect-error A prepared plan only supports code and data.
  preloadPlan({ code: idle(), date: hover() })
  // @ts-expect-error Pass the descriptor, not the factory.
  preloadPlan({ data: hover })
  // @ts-expect-error Legacy strings are whole strategies, not target triggers.
  preloadPlan({ data: 'intent' })
})

test('code warming infers the destination from the supplied router', () => {
  const root = createRootRoute()
  const post = createRoute({
    getParentRoute: () => root,
    path: 'posts/$id',
    validateSearch: () => ({ page: 1 }),
  })
  const router = createRouter({ routeTree: root.addChildren([post]) })

  expectTypeOf(
    preloadRouteCode(router, {
      to: '/posts/$id',
      params: { id: '42' },
      search: { page: 1 },
    }),
  ).toEqualTypeOf<Promise<boolean>>()

  // @ts-expect-error This router has no such route
  void preloadRouteCode(router, { to: '/other' })
  // @ts-expect-error The post requires an id
  void preloadRouteCode(router, { to: '/posts/$id', search: { page: 1 } })
  void preloadRouteCode(router, {
    to: '/posts/$id',
    params: { id: '42' },
    // @ts-expect-error The search validator requires a number
    search: { page: '1' },
  })
})
