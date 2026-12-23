import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, isNotFound, notFound } from '../src'
import { hydrate } from '../src/ssr/client'
import { createRequestHandler } from '../src/ssr/server'
import {
  createTestRouter,
  dehydrateToBootstrap,
  loadServerResponse,
} from './routerTestUtils'
import type { TsrSsrGlobal } from '../src/ssr/types'
import type { ServerManifest } from '../src/manifest'

const manifest: ServerManifest = { routes: {} }

describe('a child failure that a healthy layout displays in its outlet', () => {
  let mockWindow: { $_TSR?: TsrSsrGlobal }

  beforeEach(() => {
    mockWindow = {}
    vi.stubGlobal('window', mockWindow)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const create = (
    isServer: boolean,
    kind: 'error' | 'notFound',
    ssr?: 'data-only',
  ) => {
    const layoutLoader = vi.fn(() => 'layout data')
    const childLoader = vi.fn(() => {
      if (isServer) {
        throw kind === 'error' ? new Error('child failed') : notFound()
      }
      return 'client data'
    })
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      ssr,
      loader: layoutLoader,
      errorComponent: () => null,
      notFoundComponent: () => null,
    })
    const child = new BaseRoute({
      getParentRoute: () => layout,
      path: '/child',
      loader: childLoader,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([child])]),
      history: createMemoryHistory({ initialEntries: ['/layout/child'] }),
      isServer,
    })
    return { router, layoutLoader, childLoader }
  }

  test.each(['error', 'notFound'] as const)(
    'hydrates the %s without loading the layout or the hidden child again',
    async (kind) => {
      const server = create(true, kind).router
      mockWindow.$_TSR = await dehydrateToBootstrap(server, manifest)
      expect(server.state.matches[2]!.status).toBe('pending')
      const { router, layoutLoader, childLoader } = create(false, kind)

      await hydrate(router)

      expect(router.state.status).toBe('idle')
      expect(router.state.resolvedLocation?.pathname).toBe('/layout/child')
      const layout = router.state.matches[1]!
      expect(layout).toMatchObject({
        status: 'success',
        loaderData: 'layout data',
      })
      expect(layout.error).toBeDefined()
      expect(isNotFound(layout.error)).toBe(kind === 'notFound')
      expect(router.state.matches[2]!.status).toBe('pending')
      expect(layoutLoader).not.toHaveBeenCalled()
      expect(childLoader).not.toHaveBeenCalled()
    },
  )

  test('a data-only layout keeps the transported error when its page loads on the client', async () => {
    mockWindow.$_TSR = await dehydrateToBootstrap(
      create(true, 'error', 'data-only').router,
      manifest,
    )
    const { router, layoutLoader, childLoader } = create(
      false,
      'error',
      'data-only',
    )

    await hydrate(router)
    expect(router.state.matches[1]!.status).toBe('pending')

    await router.load()
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderData: 'layout data',
      error: expect.objectContaining({ message: 'child failed' }),
    })
    expect(layoutLoader).not.toHaveBeenCalled()
    expect(childLoader).not.toHaveBeenCalled()
  })

  const createServer = () => {
    const hidden = {
      head: vi.fn(() => ({})),
      scripts: vi.fn(() => []),
      headers: vi.fn(() => ({ 'x-child': '1' })),
    }
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      errorComponent: () => null,
      head: ({ match }) => ({
        meta: [{ title: match.error ? 'Layout failed' : 'Layout' }],
      }),
      headers: () => ({ 'x-layout': '1' }),
    })
    const child = new BaseRoute({
      getParentRoute: () => layout,
      path: '/child',
      loader: () => {
        throw new Error('child failed')
      },
      ...hidden,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([child])]),
      isServer: true,
    })
    return { router, root, layout, hidden }
  }

  test('the server projects the document through the layout only', async () => {
    const { router, hidden } = createServer()

    const response = await loadServerResponse(router, '/layout/child')

    expect(response.status).toBe(500)
    expect(response.headers.get('x-layout')).toBe('1')
    expect(response.headers.has('x-child')).toBe(false)
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      meta: [{ title: 'Layout failed' }],
    })
    expect(hidden.head).not.toHaveBeenCalled()
    expect(hidden.scripts).not.toHaveBeenCalled()
    expect(hidden.headers).not.toHaveBeenCalled()
  })

  test('the streaming policy receives the branch through the layout', async () => {
    const { router, root, layout } = createServer()
    const streaming = vi.fn(() => undefined)

    await createRequestHandler({
      request: new Request('http://localhost/layout/child'),
      createRouter: () => router,
      ssr: { streaming },
    })(() => new Response())

    expect(streaming).toHaveBeenCalledExactlyOnceWith({
      request: expect.any(Request),
      matches: [
        expect.objectContaining({ routeId: root.id }),
        expect.objectContaining({
          routeId: layout.id,
          status: 'success',
          error: expect.objectContaining({ message: 'child failed' }),
        }),
      ],
    })
  })
})

describe('server-rendered routes with a lazy route file', () => {
  let mockWindow: { $_TSR?: TsrSsrGlobal }

  beforeEach(() => {
    mockWindow = {}
    vi.stubGlobal('window', mockWindow)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const create = (isServer: boolean, importFailure?: Error) => {
    const preload = vi.fn(async () => {})
    const lazy = vi.fn(async () => {
      if (importFailure) {
        throw importFailure
      }
      return {
        options: {
          id: '/page',
          component: Object.assign(() => null, { preload }),
        },
      }
    })
    const loader = vi.fn(() => 'data')
    const root = new BaseRootRoute({})
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader,
    }).lazy(lazy as any)
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer,
    })
    return { router, lazy, preload, loader }
  }

  test('hydration applies the route file before it resolves', async () => {
    mockWindow.$_TSR = await dehydrateToBootstrap(create(true).router, manifest)
    const { router, lazy, preload, loader } = create(false)

    await hydrate(router)

    expect(lazy).toHaveBeenCalledOnce()
    expect(preload).toHaveBeenCalledOnce()
    expect(loader).not.toHaveBeenCalled()
    expect(router.state.resolvedLocation?.pathname).toBe('/page')
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderData: 'data',
    })
  })

  test('hydration rejects when the route file cannot be imported', async () => {
    mockWindow.$_TSR = await dehydrateToBootstrap(create(true).router, manifest)
    const failure = new Error('import failed')
    const { router } = create(false, failure)

    await expect(hydrate(router)).rejects.toBe(failure)
    expect(router.state.resolvedLocation).toBeUndefined()
  })

  test.each(['data-only', false] as const)(
    'the server prepares pending UI, not the route file, for a route it does not render (ssr: %s)',
    async (ssr) => {
      const pagePending = vi.fn(async () => {})
      const childPending = vi.fn(async () => {})
      const lazy = vi.fn(async () => ({ options: { id: '/page' } }))
      const loader = vi.fn(() => 'data')
      const root = new BaseRootRoute({})
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        ssr,
        loader,
        pendingComponent: Object.assign(() => null, { preload: pagePending }),
      }).lazy(lazy as any)
      const child = new BaseRoute({
        getParentRoute: () => page,
        path: '/child',
        pendingComponent: Object.assign(() => null, { preload: childPending }),
      })
      const router = createTestRouter({
        routeTree: root.addChildren([page.addChildren([child])]),
        isServer: true,
      })

      const response = await loadServerResponse(router, '/page/child')

      expect(response.status).toBe(200)
      expect(lazy).not.toHaveBeenCalled()
      expect(pagePending).toHaveBeenCalledOnce()
      expect(childPending).not.toHaveBeenCalled()
      expect(loader).toHaveBeenCalledTimes(ssr === 'data-only' ? 1 : 0)
    },
  )
})
