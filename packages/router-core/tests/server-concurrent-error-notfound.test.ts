import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  isNotFoundMatch,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

const requiredPrefixModes = [
  ['fresh', 'error', false, 'child-first'],
  ['fresh', 'error', true, 'child-first'],
  ['fresh', 'notFound', false, 'child-first'],
  ['fresh', 'notFound', true, 'child-first'],
  ['preloaded', 'error', true, 'child-first'],
  ['preloaded', 'notFound', true, 'child-first'],
  ['retained', 'error', false, 'child-first'],
  ['retained', 'notFound', false, 'child-first'],
  ['retained', 'error', false, 'parent-first'],
] as const

describe('concurrent route failure ordering', () => {
  test.each(['client', 'server', 'client retry', 'server retry'])(
    'a later descendant target preserves the original layout selection (%s)',
    async (mode) => {
      const isServer = mode.startsWith('server')
      const retry = mode.endsWith('retry')
      const first = createControlledPromise<void>()
      const expanded = createControlledPromise<void>()
      const late = vi.fn(async () => {})
      const lazy = vi
        .fn(async () => ({
          options: {
            id: '/parent/a',
            notFoundComponent: Object.assign(() => null, { preload: late }),
          },
        }))
        .mockRejectedValueOnce(new Error('options unavailable'))
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        loader: async () => {
          await first
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          expanded.resolve()
          throw notFound({ routeId: '/parent/a/c' })
        },
      })
      const layout = new BaseRoute({
        getParentRoute: () => parent,
        path: 'a',
        loader: () => {
          first.resolve()
          throw notFound({ data: 'first' })
        },
      }).lazy(lazy)
      const child = new BaseRoute({
        getParentRoute: () => layout,
        path: 'c',
        notFoundComponent: () => null,
      })
      if (retry) {
        child.lazy(async () => {
          await expanded
          // Let the initial selection settle before a separate retry installs a handler.
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          await router.loadRouteChunk(layout)
          return { options: { id: child.id } }
        })
      }
      const router = createTestRouter({
        isServer,
        routeTree: root.addChildren([
          parent.addChildren([layout.addChildren([child])]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/a/c'] }),
      })
      await router.load()
      expect(router.state.matches[2]?.error).toMatchObject({ data: 'first' })
      expect(lazy).toHaveBeenCalledTimes(retry ? 2 : 1)
      expect(late).not.toHaveBeenCalled()
    },
  )

  test.each([false, true])(
    'the first child failure wins over a hidden layout (server=%s)',
    async (isServer) => {
      const first = new Error('child')
      const failed = createControlledPromise<void>()
      const root = new BaseRootRoute({ errorComponent: () => null })
      const posts = new BaseRoute({
        getParentRoute: () => root,
        path: 'posts',
        loader: async () => {
          await failed
          throw new Error('hidden')
        },
      })
      const child = new BaseRoute({
        getParentRoute: () => posts,
        path: 'child',
        loader: () => {
          throw first
        },
        onError: () => failed.resolve(),
      })
      const router = createTestRouter({
        isServer,
        routeTree: root.addChildren([posts.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/posts/child'] }),
      })
      await router.load()
      expect(router.state.matches[0]?.error).toBe(first)
    },
  )
  test.each([false, true])(
    'an ancestor redirect beats a guard error handled above it (server=%s)',
    async (isServer) => {
      const root = new BaseRootRoute({ errorComponent: () => null })
      const posts = new BaseRoute({
        getParentRoute: () => root,
        path: 'posts',
        loader: () => {
          throw redirect({ to: '/login' })
        },
      })
      const comments = new BaseRoute({
        getParentRoute: () => posts,
        path: 'comments',
        beforeLoad: () => {
          throw new Error('offline')
        },
      })
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      const path = '/posts/comments'
      const router = createTestRouter({
        routeTree: root.addChildren([posts.addChildren([comments]), login]),
        history: createMemoryHistory({ initialEntries: [path] }),
        isServer,
      })
      if (isServer) {
        expect(
          (await loadServerResponse(router, path)).headers.get('location'),
        ).toBe('/login')
      } else {
        await router.load()
        expect(router.state.location.pathname).toBe('/login')
      }
    },
  )

  test.each([false, true])(
    'a later root 404 targeting a child still requires its parent (isServer=%s)',
    async (isServer) => {
      const failed = createControlledPromise<void>()
      const error = new Error('parent failed')
      const root = new BaseRootRoute({
        loader: async () => {
          await failed
          throw notFound({ routeId: '/a/b' })
        },
      })
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'a',
        loader: () => {
          throw error
        },
        onError: () => failed.resolve(),
      })
      const child = new BaseRoute({ getParentRoute: () => parent, path: 'b' })
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/a/b'] }),
        isServer,
      })
      if (isServer) {
        expect((await loadServerResponse(router, '/a/b')).status).toBe(500)
      } else {
        await router.load()
      }
      expect(router.state.matches[1]).toMatchObject({ status: 'error', error })
      expect(router.state.matches.some(isNotFoundMatch)).toBe(false)
    },
  )

  test.each(requiredPrefixModes)(
    'selects the reachable failure (parentData=%s, parent=%s, isServer=%s, order=%s)',
    async (parentData, parentOutcome, isServer, settlementOrder) => {
      const parentFailure =
        parentOutcome === 'error'
          ? new Error('parent loader failed')
          : notFound()
      const childFailure =
        parentOutcome === 'error'
          ? notFound()
          : new Error('child loader failed')
      const childOutcome = parentOutcome === 'error' ? 'notFound' : 'error'
      const parentGate = createControlledPromise<void>()
      const childGate = createControlledPromise<void>()
      const parentStarted = createControlledPromise<void>()
      const childStarted = createControlledPromise<void>()
      const parentSettled = createControlledPromise<void>()
      const childSettled = createControlledPromise<void>()
      const settlements: Array<string> = []
      let failing = parentData === 'fresh'
      const rootRoute = new BaseRootRoute({})
      const parentRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        ssr: 'data-only',
        loader: async () => {
          if (!failing) {
            return undefined
          }
          parentStarted.resolve()
          await parentGate
          settlements.push('parent')
          parentSettled.resolve()
          throw parentFailure
        },
        errorComponent: () => null,
        notFoundComponent: () => null,
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: async () => {
          if (!failing) {
            return 'child data'
          }
          childStarted.resolve()
          await childGate
          settlements.push('child')
          childSettled.resolve()
          throw childFailure
        },
        errorComponent: () => null,
        notFoundComponent: () => null,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          parentRoute.addChildren([childRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer,
        defaultStaleReloadMode: 'blocking',
      })

      if (parentData !== 'fresh') {
        const matches = isServer
          ? await router.preloadRoute({ to: '/parent/child' })
          : await router.load().then(() => router.state.matches)
        const parentMatch = matches?.find(
          (match) => match.routeId === parentRoute.id,
        )
        expect(parentMatch).toMatchObject({
          routeId: parentRoute.id,
          status: 'success',
          loaderData: undefined,
        })
        failing = true
      }

      const responsePromise = isServer
        ? loadServerResponse(router, '/parent/child')
        : (parentData === 'retained'
            ? router.invalidate()
            : router.load()
          ).then(() => undefined)
      await Promise.all([parentStarted, childStarted])
      if (settlementOrder === 'child-first') {
        childGate.resolve()
        await childSettled
        parentGate.resolve()
        await parentSettled
      } else {
        parentGate.resolve()
        await parentSettled
        childGate.resolve()
        await childSettled
      }
      const response = await responsePromise

      const parentWon =
        parentData === 'fresh' || settlementOrder === 'parent-first'
      const selectedOutcome = parentWon ? parentOutcome : childOutcome
      const selectedFailure = parentWon ? parentFailure : childFailure
      if (isServer) {
        expect(response?.status).toBe(selectedOutcome === 'error' ? 500 : 404)
      }
      expect(settlements).toEqual(
        settlementOrder === 'child-first'
          ? ['child', 'parent']
          : ['parent', 'child'],
      )
      const terminalMatch = router.state.matches.find(
        (match) => match.status === 'error' || match.status === 'notFound',
      )
      expect(terminalMatch).toMatchObject({
        routeId: parentWon ? parentRoute.id : childRoute.id,
        status: selectedOutcome,
        error: selectedFailure,
      })
      expect(router.state.status).toBe('idle')
    },
  )

  test.each([false, true])(
    'recomputes chunk readiness after a notFound ancestor promotes to root (isServer=%s)',
    async (isServer) => {
      const chunkError = new Error('intermediate lazy chunk failed')
      const childError = new Error('child loader failed')
      const rootNotFound = notFound()
      const ancestorGate = createControlledPromise<void>()
      const childGate = createControlledPromise<void>()
      const ancestorStarted = createControlledPromise<void>()
      const childStarted = createControlledPromise<void>()
      const ancestorSettled = createControlledPromise<void>()
      const childSettled = createControlledPromise<void>()
      const settlements: Array<string> = []
      const intermediateLazy = vi.fn(() => Promise.reject(chunkError))
      const rootRoute = new BaseRootRoute({
        notFoundComponent: () => null,
      })
      const intermediateRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/intermediate',
        errorComponent: () => null,
      }).lazy(intermediateLazy)
      const ancestorRoute = new BaseRoute({
        getParentRoute: () => intermediateRoute,
        path: '/ancestor',
        loader: async () => {
          ancestorStarted.resolve()
          await ancestorGate
          settlements.push('ancestor')
          ancestorSettled.resolve()
          throw rootNotFound
        },
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => ancestorRoute,
        path: '/child',
        loader: async () => {
          childStarted.resolve()
          await childGate
          settlements.push('child')
          childSettled.resolve()
          throw childError
        },
        errorComponent: () => null,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          intermediateRoute.addChildren([
            ancestorRoute.addChildren([childRoute]),
          ]),
        ]),
        history: createMemoryHistory({
          initialEntries: ['/intermediate/ancestor/child'],
        }),
        isServer,
      })

      const responsePromise = isServer
        ? loadServerResponse(router, '/intermediate/ancestor/child')
        : router.load().then(() => undefined)
      await Promise.all([ancestorStarted, childStarted])
      childGate.resolve()
      await childSettled
      ancestorGate.resolve()
      await ancestorSettled
      const response = await responsePromise

      if (isServer) {
        expect(response?.status).toBe(404)
      }
      expect(settlements).toEqual(['child', 'ancestor'])
      expect(intermediateLazy).toHaveBeenCalled()
      expect(
        router.state.matches.find((match) => match.routeId === rootRoute.id),
      ).toMatchObject({
        status: 'success',
        error: rootNotFound,
      })
      expect(
        router.state.matches.some((match) => match.error === chunkError),
      ).toBe(false)
    },
  )

  test.each([
    [false, 'beforeLoad'],
    [false, 'loader'],
    [true, 'beforeLoad'],
    [true, 'loader'],
  ] as const)(
    'keeps a resolved notFound boundary stable within one load (isServer=%s, phase=%s)',
    async (isServer, phase) => {
      const lazyError = new Error('lazy boundary lookup failed')
      const notFoundError = notFound()
      let lazyCalls = 0
      const rootRoute = new BaseRootRoute({
        notFoundComponent: () => null,
      })
      const intermediateRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/intermediate',
      }).lazy(() => {
        lazyCalls++
        if (lazyCalls === 1) {
          return Promise.reject(lazyError)
        }
        return Promise.resolve({
          options: { notFoundComponent: () => null },
        } as any)
      })
      function throwNotFound() {
        throw notFoundError
      }
      const childRoute = new BaseRoute({
        getParentRoute: () => intermediateRoute,
        path: '/child',
        beforeLoad: phase === 'beforeLoad' ? throwNotFound : undefined,
        loader: phase === 'loader' ? throwNotFound : undefined,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          intermediateRoute.addChildren([childRoute]),
        ]),
        history: createMemoryHistory({
          initialEntries: ['/intermediate/child'],
        }),
        isServer,
      })

      const response = isServer
        ? await loadServerResponse(router, '/intermediate/child')
        : await router.load().then(() => undefined)

      if (isServer) {
        expect(response?.status).toBe(404)
      }
      expect(lazyCalls).toBe(1)
      expect(router.state.matches.find(isNotFoundMatch)).toMatchObject({
        routeId: rootRoute.id,
        error: { routeId: rootRoute.id },
      })
      expect(notFoundError.routeId).toBeUndefined()
    },
  )

  test('a redirect aborts every generation in its discarded server lane', async () => {
    const signals: Array<AbortSignal> = []
    const rootRoute = new BaseRootRoute({
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return 'root data'
      },
    })
    const redirectRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/redirect',
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        throw redirect({ to: '/target' })
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([redirectRoute, targetRoute]),
      history: createMemoryHistory({ initialEntries: ['/redirect'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/redirect')

    expect(response.status).toBe(307)
    expect(response.headers.get('Location')).toBe('/target')
    expect(signals).toHaveLength(2)
    expect(signals.every((signal) => signal.aborted)).toBe(true)
  })

  test('a started descendant can redirect after its ancestor fails', async () => {
    const childStarted = createControlledPromise<void>()
    const childRedirect = createControlledPromise<void>()
    const parentError = new Error('parent failed')
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: async () => {
        await childStarted
        throw parentError
      },
      errorComponent: () => null,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: async () => {
        childStarted.resolve()
        await childRedirect
        throw redirect({ to: '/target' })
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        parentRoute.addChildren([childRoute]),
        targetRoute,
      ]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const responsePromise = loadServerResponse(router, '/parent/child')
    await childStarted
    childRedirect.resolve()
    const response = await responsePromise

    expect(response.status).toBe(307)
    expect(response.headers.get('Location')).toBe('/target')
  })

  test('a redirect only aborts matches from its own request', async () => {
    const signals: Array<AbortSignal> = []
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        if (signals.length === 2) {
          throw redirect({ to: '/target' })
        }
        return `data ${signals.length}`
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const routeTree = rootRoute.addChildren([pageRoute, targetRoute])
    const createRouter = () => createTestRouter({ routeTree, isServer: true })

    expect((await loadServerResponse(createRouter(), '/page')).status).toBe(200)
    expect((await loadServerResponse(createRouter(), '/page')).status).toBe(307)
    const router = createRouter()
    expect((await loadServerResponse(router, '/page')).status).toBe(200)
    expect(signals.map((signal) => signal.aborted)).toEqual([
      false,
      true,
      false,
    ])

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
      loaderData: 'data 3',
    })
  })

  test.each([false, true])(
    'an aborted child does not report its cancellation through onError (isServer=%s)',
    async (isServer) => {
      const childStarted = createControlledPromise<void>()
      const childLoader = createControlledPromise<never>()
      const cancellation = new Error('discarded request aborted')
      const childOnError = vi.fn()
      let childSignal: AbortSignal | undefined
      const rootRoute = new BaseRootRoute({})
      const sourceRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/source',
        loader: async () => {
          await childStarted
          throw redirect({ to: '/target' })
        },
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => sourceRoute,
        path: '/child',
        loader: ({ abortController }) => {
          childSignal = abortController.signal
          abortController.signal.addEventListener(
            'abort',
            () => childLoader.reject(cancellation),
            { once: true },
          )
          childStarted.resolve()
          return childLoader
        },
        onError: childOnError,
      })
      const targetRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/target',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          sourceRoute.addChildren([childRoute]),
          targetRoute,
        ]),
        history: createMemoryHistory({ initialEntries: ['/source/child'] }),
        isServer,
      })

      const childCancellation = expect(childLoader).rejects.toBe(cancellation)
      const loadPromise = isServer
        ? loadServerResponse(router, '/source/child')
        : router.load().then(() => undefined)
      const [response] = await Promise.all([loadPromise, childCancellation])

      expect(childSignal?.aborted).toBe(true)
      expect(childOnError).not.toHaveBeenCalled()
      if (isServer) {
        expect(response?.status).toBe(307)
        expect(response?.headers.get('Location')).toBe('/target')
      } else {
        expect(router.state.location.pathname).toBe('/target')
        expect(router.state.matches.at(-1)).toMatchObject({
          routeId: targetRoute.id,
          status: 'success',
        })
      }
    },
  )
})
