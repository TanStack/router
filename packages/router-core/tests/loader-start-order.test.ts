import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRouter } from '../src'
import type { Atom } from '@tanstack/store'

function setup(
  loader: (ctx: any) => any,
  options: {
    onError?: (error: unknown) => void
    childLoader?: typeof loader
  } = {},
) {
  const rootRoute = new BaseRootRoute({})
  const homeRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const postsRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    loader,
    onError: options.onError,
  })
  const postRoute = new BaseRoute({
    getParentRoute: () => postsRoute,
    path: '$id',
    loader: options.childLoader,
  })
  const otherRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
  })
  return createTestRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      postsRoute.addChildren([postRoute]),
      otherRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
}

// Framework bindings render location subscribers in a microtask queued while
// the pending location is published. The loader's I/O should already be
// running by then instead of waiting for that render.
test('a navigation starts its loader before work queued by location subscribers', async () => {
  const events: Array<string> = []
  const router = setup(() => {
    events.push('loader')
  })
  await router.load()
  // The test router's store config creates @tanstack/store atoms.
  const location = router.stores.location as unknown as Atom<unknown>
  const subscription = location.subscribe(() => {
    queueMicrotask(() => events.push('location subscriber'))
  })

  await router.navigate({ to: '/posts' })
  subscription.unsubscribe()

  expect(events).toEqual(['loader', 'location subscriber'])
})

test('the loader of a layout starts before the one of its page', async () => {
  const events: Array<string> = []
  const router = setup(() => void events.push('layout'), {
    childLoader: () => void events.push('page'),
  })
  await router.load()

  await router.navigate({ to: '/posts/$id', params: { id: '1' } })

  expect(events).toEqual(['layout', 'page'])
})

test.each([
  [
    'a preload',
    (router: AnyRouter) => router.preloadRoute({ to: '/posts' } as any),
  ],
  [
    'a synchronous load',
    (router: AnyRouter) => {
      router.history.push('/posts')
      return router.load({ sync: true })
    },
  ],
])('%s returns before its loader starts', async (_, start) => {
  const events: Array<string> = []
  const router = setup(() => void events.push('loader'))
  await router.load()

  const loaded = start(router)
  events.push('returned')
  await loaded

  expect(events).toEqual(['returned', 'loader'])
})

test('two synchronous reloads in one task run a loader once', async () => {
  const loader = vi.fn()
  const router = setup(loader)
  await router.navigate({ to: '/posts' })
  expect(loader).toHaveBeenCalledOnce()

  await Promise.all([
    router.invalidate({ sync: true }),
    router.invalidate({ sync: true }),
  ])

  expect(loader).toHaveBeenCalledTimes(2)
})

test('a loader that synchronously preloads its own route shares its work', async () => {
  let router!: ReturnType<typeof setup>
  let preload: Promise<unknown> | undefined
  const loader = vi.fn(() => {
    preload ??= router.preloadRoute({ to: '/posts' })
    return 'posts'
  })
  router = setup(loader)
  await router.load()

  await router.navigate({ to: '/posts' })
  await preload

  expect(loader).toHaveBeenCalledTimes(1)
  expect(router.state.matches.at(-1)?.loaderData).toBe('posts')
})

test('a loader that synchronously preloads its own route shares its synchronous failure', async () => {
  let router!: ReturnType<typeof setup>
  let preload: Promise<unknown> | undefined
  const error = new Error('posts failed')
  const onError = vi.fn()
  const loader = vi.fn(() => {
    preload ??= router.preloadRoute({ to: '/posts' })
    throw error
  })
  router = setup(loader, { onError })
  await router.load()

  await router.navigate({ to: '/posts' })
  await preload

  expect(loader).toHaveBeenCalledTimes(1)
  expect(onError).toHaveBeenCalledTimes(1)
  expect(router.state.matches.at(-1)).toMatchObject({ status: 'error', error })
})

test('a parent loader that synchronously preloads its unplanned child shares both loaders', async () => {
  let router!: ReturnType<typeof setup>
  let preload: Promise<unknown> | undefined
  const loader = vi.fn(() => {
    preload ??= router.preloadRoute({
      to: '/posts/$id',
      params: { id: '1' },
    })
    return 'posts'
  })
  const childLoader = vi.fn(
    async ({ parentMatchPromise }) =>
      `${(await parentMatchPromise).loaderData} 1`,
  )
  router = setup(loader, { childLoader })
  await router.load()

  await router.navigate({ to: '/posts/$id', params: { id: '1' } })
  await preload

  expect(loader).toHaveBeenCalledTimes(1)
  expect(childLoader).toHaveBeenCalledTimes(1)
  expect(router.state.matches.map((match) => match.loaderData)).toEqual([
    undefined,
    'posts',
    'posts 1',
  ])
})

test('a loader that synchronously navigates away and throws cancels its navigation', async () => {
  let router!: ReturnType<typeof setup>
  let signal: AbortSignal | undefined
  let replacement: Promise<void> | undefined
  const onError = vi.fn()
  const loader = vi.fn(({ abortController }) => {
    signal = abortController.signal
    replacement ??= router.navigate({ to: '/other' })
    throw new Error('obsolete')
  })
  router = setup(loader, { onError })
  await router.load()

  await router.navigate({ to: '/posts' })
  await replacement

  expect(loader).toHaveBeenCalledTimes(1)
  expect(onError).not.toHaveBeenCalled()
  expect(signal?.aborted).toBe(true)
  expect(router.state.location.pathname).toBe('/other')
  expect(router.state.status).toBe('idle')
})

test('a loader that synchronously renavigates to its own match keeps its work', async () => {
  let router!: ReturnType<typeof setup>
  let signal: AbortSignal | undefined
  let replacement: Promise<void> | undefined
  const loader = vi.fn(({ abortController }) => {
    signal = abortController.signal
    replacement ??= router.navigate({ to: '/posts', search: { tab: 2 } })
    return Promise.resolve('posts')
  })
  router = setup(loader)
  await router.load()

  await router.navigate({ to: '/posts' })
  await replacement

  expect(loader).toHaveBeenCalledTimes(1)
  expect(signal?.aborted).toBe(false)
  expect(router.state.location.search).toEqual({ tab: 2 })
  expect(router.state.matches.at(-1)?.loaderData).toBe('posts')
})
