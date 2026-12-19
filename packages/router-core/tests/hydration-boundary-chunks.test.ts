import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { createAtom } from '@tanstack/store'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  isNotFound,
  notFound,
  redirect,
} from '../src'
import { hydrate } from '../src/ssr/client'
import {
  createTestRouter,
  dehydrateToBootstrap,
  loadServerResponse,
} from './routerTestUtils'
import type { AnyRoute } from '../src'
import type { TsrSsrGlobal } from '../src/ssr/types'
import type { ServerManifest } from '../src/manifest'

const testManifest: ServerManifest = { routes: {} }

function parseId({ id }: { id: string }) {
  if (!Number.isInteger(Number(id))) {
    throw notFound({ data: 'invalid id' })
  }
  return { id }
}

describe('hydration route chunks below a server boundary', () => {
  let mockWindow: { $_TSR?: TsrSsrGlobal }

  beforeEach(() => {
    mockWindow = {}
    vi.stubGlobal('window', mockWindow)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  async function hydrateTree(
    path: string,
    routes: (isServer: boolean) => AnyRoute,
    preload = false,
  ) {
    const makeRouter = (isServer: boolean) =>
      createTestRouter({
        routeTree: routes(isServer),
        history: createMemoryHistory({ initialEntries: [path] }),
        defaultPendingMinMs: 0,
        isServer,
      })
    const server = makeRouter(true)
    if (preload) {
      await server.preloadRoute({ to: path })
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(server, testManifest)
    const router = makeRouter(false)
    await hydrate(router)
    return router
  }

  test.each(['loader', 'beforeLoad'] as const)(
    'a child %s failure preserves the handling layout and its accepted data',
    async (hook) => {
      const loader = vi.fn(() => 'layout')
      const onError = vi.fn()
      const onEnter = vi.fn()
      const tree = () => {
        const root = new BaseRootRoute({})
        const parent = new BaseRoute({
          getParentRoute: () => root,
          path: 'posts',
          errorComponent: () => null,
          loader,
          shouldReload: false,
        })
        const bad = new BaseRoute({
          getParentRoute: () => parent,
          path: 'bad',
          onError,
          onEnter,
          [hook]: () => {
            throw undefined
          },
        })
        const good = new BaseRoute({
          getParentRoute: () => parent,
          path: 'good',
        })
        return root.addChildren([parent.addChildren([bad, good])])
      }
      const path = '/posts/bad'
      const server = createTestRouter({ routeTree: tree(), isServer: true })
      expect((await loadServerResponse(server, path)).status).toBe(500)
      expect(onEnter).not.toHaveBeenCalled()
      const router = await hydrateTree(path, tree)
      expect(router.state.matches[1]).toMatchObject({
        status: 'success',
        loaderData: 'layout',
        error: undefined,
      })
      expect(router.state.matches[1]?._notFound).toBeFalsy()
      expect(mockWindow.$_TSR?.router?.matches).toHaveLength(2)
      await router.navigate({ to: '/posts/good' })
      await router.navigate({ to: path })
      await router.navigate({ to: '/posts/good' })
      expect(onEnter).not.toHaveBeenCalled()
      expect(onError).toHaveBeenCalledTimes(3)
      expect(loader).toHaveBeenCalledTimes(2)
    },
  )

  test('a layout with no accepted result retries despite shouldReload: false', async () => {
    const root = new BaseRootRoute({})
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue('ready')
    const parent = new BaseRoute({
      getParentRoute: () => root,
      path: 'posts',
      loader,
      shouldReload: false,
      errorComponent: () => null,
    })
    const child = new BaseRoute({ getParentRoute: () => parent, path: 'good' })
    const router = createTestRouter({
      routeTree: root.addChildren([parent.addChildren([child])]),
      history: createMemoryHistory({ initialEntries: ['/posts'] }),
    })
    await router.load()
    expect(router.state.matches[1]?.status).toBe('error')
    await router.navigate({ to: '/posts/good' })
    expect(router.state.matches[1]?.loaderData).toBe('ready')
    expect(loader).toHaveBeenCalledTimes(2)
  })

  test('a layout that gains its first loader after handling a miss has no data to reuse', async () => {
    const root = new BaseRootRoute({
      shouldReload: false,
      notFoundComponent: () => null,
    })
    const missing = new BaseRoute({
      getParentRoute: () => root,
      path: 'missing',
      loader: () => {
        throw notFound()
      },
    })
    const valid = new BaseRoute({ getParentRoute: () => root, path: 'valid' })
    const router = createTestRouter({
      routeTree: root.addChildren([missing, valid]),
      history: createMemoryHistory({ initialEntries: ['/missing'] }),
    })
    await router.load()
    root.updateLoader({ loader: () => 'first result' })
    await router.navigate({ to: '/valid' })
    expect(router.state.matches[0]?.loaderData).toBe('first result')
  })

  test.each(['/missing', '/app/missing', '/app/known'])(
    'runs client-only hooks once on %s',
    async (path) => {
      const beforeLoad = vi.fn(() => ({ user: 'client' }))
      const loader = vi.fn(() => 'ready')
      const nested = path !== '/missing'
      const router = await hydrateTree(path, () => {
        const options = {
          ssr: false as const,
          beforeLoad,
          loader,
          notFoundComponent: () => null,
        }
        const root = new BaseRootRoute(nested ? {} : options)
        const app = new BaseRoute({
          getParentRoute: () => root,
          path: 'app',
          ...options,
        })
        const known = new BaseRoute({
          getParentRoute: () => app,
          path: 'known',
        })
        return root.addChildren([app.addChildren([known])])
      })
      expect(router.state.matches[nested ? 1 : 0]?.status).toBe('pending')
      await router.load()
      expect(beforeLoad).toHaveBeenCalledOnce()
      expect(loader).toHaveBeenCalledOnce()
      expect(router.state.matches[nested ? 1 : 0]?.loaderData).toBe('ready')
      expect(router.state.matches.some((m) => m._notFound)).toBe(
        path !== '/app/known',
      )
    },
  )

  test.each(['accepted', 'missing'] as const)(
    'clears stale 404 data and recovers with root loader result: %s',
    async (outcome) => {
      const miss = () => {
        throw notFound({ data: 'first miss' })
      }
      const router = await hydrateTree('/missing', (isServer) => {
        const root = new BaseRootRoute({
          shouldReload: false,
          notFoundComponent: () => null,
          loader: () => {
            if (isServer && outcome === 'missing') {
              miss()
            }
            return isServer ? undefined : 'recovered'
          },
        })
        const missing = new BaseRoute({
          getParentRoute: () => root,
          path: 'missing',
          loader: miss,
        })
        const valid = new BaseRoute({
          getParentRoute: () => root,
          path: 'valid',
        })
        return root.addChildren(
          outcome === 'missing' ? [valid] : [missing, valid],
        )
      })
      expect(router.state.matches[0]?.error).toMatchObject({
        data: 'first miss',
      })
      await router.navigate({ href: '/other' })
      const other = router.state.matches[0]
      await router.navigate({ to: '/valid' })
      expect(router.state.matches[0]?.loaderData).toBe(
        outcome === 'missing' ? 'recovered' : undefined,
      )
      expect(other).toMatchObject({ _notFound: true, error: undefined })
    },
  )

  test.each([false, true])(
    'a failed root loader retries even on an unmatched URL (hydrated=%s)',
    async (hydrated) => {
      const loader = vi
        .fn()
        .mockImplementationOnce(() => {
          throw notFound({ routeId: '/mid/child' })
        })
        .mockResolvedValue('recovered')
      const tree = () => {
        const root = new BaseRootRoute({
          loader,
          shouldReload: false,
          errorComponent: () => null,
        })
        const mid = new BaseRoute({
          getParentRoute: () => root,
          path: 'mid',
          component: Object.assign(() => null, {
            preload: async () => {
              throw new Error('unavailable')
            },
          }),
        })
        const child = new BaseRoute({
          getParentRoute: () => mid,
          path: 'child',
          notFoundComponent: () => null,
        })
        return root.addChildren([mid.addChildren([child])])
      }
      const path = '/mid/child'
      const router = hydrated
        ? await hydrateTree(path, tree)
        : createTestRouter({
            routeTree: tree(),
            history: createMemoryHistory({ initialEntries: [path] }),
          })
      if (!hydrated) {
        await router.load()
      }
      expect(router.state.matches[0]?.error).toMatchObject({
        message: 'unavailable',
      })
      await router.navigate({ href: '/missing' })
      expect(loader).toHaveBeenCalledTimes(2)
      expect(router.state.matches[0]?.loaderData).toBe('recovered')
    },
  )

  test('revalidates stale preloaded data after the document loader failed', async () => {
    const router = await hydrateTree(
      '/missing',
      (isServer) => {
        const root = new BaseRootRoute({
          shouldReload: false,
          loader: {
            staleReloadMode: 'blocking',
            handler: ({ preload }) => {
              if (preload) {
                return 'previous'
              }
              if (isServer) {
                throw notFound({ routeId: '/missing' })
              }
              return 'fresh'
            },
          },
        })
        const missing = new BaseRoute({
          getParentRoute: () => root,
          path: 'missing',
          notFoundComponent: () => null,
        })
        const valid = new BaseRoute({
          getParentRoute: () => root,
          path: 'valid',
        })
        return root.addChildren([missing, valid])
      },
      true,
    )
    expect(router.state.matches[0]?.loaderData).toBe('previous')
    expect(router.state.matches[1]?.status).toBe('notFound')
    await router.navigate({ to: '/valid' })
    expect(router.state.matches[0]?.loaderData).toBe('fresh')
  })

  test('prepares the selected lazy pending fallback on the server and client', async () => {
    const ready: Array<string> = []
    const router = await hydrateTree('/app/missing', (isServer) => {
      const root = new BaseRootRoute({ notFoundComponent: () => null })
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: false,
        loader: () => 'client',
      }).lazy(async () => ({
        options: {
          id: '/app',
          pendingComponent: Object.assign(() => 'Loading app', {
            preload: async () => {
              ready.push(isServer ? 'server' : 'client')
            },
          }),
          notFoundComponent: () => null,
        },
      }))
      return root.addChildren([app])
    })
    expect(ready).toEqual(['server', 'client'])
    expect(router.state.matches[1]?.status).toBe('pending')
    await router.load()
    expect(router.state.matches[0]?._notFound).toBeFalsy()
    expect(router.state.matches[1]).toMatchObject({
      _notFound: true,
      loaderData: 'client',
    })
  })

  test('prepares the visible default but not pending UI below a data-only layout', async () => {
    const ready: Array<string> = []
    const hidden = vi.fn(async () => {})
    const makeRouter = (isServer: boolean) => {
      const root = new BaseRootRoute({ ssr: 'data-only' })
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: 'page',
        pendingComponent: Object.assign(() => null, { preload: hidden }),
        head: () => ({ meta: [{ title: 'Page' }] }),
      })
      const options = {
        routeTree: root.addChildren([page]),
        history: createMemoryHistory({ initialEntries: ['/page'] }),
        isServer,
        defaultPendingComponent: Object.assign(() => 'Loading', {
          preload: async () => {
            ready.push(isServer ? 'server' : 'client')
          },
        }),
      }
      return createTestRouter(options)
    }
    const server = makeRouter(true)
    mockWindow.$_TSR = await dehydrateToBootstrap(server, testManifest)
    expect(server.state.matches[1]?.meta).toEqual([{ title: 'Page' }])
    const router = makeRouter(false)
    await hydrate(router)
    expect(ready).toEqual(['server', 'client'])
    expect(hidden).not.toHaveBeenCalled()
    expect(router.state.matches[1]?.meta).toEqual([{ title: 'Page' }])
  })

  test('a rejected pending import cannot replay a settled data-only guard', async () => {
    const beforeLoad = vi.fn(() => {
      throw new Error('unavailable')
    })
    const router = await hydrateTree('/app', (isServer) => {
      const root = new BaseRootRoute({})
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: 'data-only',
        beforeLoad,
        pendingComponent: Object.assign(() => null, {
          preload: async () => {
            if (!isServer) {
              throw new Error('chunk unavailable')
            }
          },
        }),
      })
      return root.addChildren([app])
    })
    await router.load()
    expect(beforeLoad).toHaveBeenCalledOnce()
    expect(router.state.matches[1]?.status).toBe('error')
  })

  test.each(['eager', 'lazy'])(
    'restores the %s pending fallback after a server preload without waiting for the page',
    async (source) => {
      const Pending = () => 'Loading app'
      let clientPageImported = false
      const router = await hydrateTree(
        '/app',
        (isServer) => {
          const root = new BaseRootRoute({})
          const app = new BaseRoute({
            getParentRoute: () => root,
            path: 'app',
            ssr: false,
            loader: () => 'ready',
            pendingComponent: source === 'eager' ? Pending : undefined,
          }).lazy(async () => {
            if (source === 'lazy') {
              return { options: { id: '/app', pendingComponent: Pending } }
            }
            if (!isServer) {
              clientPageImported = true
            }
            return { options: { id: '/app', component: () => 'Page' } }
          })
          return root.addChildren([app])
        },
        true,
      )
      expect(router.state.matches[1]?.status).toBe('pending')
      expect(router.routesById['/app']?.options.pendingComponent).toBe(Pending)
      expect(clientPageImported).toBe(false)
    },
  )

  test('request abort releases a blocked client-only fallback without waiting for its route', async () => {
    const started = createControlledPromise<void>()
    const blocked = createControlledPromise<void>()
    const lazy = vi.fn(async () => ({ options: { id: '/app' } }))
    const root = new BaseRootRoute({})
    const app = new BaseRoute({
      getParentRoute: () => root,
      path: 'app',
      ssr: false,
      pendingComponent: Object.assign(() => null, {
        preload: () => {
          started.resolve()
          return blocked
        },
      }),
    }).lazy(lazy)
    const router = createTestRouter({
      routeTree: root.addChildren([app]),
      isServer: true,
    })
    const controller = new AbortController()
    const response = loadServerResponse(router, '/app', controller.signal)
    try {
      await Promise.race([started, response])
      const reason = new Error('client disconnected')
      controller.abort(reason)
      await expect(response).rejects.toBe(reason)
      expect(router.serverSsr).toBeUndefined()
      expect(lazy).not.toHaveBeenCalled()
    } finally {
      blocked.resolve()
    }
  })

  test('keeps a data-only layout and its fallback without loading the hidden branch', async () => {
    const layout = vi.fn(async () => {})
    const fallback = vi.fn(async () => {})
    const hidden = vi.fn(async () => {})
    const loader = vi.fn(() => 'server')
    const router = await hydrateTree('/app/page/edit', () => {
      const root = new BaseRootRoute({})
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: 'data-only',
        loader,
        component: Object.assign(() => null, { preload: layout }),
        notFoundComponent: Object.assign(() => null, { preload: fallback }),
      })
      const page = new BaseRoute({
        getParentRoute: () => app,
        path: 'page',
        beforeLoad: () => {
          throw notFound({ data: 'unavailable' })
        },
        component: Object.assign(() => null, { preload: hidden }),
        pendingComponent: Object.assign(() => null, { preload: hidden }),
      })
      const edit = new BaseRoute({
        getParentRoute: () => page,
        path: 'edit',
        notFoundComponent: () => null,
      })
      return root.addChildren([app.addChildren([page.addChildren([edit])])])
    })
    expect(router.state.matches[1]?.status).toBe('pending')
    await router.load()
    expect(router.state.matches[1]).toMatchObject({
      _notFound: true,
      loaderData: 'server',
      error: { data: 'unavailable' },
    })
    expect(loader).toHaveBeenCalledOnce()
    expect(layout).toHaveBeenCalledOnce()
    expect(fallback).toHaveBeenCalledOnce()
    expect(hidden).not.toHaveBeenCalled()
  })

  test.each(['params', 'url'])(
    'loads the client-only lazy layout for a child %s miss',
    async (kind) => {
      const loader = vi.fn(() => 'layout')
      const ready = createControlledPromise<void>()
      const started = createControlledPromise<void>()
      const fallback = vi.fn(async () => {})
      const layout = vi.fn(async () => {})
      const router = await hydrateTree('/app/invalid', (isServer) => {
        const root = new BaseRootRoute({})
        const app = new BaseRoute({
          getParentRoute: () => root,
          path: 'app',
          ssr: false,
          staleTime: Infinity,
          loader,
        }).lazy(async () => {
          if (!isServer) {
            started.resolve()
            await ready
          }
          return {
            options: {
              id: '/app',
              component: Object.assign(() => null, { preload: layout }),
              notFoundComponent: Object.assign(() => null, {
                preload: fallback,
              }),
            },
          }
        })
        const page = new BaseRoute({
          getParentRoute: () => app,
          path: kind === 'params' ? '$id' : 'known',
          params: kind === 'params' ? { parse: parseId } : undefined,
        })
        return root.addChildren([app.addChildren([page])])
      })
      expect(loader).not.toHaveBeenCalled()
      const settled = vi.fn()
      const loading = router.load().then(settled)
      try {
        await vi.waitFor(() => expect(started.status).toBe('resolved'))
        expect(settled).not.toHaveBeenCalled()
      } finally {
        ready.resolve()
        await loading
      }
      expect(layout).toHaveBeenCalledOnce()
      expect(fallback).toHaveBeenCalledOnce()
      expect(loader).toHaveBeenCalledOnce()
      expect(router.state.matches[1]).toMatchObject({
        _notFound: true,
        loaderData: 'layout',
        error: kind === 'params' ? { data: 'invalid id' } : undefined,
      })
    },
  )

  test('a required client-only layout can redirect while hydrating a child validation error', async () => {
    const cause = new Error('parent layout')
    const preload = vi.fn(async () => {}).mockRejectedValueOnce(cause)
    const onError = vi.fn(() => {
      throw redirect({ to: '/login' })
    })
    const router = await hydrateTree('/parent/invalid', () => {
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        ssr: false,
        component: Object.assign(() => null, { preload }),
        errorComponent: () => null,
        onError,
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: '$id',
        params: {
          parse: ({ id }) => {
            if (id === 'invalid') {
              throw new Error('invalid id')
            }
            return { id }
          },
        },
      })
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      return root.addChildren([parent.addChildren([child]), login])
    })
    expect(preload).not.toHaveBeenCalled()
    await router.load()
    expect(preload).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledExactlyOnceWith(cause)
    expect(router.state.location.pathname).toBe('/login')

    await router.navigate({ to: '/parent/valid' })
    expect(router.state.matches[1]?.status).toBe('success')
    expect(preload).toHaveBeenCalledTimes(2)
  })

  test('a recorded miss does not report an early layout rejection during client loading', async () => {
    const onError = vi.fn()
    const router = await hydrateTree('/app/invalid', () => {
      const root = new BaseRootRoute({})
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: false,
        loader: async () => 'layout',
        component: Object.assign(() => null, {
          preload: async () => {
            throw new Error('layout')
          },
        }),
        notFoundComponent: () => null,
        onError,
      })
      const page = new BaseRoute({
        getParentRoute: () => app,
        path: '$id',
        params: { parse: parseId },
      })
      return root.addChildren([app.addChildren([page])])
    })
    await router.load()
    expect(router.state.matches[1]?.error).toMatchObject({ data: 'invalid id' })
    expect(onError).not.toHaveBeenCalled()
  })

  test('failed optional discovery preserves the eagerly available server fallback', async () => {
    const fallback = vi.fn(async () => {})
    const hidden = vi.fn(() => redirect({ to: '/login' }))
    const router = await hydrateTree('/child', (isServer) => {
      const root = new BaseRootRoute({
        component: () => null,
        errorComponent: Object.assign(() => null, {
          preload: isServer ? undefined : fallback,
        }),
      }).lazy(async () => {
        if (!isServer) {
          throw new Error('optional discovery')
        }
        return { options: { id: '__root__' } }
      })
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: 'child',
        beforeLoad: isServer ? undefined : hidden,
        loader: () => {
          throw new Error('child')
        },
      })
      return root.addChildren([child])
    })
    expect(router.state.resolvedLocation?.pathname).toBe('/child')
    expect(fallback).toHaveBeenCalledOnce()
    expect(hidden).not.toHaveBeenCalled()
  })

  test.each(['error', 'redirect'])(
    'a failed options lookup cannot override a recorded child miss (%s)',
    async (kind) => {
      const onError = vi.fn()
      const search = vi.fn(() => ({}))
      const fallback = vi.fn(async () => {})
      const router = await hydrateTree('/app/invalid', (isServer) => {
        const root = new BaseRootRoute({})
        const app = new BaseRoute({
          getParentRoute: () => root,
          path: 'app',
          ssr: false,
          loader: () => 'layout',
          component: () => null,
          notFoundComponent: Object.assign(() => null, { preload: fallback }),
          onError,
        }).lazy(async () => {
          if (!isServer) {
            throw kind === 'redirect'
              ? redirect({ to: '/', search })
              : new Error('lazy options unavailable')
          }
          return { options: { id: '/app' } }
        })
        const page = new BaseRoute({
          getParentRoute: () => app,
          path: '$id',
          params: { parse: parseId },
        })
        return root.addChildren([app.addChildren([page])])
      })
      await router.load()
      expect(router.state.matches[1]?.error).toMatchObject({
        data: 'invalid id',
      })
      expect(fallback).toHaveBeenCalledOnce()
      expect(onError).not.toHaveBeenCalled()
      expect(search).not.toHaveBeenCalled()
    },
  )

  test.each([
    ['params', false],
    ['params', true],
    ['beforeLoad', false],
    ['beforeLoad', true],
  ] as const)(
    'starts child discovery only while the handoff is active (%s, superseded: %s)',
    async (source, superseded) => {
      let signal: AbortSignal | undefined
      const imports = vi.fn()
      const router = await hydrateTree('/invalid', (isServer) => {
        const root = new BaseRootRoute({
          ssr: false,
          context: ({ abortController, location }) => {
            if (!isServer && location.pathname === '/invalid') {
              signal = abortController.signal
            }
            return {}
          },
        })
        const child = new BaseRoute({
          getParentRoute: () => root,
          path: '$id',
          params: source === 'params' ? { parse: parseId } : undefined,
          beforeLoad:
            source === 'beforeLoad'
              ? () => {
                  throw new Error('guard')
                }
              : undefined,
        }).lazy(async () => {
          if (!isServer) {
            imports(signal?.aborted)
          }
          return { options: { id: '/$id', notFoundComponent: () => null } }
        })
        const next = new BaseRoute({ getParentRoute: () => root, path: 'next' })
        return root.addChildren([child, next])
      })

      const loading = router.load({ sync: true })
      if (superseded) {
        await router.navigate({ to: '/next' })
      }
      await loading

      expect(signal?.aborted).toBe(superseded)
      expect(router.state.location.pathname).toBe(
        superseded ? '/next' : '/invalid',
      )
      expect(imports).not.toHaveBeenCalledWith(true)
      if (!superseded) {
        expect(imports).toHaveBeenCalledExactlyOnceWith(false)
      }
    },
  )

  test('a fetching subscriber can leave a recorded outlet before discovery starts', async () => {
    const imported = vi.fn()
    const router = await hydrateTree('/app/invalid', (isServer) => {
      const root = new BaseRootRoute({})
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: false,
        loader: () => 'layout',
      }).lazy(async () => {
        if (!isServer) {
          imported()
        }
        return { options: { id: '/app', notFoundComponent: () => null } }
      })
      const child = new BaseRoute({
        getParentRoute: () => app,
        path: '$id',
        params: { parse: parseId },
      })
      const next = new BaseRoute({ getParentRoute: () => root, path: 'next' })
      return root.addChildren([app.addChildren([child]), next])
    })

    const fetching = createAtom(() => router.state.matches[1]?.isFetching)
    const subscription = fetching.subscribe((phase) => {
      if (phase === 'loader') {
        void router.navigate({ to: '/next' })
      }
    })
    try {
      await router.load({ sync: true })
      expect(router.state.location.pathname).toBe('/next')
      expect(imported).not.toHaveBeenCalled()
    } finally {
      subscription.unsubscribe()
    }
  })

  test.each([false, true])(
    'a fallback below a client-only layout inherits current context and defers assets (preload=%s)',
    async (preload) => {
      const scripts = vi.fn(() => [{ children: 'child()' }])
      const skipped = vi.fn()
      const tree = (isServer: boolean) => {
        const root = new BaseRootRoute({
          ssr: false,
          context: () => ({ org: 'acme' }),
          beforeLoad: () => ({ tenant: isServer ? 'server' : 'client' }),
          loader: () => 'layout',
        })
        const child = new BaseRoute({
          getParentRoute: () => root,
          path: '$id',
          scripts: isServer ? undefined : scripts,
          beforeLoad: skipped,
          loader: skipped,
          context: () => ({ child: true }),
          params: { parse: parseId },
          notFoundComponent: () => null,
        })
        return root.addChildren([child])
      }
      const router = await hydrateTree('/invalid', tree, preload)
      expect(scripts).not.toHaveBeenCalled()
      await router.load()
      expect(router.state.matches[1]).toMatchObject({
        status: 'notFound',
        context: { org: 'acme', tenant: 'client', child: true },
      })
      expect(scripts).toHaveBeenCalledOnce()
      expect(skipped).not.toHaveBeenCalled()
    },
  )

  test('respects a child targeted by a parent guard after the pending root handoff', async () => {
    const skipped = vi.fn()
    const router = await hydrateTree('/child', () => {
      const root = new BaseRootRoute({
        beforeLoad: () => {
          throw notFound({ routeId: '/child' })
        },
      })
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: 'child',
        beforeLoad: skipped,
        notFoundComponent: () => null,
      })
      return root.addChildren([child])
    })
    await router.load()
    expect(router.state.matches[0]?.status).toBe('pending')
    expect(router.state.matches[1]?.status).toBe('notFound')
    expect(skipped).not.toHaveBeenCalled()
  })

  test('dehydrates the rendered occurrence of a repeated legacy notFoundRoute', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const makeRouter = (isServer: boolean) => {
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        loader: () => 'layout',
        notFoundComponent: () => null,
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
        beforeLoad: () => {
          throw notFound()
        },
      })
      return createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        notFoundRoute: parent,
        history: createMemoryHistory({
          initialEntries: ['/parent/child/extra'],
        }),
        isServer,
      })
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(
      makeRouter(true),
      testManifest,
    )
    const router = makeRouter(false)
    await hydrate(router)
    const matches = router.stores.published.get()
    expect(matches[1]).toMatchObject({ _notFound: true, loaderData: 'layout' })
    expect(matches[3]?.routeId).toBe(matches[1]?.routeId)
    expect(router.state.matches[1]).toBe(matches[3])
  })

  test('retries a failed inherited error import without reloading the layout', async () => {
    const fallback = vi
      .fn(async () => {})
      .mockRejectedValueOnce(new Error('chunk'))
    const loader = vi.fn(() => 'layout')
    const router = await hydrateTree('/child', (isServer) => {
      const root = new BaseRootRoute({
        loader,
        errorComponent: Object.assign(() => null, {
          preload: isServer ? undefined : fallback,
        }),
      })
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: 'child',
        loader: () => {
          throw new Error('unavailable')
        },
      })
      return root.addChildren([child])
    })
    expect(router.state.resolvedLocation).toBeUndefined()
    await router.load()
    expect(fallback).toHaveBeenCalledTimes(2)
    expect(loader).toHaveBeenCalledOnce()
    expect(router.state.matches[0]).toMatchObject({
      status: 'success',
      loaderData: 'layout',
      error: expect.objectContaining({ message: 'unavailable' }),
    })
  })

  test('hydrates an error boundary without requiring its normal component chunk', async () => {
    const serverError = new Error('server beforeLoad failed')
    const serverBeforeLoad = vi.fn(() => {
      throw serverError
    })
    const serverRootRoute = new BaseRootRoute({})
    const serverAppRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/app',
      beforeLoad: serverBeforeLoad,
      errorComponent: () => null,
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverAppRoute]),
      history: createMemoryHistory({ initialEntries: ['/app'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    expect(serverBeforeLoad).toHaveBeenCalledTimes(1)
    expect(serverRouter.state.location.pathname).toBe('/app')
    expect(serverRouter.state.matches.map((match) => match.routeId)).toEqual([
      serverRootRoute.id,
      serverAppRoute.id,
    ])
    expect(serverRouter.state.matches.at(-1)).toMatchObject({
      status: 'error',
      error: serverError,
    })
    const transportedError = bootstrap.router?.matches.at(-1)?.e
    expect(transportedError).not.toBe(serverError)
    expect(transportedError).toMatchObject({
      name: serverError.name,
      message: serverError.message,
    })

    const normalChunkError = new Error('normal component chunk unavailable')
    const normalComponentPreload = vi.fn(() => Promise.reject(normalChunkError))
    const errorComponentPreload = vi.fn(() => Promise.resolve())
    const clientBeforeLoad = vi.fn(() => {
      throw new Error('client beforeLoad should not run')
    })
    const NormalComponent = Object.assign(() => null, {
      preload: normalComponentPreload,
    })
    const ErrorComponent = Object.assign(() => null, {
      preload: errorComponentPreload,
    })

    const rootRoute = new BaseRootRoute({})
    const appRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/app',
      beforeLoad: clientBeforeLoad,
      component: NormalComponent,
      errorComponent: ErrorComponent,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([appRoute]),
      history: createMemoryHistory({ initialEntries: ['/app'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await expect(hydrate(router)).resolves.toBeUndefined()

    const appMatch = router.state.matches.find(
      (match) => match.routeId === appRoute.id,
    )
    expect(appMatch?.status).toBe('error')
    expect(appMatch?.error).toBe(transportedError)
    expect(appMatch?.error).toMatchObject({
      name: serverError.name,
      message: serverError.message,
    })
    expect(router.state.location.pathname).toBe('/app')
    expect(router.state.resolvedLocation?.pathname).toBe('/app')
    expect(clientBeforeLoad).not.toHaveBeenCalled()
    expect(normalComponentPreload).not.toHaveBeenCalled()
    expect(errorComponentPreload).toHaveBeenCalledTimes(1)
  })

  test.each([
    { ssr: undefined, hydratedStatus: 'notFound', resolved: true },
    {
      ssr: 'data-only' as const,
      hydratedStatus: 'pending',
      resolved: false,
    },
  ])(
    'hydrates an ancestor notFound boundary with ssr=$ssr without loading an omitted descendant chunk',
    async ({ ssr, hydratedStatus, resolved }) => {
      const serverRootRoute = new BaseRootRoute({})
      const serverParentRoute = new BaseRoute({
        getParentRoute: () => serverRootRoute,
        path: '/parent',
        ssr,
        notFoundComponent: () => 'not found',
      })
      const serverChildLoader = vi.fn(() => {
        throw notFound({ routeId: serverParentRoute.id })
      })
      const serverChildRoute = new BaseRoute({
        getParentRoute: () => serverParentRoute,
        path: '/child',
        loader: serverChildLoader,
      })
      const serverRouter = createTestRouter({
        routeTree: serverRootRoute.addChildren([
          serverParentRoute.addChildren([serverChildRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: true,
      })

      const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

      expect(serverChildLoader).toHaveBeenCalledTimes(1)
      expect(serverRouter.state.matches.map((match) => match.routeId)).toEqual([
        serverRootRoute.id,
        serverParentRoute.id,
        serverChildRoute.id,
      ])
      expect(serverRouter.state.matches[1]?.status).toBe('notFound')
      expect(isNotFound(serverRouter.state.matches[1]?.error)).toBe(true)
      const childChunkError = new Error('omitted child chunk unavailable')
      const childComponentPreload = vi.fn(() => Promise.reject(childChunkError))
      const ChildComponent = Object.assign(() => null, {
        preload: childComponentPreload,
      })

      const rootRoute = new BaseRootRoute({})
      const parentRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        ssr,
        notFoundComponent: () => 'not found',
      })
      const childLoader = vi.fn(() => {
        throw new Error('client child loader should not run')
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: childLoader,
        component: ChildComponent,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          parentRoute.addChildren([childRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: false,
      })
      mockWindow.$_TSR = bootstrap

      await expect(hydrate(router)).resolves.toBeUndefined()

      expect(router.state.matches.map((match) => match.routeId)).toEqual([
        rootRoute.id,
        parentRoute.id,
        childRoute.id,
      ])
      expect(router.state.matches[1]?.status).toBe(hydratedStatus)
      expect(isNotFound(router.state.matches[1]?.error)).toBe(true)
      expect(router.state.matches[2]?.status).toBe('pending')
      expect(router.state.location.pathname).toBe('/parent/child')
      expect(router.state.resolvedLocation?.pathname).toBe(
        resolved ? '/parent/child' : undefined,
      )
      expect(childComponentPreload).not.toHaveBeenCalled()
      expect(childLoader).not.toHaveBeenCalled()

      if (ssr === 'data-only') {
        await router.load()

        expect(router.state.resolvedLocation?.pathname).toBe('/parent/child')
        expect(router.state.matches[1]?.status).toBe('notFound')
        expect(isNotFound(router.state.matches[1]?.error)).toBe(true)
        expect(childComponentPreload).not.toHaveBeenCalled()
        expect(childLoader).not.toHaveBeenCalled()
      }
    },
  )
})
