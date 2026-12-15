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

test.each(['committed', 'preloaded'])(
  'server hooks get fresh context and controllers for a %s match',
  async (seed) => {
    const observeChild = vi.fn()
    const rootRoute = new BaseRootRoute({
      beforeLoad: ({ matches }) => {
        const child = matches[1]!
        observeChild(child.context, child.abortController)
      },
    })
    let generation = 0
    const childRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      beforeLoad: () => ({ generation: ++generation }),
      loader: ({ context }) => context.generation,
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

    if (seed === 'preloaded') {
      await router.preloadRoute({ to: '/child' })
    } else {
      await router.load()
    }
    const previous = router.matchRoutes(router.latestLocation)[1]!
    // Retire the preload after matching the child but before matching finishes.
    clearCache = router.clearCache
    await router.load()

    const [root, child] = router.state.matches
    expect(previous.loaderData).toBe(1)
    expect(previous.abortController.signal.aborted).toBe(seed === 'preloaded')
    expect(child!.loaderData).toBe(2)
    expect(child!.abortController.signal.aborted).toBe(false)
    expect(child!.abortController).not.toBe(previous.abortController)
    expect(child!.abortController).not.toBe(root!.abortController)
    expect(observeChild.mock.lastCall?.[0]).toEqual({})
    expect(observeChild.mock.lastCall?.[1]).toBe(child!.abortController)
  },
)
