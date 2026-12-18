import { createMemoryHistory } from '@tanstack/history'
import { expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

test('server beforeLoad receives preload false', async () => {
  const seen: Array<boolean> = []
  const rootRoute = new BaseRootRoute({})
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    beforeLoad: ({ preload }) => {
      seen.push(preload)
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
  })

  await router.load()

  expect(seen).toEqual([false])
})

test('server preloadRoute stays speculative and receives preload true', async () => {
  const beforeLoad = vi.fn()
  const loader = vi.fn(() => 'preloaded data')
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    beforeLoad,
    loader,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute, childRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
  })

  await router.load()
  const matches = await router.preloadRoute({ to: '/child' })

  expect(beforeLoad).toHaveBeenCalledWith(
    expect.objectContaining({ preload: true }),
  )
  expect(loader).toHaveBeenCalledOnce()
  expect(matches?.at(-1)).toMatchObject({
    routeId: childRoute.id,
    loaderData: 'preloaded data',
  })
  expect(router.state.location.pathname).toBe('/')
  expect(router.state.matches.at(-1)?.routeId).toBe(indexRoute.id)
})

test('server child context receives its parent beforeLoad context', async () => {
  const rootRoute = new BaseRootRoute({
    beforeLoad: () => ({ parent: 'ready' }),
  })
  const childContext = vi.fn(({ context }) => ({
    child: `${context.parent}:child`,
  }))
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    context: childContext,
    loader: ({ context }) => context.child,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
  })

  await router.load()

  expect(router.state.matches.at(-1)).toMatchObject({
    context: { parent: 'ready', child: 'ready:child' },
    loaderData: 'ready:child',
  })
  expect(childContext).toHaveBeenCalledTimes(1)
})

test('a preload retired during matching cannot abort the server request', async () => {
  const observeChild = vi.fn()
  const rootRoute = new BaseRootRoute({
    beforeLoad: ({ matches }) => {
      const child = matches[1]!
      observeChild(child.context, child.abortController)
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    beforeLoad: ({ preload }) => ({ preload }),
    loader: ({ context }) => context.preload,
  })
  let clearCache: (() => void) | undefined
  const indexRoute = new BaseRoute({
    getParentRoute: () => childRoute,
    path: '/',
    loaderDeps: () => {
      clearCache?.()
      return {}
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute.addChildren([indexRoute])]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
  })

  await router.preloadRoute({ to: '/child' })
  const previous = router.matchRoutes(router.latestLocation)[1]!
  clearCache = router.clearCache
  await router.load()

  const [root, child] = router.state.matches
  expect(previous.loaderData).toBe(true)
  expect(previous.abortController.signal.aborted).toBe(true)
  expect(child!.loaderData).toBe(false)
  expect(child!.abortController.signal.aborted).toBe(false)
  expect(child!.abortController).not.toBe(previous.abortController)
  expect(child!.abortController).not.toBe(root!.abortController)
  expect(observeChild.mock.lastCall?.[0]).toEqual({})
  expect(observeChild.mock.lastCall?.[0]).not.toBe(previous.context)
  expect(observeChild.mock.lastCall?.[1]).toBe(child!.abortController)
})

type TestContext = { name: string }

test('server loaders get separate snapshots of the router context taken before ssr', async () => {
  const routerContext = { name: 'initial' }
  const rootRoute = new BaseRootRoute<unknown, undefined, TestContext>({
    ssr: () => {
      routerContext.name = 'updated'
      return true
    },
    loader: ({ context }) => {
      context.name = 'root'
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    loader: ({ context }) => context.name,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
    context: routerContext,
  })

  await router.load()

  expect(routerContext.name).toBe('updated')
  expect(router.state.matches[0]?.context).toEqual({ name: 'root' })
  expect(router.state.matches[1]?.loaderData).toBe('initial')
})

test('server root hooks can retain their inputs even when they return nothing', async () => {
  const inputs: Array<TestContext> = []
  const rootRoute = new BaseRootRoute<unknown, undefined, TestContext>({
    context: ({ context }) => {
      inputs.push(context)
    },
    beforeLoad: ({ context }) => {
      inputs.push(context)
      context.name = 'guard'
    },
    loader: ({ context }) => {
      context.name = 'loader'
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute,
    history: createMemoryHistory(),
    isServer: true,
    context: { name: 'initial' },
  })

  await router.load()

  expect(inputs).toEqual([{ name: 'initial' }, { name: 'guard' }])
  expect(router.state.matches[0]?.context).toEqual({ name: 'loader' })
})
