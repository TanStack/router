import { expectTypeOf, test } from 'vitest'
import {
  Link,
  createRootRoute,
  createRoute,
  createRouter,
  linkOptions,
  preloadRouteCode,
} from '../src'
import { any, createTrigger, focus, hover, idle } from '../src/triggers'
import type { LinkPreloadPlan, PreloadPlan, PreloadTrigger } from '../src'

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

test('router plans are concrete; only links can inherit targets', () => {
  const defaults = { code: idle(), data: hover() } satisfies PreloadPlan
  const routeTree = createRootRoute()
  createRouter({ routeTree, defaultPreload: defaults })
  createRouter({ routeTree, defaultPreload: any(focus(), hover()) })
  const link = { code: 'default', data: false } satisfies LinkPreloadPlan
  linkOptions({ to: '/', preload: link })
  ;<Link to="/" preload={{ code: 'default', data: focus() }} />
  // @ts-expect-error Only a Link can inherit a target.
  createRouter({ routeTree, defaultPreload: link })
  // @ts-expect-error Legacy strings are whole strategies, not target triggers.
  ;<Link to="/" preload={{ data: 'intent' }} />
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
