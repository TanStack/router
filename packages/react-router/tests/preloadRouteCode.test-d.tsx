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
  const custom = createTrigger(() => {})
  expectTypeOf(custom).toExtend<PreloadTrigger>()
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
  linkOptions({
    to: '/',
    preload: preloadPlan({ data: any(focus(), hover()) }),
  })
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
})
