import { createMemoryHistory } from '@tanstack/history'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  notFound,
  redirect,
} from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { AnyRoute } from '../src'

// The adapters declare `onCatch`, `defaultOnCatch` and the error components.
const view = { errorComponent: () => null } as {}
const onCatch = (callback: (error: unknown) => void) =>
  ({ onCatch: callback }) as {}

describe('load errors are reported', () => {
  const report = vi.fn()
  const warn = vi.fn()

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(warn)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    report.mockReset()
    warn.mockReset()
  })

  const setup = (
    makePages: (root: BaseRootRoute) => Array<AnyRoute>,
    { isServer, path = '/' }: { isServer?: boolean; path?: string } = {},
  ) => {
    const root = new BaseRootRoute({})
    const index = new BaseRoute({ getParentRoute: () => root, path: '/' })
    return createTestRouter({
      routeTree: root.addChildren([index, ...makePages(root)]),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer,
      ...({ defaultOnCatch: report } as {}),
    })
  }

  test.each(['beforeLoad', 'loader', 'validateSearch'])(
    'once per load that ends with an error of %s',
    async (hook) => {
      const error = new Error('down')
      const router = setup((root) => [
        new BaseRoute({
          getParentRoute: () => root,
          path: '/shop',
          [hook]: () => {
            throw error
          },
        }),
      ])
      await router.load()
      expect(report).not.toHaveBeenCalled()

      await router.navigate({ to: '/shop' })
      expect(report).toHaveBeenCalledOnce()
      expect(report.mock.calls[0]![0]).toMatchObject(
        hook === 'validateSearch' ? { cause: error } : { message: 'down' },
      )
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining("wasn't caught by any route"),
        report.mock.calls[0]![0],
      )

      await router.invalidate()
      expect(report).toHaveBeenCalledTimes(2)

      await router.navigate({ to: '/' })
      expect(report).toHaveBeenCalledTimes(2)
    },
  )

  test('to the route that displays the error', async () => {
    const layoutReport = vi.fn()
    const pageReport = vi.fn()
    const router = setup((root) => {
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/shop',
        ...view,
        ...onCatch(layoutReport),
      })
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/item',
        loader: () => {
          throw new Error('down')
        },
        ...onCatch(pageReport),
      })
      return [layout.addChildren([page])]
    })

    await router.load()
    await router.navigate({ to: '/shop/item' })

    expect(layoutReport).toHaveBeenCalledOnce()
    expect(pageReport).not.toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Warning: Error in route match: /shop',
      layoutReport.mock.calls[0]![0],
    )
  })

  test('when the router shows the failed page', async () => {
    const router = setup((root) => [
      new BaseRoute({
        getParentRoute: () => root,
        path: '/shop/$id',
        loader: () => {
          throw new Error('down')
        },
      }),
    ])
    const seen = vi.fn()
    report.mockImplementation(() => {
      const { location, matches } = router.state
      const { status, params } = matches.at(-1)!
      seen({ status, params, path: location.pathname })
    })
    await router.load()

    await router.navigate({ to: '/shop/$id', params: { id: '1' } })

    expect(seen).toHaveBeenCalledExactlyOnceWith({
      status: 'error',
      params: { id: '1' },
      path: '/shop/1',
    })
  })

  test('once although a layout above the error loads longer', async () => {
    const layoutLoader = vi.fn(() => 'first')
    const router = setup(
      (root) => {
        const layout = new BaseRoute({
          getParentRoute: () => root,
          path: '/shop',
          loader: layoutLoader,
        })
        const page = new BaseRoute({
          getParentRoute: () => layout,
          path: '/item',
          loader: () => {
            throw new Error('down')
          },
        })
        return [layout.addChildren([page])]
      },
      { path: '/shop/item' },
    )
    await router.load()
    expect(report).toHaveBeenCalledOnce()

    const refreshed = createControlledPromise<string>()
    layoutLoader.mockImplementation(() => refreshed as any)
    await router.invalidate()
    expect(report).toHaveBeenCalledTimes(2)

    refreshed.resolve('second')
    await vi.waitFor(() =>
      expect(router.state.matches[1]).toMatchObject({ loaderData: 'second' }),
    )
    expect(router.state.matches[2]).toMatchObject({ status: 'error' })
    expect(report).toHaveBeenCalledTimes(2)
  })

  test('once although a not-found view replaces the error view', async () => {
    const layoutLoader = vi.fn(() => 'layout')
    const router = setup(
      (root) => {
        const layout = new BaseRoute({
          getParentRoute: () => root,
          path: '/shop',
          loader: layoutLoader,
        })
        const page = new BaseRoute({
          getParentRoute: () => layout,
          path: '/item',
          loader: () => {
            throw new Error('down')
          },
        })
        return [layout.addChildren([page])]
      },
      { path: '/shop/item' },
    )
    await router.load()
    expect(report).toHaveBeenCalledTimes(1)

    layoutLoader.mockImplementation(() => {
      throw notFound()
    })
    await router.invalidate()
    await vi.waitFor(() =>
      expect(router.state.matches.map((match) => match.error)).toContainEqual(
        expect.objectContaining({ isNotFound: true }),
      ),
    )
    expect(report).toHaveBeenCalledTimes(2)
  })

  test('when the refresh of stale data fails', async () => {
    const loader = vi.fn(() => 'data')
    const router = setup(
      (root) => [
        new BaseRoute({ getParentRoute: () => root, path: '/shop', loader }),
      ],
      { path: '/shop' },
    )
    await router.load()

    loader.mockImplementation(() => {
      throw new Error('down')
    })
    await router.invalidate()

    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce())
    expect(router.state.matches[1]).toMatchObject({ status: 'error' })
  })

  test('in the browser when the server has rendered the error', async () => {
    const makePages = (root: BaseRootRoute) => [
      new BaseRoute({
        getParentRoute: () => root,
        path: '/shop',
        loader: () => {
          throw new Error('down')
        },
      }),
    ]
    const server = setup(makePages, { isServer: true, path: '/shop' })
    await server.load()
    expect(report).not.toHaveBeenCalled()
    vi.stubGlobal('$_TSR', await dehydrateToBootstrap(server, { routes: {} }))

    await hydrate(setup(makePages, { isServer: false, path: '/shop' }))

    expect(report).toHaveBeenCalledOnce()
    expect(report.mock.calls[0]![0]).toMatchObject({ message: 'down' })
  })

  test('when a page that the server has left to the browser is complete', async () => {
    const makePages = (root: BaseRootRoute) => {
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/shop',
        ssr: 'data-only',
        loader: () => 'layout',
      } as any)
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/item',
        loader: () => {
          throw new Error('down')
        },
      })
      return [layout.addChildren([page])]
    }
    const server = setup(makePages, { isServer: true, path: '/shop/item' })
    await server.load()
    vi.stubGlobal('$_TSR', await dehydrateToBootstrap(server, { routes: {} }))
    const client = setup(makePages, { isServer: false, path: '/shop/item' })

    await hydrate(client)
    expect(client.state.matches[1]).toMatchObject({ status: 'pending' })
    expect(report).not.toHaveBeenCalled()

    await client.load()
    expect(client.state.matches[2]).toMatchObject({ status: 'error' })
    expect(report).toHaveBeenCalledOnce()
  })

  test('by a callback that can throw', async () => {
    const uncaught = vi.fn()
    const listeners = process.listeners('uncaughtException')
    process.removeAllListeners('uncaughtException')
    process.on('uncaughtException', uncaught)
    onTestFinished(() => {
      process.removeListener('uncaughtException', uncaught)
      for (const listener of listeners) {
        process.on('uncaughtException', listener)
      }
    })
    const bug = new Error('no network')
    report.mockImplementation(() => {
      throw bug
    })
    const router = setup((root) => [
      new BaseRoute({
        getParentRoute: () => root,
        path: '/shop',
        loader: () => {
          throw new Error('down')
        },
      }),
    ])
    await router.load()

    await router.navigate({ to: '/shop' })

    await vi.waitFor(() => expect(uncaught.mock.calls[0]?.[0]).toBe(bug))
    expect(router.state).toMatchObject({
      status: 'idle',
      matches: [{ status: 'success' }, { status: 'error' }],
    })
  })

  test('unless nobody sees them', async () => {
    const answer = createControlledPromise<never>()
    const slowLoader = vi.fn(() => answer)
    const viewCode = createControlledPromise<void>()
    const preloadView = vi.fn(() => viewCode)
    const router = setup((root) => [
      new BaseRoute({
        getParentRoute: () => root,
        path: '/missing',
        loader: () => {
          throw notFound()
        },
      }),
      new BaseRoute({
        getParentRoute: () => root,
        path: '/moved',
        beforeLoad: () => {
          throw redirect({ to: '/' })
        },
      }),
      new BaseRoute({
        getParentRoute: () => root,
        path: '/slow',
        loader: slowLoader,
      }),
      new BaseRoute({
        getParentRoute: () => root,
        path: '/down',
        loader: () => {
          throw new Error('down')
        },
        ...({
          errorComponent: Object.assign(() => null, { preload: preloadView }),
        } as {}),
      }),
    ])
    await router.load()

    await router.navigate({ to: '/missing' })
    await router.navigate({ to: '/moved' })
    // The user goes back before the loader fails, or before the code of the
    // error view is there.
    const slow = router.navigate({ to: '/slow' })
    await vi.waitFor(() => expect(slowLoader).toHaveBeenCalled())
    await router.navigate({ to: '/' })
    answer.reject(new Error('too late'))
    await slow
    const down = router.navigate({ to: '/down' })
    await vi.waitFor(() => expect(preloadView).toHaveBeenCalled())
    await router.navigate({ to: '/' })
    viewCode.resolve()
    await down
    await router.preloadRoute({ to: '/down' })

    expect(report).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })
})
