import { describe, expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  notFound,
  redirect,
} from '../src'
import { createRequestHandler } from '../src/ssr/server'
import { createTestRouter } from './routerTestUtils'
import type { SsrStreamingOption } from '../src/ssr/server'

const browser =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const bot = 'Googlebot/2.1 (+http://www.google.com/bot.html)'

describe('document streaming policy', () => {
  test('uses the loaded branch before head and shares the decision with dehydration and rendering', async () => {
    const events: Array<string> = []
    const deferred = createControlledPromise<string>()
    const root = new BaseRootRoute({})
    const route = new BaseRoute({
      getParentRoute: () => root,
      path: 'articles/$id',
      staticData: { preview: true },
      loader: ({ params }) => {
        events.push('loader')
        expect(() => router.serverSsr!.shouldStream('render')).toThrow()
        return { id: params.id, deferred }
      },
      head: () => {
        events.push(`head:${router.serverSsr!.shouldStream('render')}`)
        return {}
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([route]),
      isServer: true,
      dehydrate: () => {
        events.push(`dehydrate:${router.serverSsr!.shouldStream('render')}`)
        return {}
      },
    })
    const request = new Request('http://localhost/articles/42')
    const handle = createRequestHandler({
      createRouter: () => router,
      request,
      ssr: {
        streaming: (ctx) => {
          events.push('policy')
          expect(ctx.request).toBe(request)
          expect(ctx.matches.map((match) => match.routeId)).toEqual([
            root.id,
            route.id,
          ])
          expect(ctx.matches[1]).toMatchObject({
            staticData: { preview: true },
            status: 'success',
            loaderData: { id: '42', deferred },
          })
          expect(() => router.serverSsr!.shouldStream('render')).toThrow()
          return { render: false }
        },
      },
    })
    await handle(() => {
      events.push(`render:${router.serverSsr!.shouldStream('render')}`)
      return new Response()
    })
    deferred.resolve('done')
    expect(events).toEqual([
      'loader',
      'policy',
      'head:false',
      'dehydrate:false',
      'render:false',
    ])
  })

  test.each([
    ['default browser', browser, undefined, true, 1],
    ['default bot', bot, undefined, false, 1],
    ['held browser', browser, { render: false }, false, 0],
    ['progressive bot', bot, { render: true }, true, 0],
    ['held bot', bot, { render: false }, false, 0],
    ['sync browser', browser, () => ({ render: false }), false, 0],
    ['sync bot', bot, () => ({ render: true }), true, 0],
    ['async browser', browser, async () => ({ render: false }), false, 0],
    ['async bot', bot, async () => ({ render: true }), true, 0],
    ['sync default', bot, () => undefined, false, 1],
    ['async default', browser, async () => undefined, true, 1],
  ] satisfies Array<
    [string, string, SsrStreamingOption | undefined, boolean, number]
  >)(
    '%s: checks the user agent only on the first default read',
    async (_, userAgent, streaming, expected, reads) => {
      const request = new Request('http://localhost/', {
        headers: { 'User-Agent': userAgent },
      })
      const get = vi.spyOn(request.headers, 'get')
      const uaReads = () =>
        get.mock.calls.filter(([key]) => key.toLowerCase() === 'user-agent')
          .length
      const handle = createRequestHandler({
        request,
        createRouter: () =>
          createTestRouter({
            routeTree: new BaseRootRoute({}),
            isServer: true,
          }),
        ssr: { streaming },
      })
      await handle(({ router }) => {
        expect(uaReads()).toBe(0)
        expect(router.serverSsr!.shouldStream('render')).toBe(expected)
        expect(router.serverSsr!.shouldStream('render')).toBe(expected)
        return new Response()
      })
      expect(uaReads()).toBe(reads)
    },
  )

  test.each(['beforeLoad', 'loader'] as const)(
    'skips the policy on %s redirects',
    async (hook) => {
      const streaming = vi.fn()
      const root = new BaseRootRoute({})
      const source = new BaseRoute({
        getParentRoute: () => root,
        path: 'source',
        [hook]: () => {
          throw redirect({ href: '/target' })
        },
      })
      const response = await createRequestHandler({
        createRouter: () =>
          createTestRouter({
            routeTree: root.addChildren([source]),
            isServer: true,
          }),
        request: new Request('http://localhost/source'),
        ssr: { streaming },
      })(() => new Response())
      expect(response.status).toBe(307)
      expect(streaming).not.toHaveBeenCalled()
    },
  )

  test.each(['error', 'notFound', 'pending', 'success'] as const)(
    'stops at the %s boundary',
    async (status) => {
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        ssr: status === 'error' || status === 'notFound',
        notFoundComponent: () => null,
        loader:
          status === 'success'
            ? undefined
            : () => {
                throw status === 'error' ? new Error('failed') : notFound()
              },
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
      })
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        isServer: true,
      })
      const streaming = vi.fn(() => undefined)
      await createRequestHandler({
        request: new Request('http://localhost/parent/child'),
        createRouter: () => router,
        ssr: { streaming },
      })(() => new Response())
      expect(streaming).toHaveBeenCalledExactlyOnceWith({
        request: expect.any(Request),
        matches: [
          expect.objectContaining({ routeId: root.id }),
          expect.objectContaining({ routeId: parent.id, status }),
        ],
      })
    },
  )

  test('cleanup during a pending loader prevents the policy from starting', async () => {
    const started = createControlledPromise<AbortSignal>()
    const loaded = createControlledPromise<string>()
    const root = new BaseRootRoute({
      loader: ({ abortController }) => {
        started.resolve(abortController.signal)
        return loaded
      },
    })
    const streaming = vi.fn()
    const router = createTestRouter({ routeTree: root, isServer: true })
    const response = createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () => router,
      ssr: { streaming },
    })(() => new Response())
    const signal = await started
    router.serverSsr!.cleanup()
    expect(signal.aborted).toBe(true)
    loaded.resolve('too late')
    await expect(response).rejects.toMatchObject({ name: 'AbortError' })
    expect(streaming).not.toHaveBeenCalled()
  })

  test('a root not-found can reach the policy without beforeLoad context', async () => {
    const root = new BaseRootRoute({
      beforeLoad: () => {
        throw notFound()
      },
    })
    const router = createTestRouter({ routeTree: root, isServer: true })
    const streaming = vi.fn(() => undefined)
    await createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () => router,
      ssr: { streaming },
    })(() => new Response())
    expect(streaming).toHaveBeenCalledExactlyOnceWith({
      request: expect.any(Request),
      matches: [
        expect.objectContaining({
          routeId: root.id,
          status: 'success',
          _notFound: true,
          context: {},
        }),
      ],
    })
  })

  test('a loader aborting its own work does not cancel the document policy', async () => {
    const root = new BaseRootRoute({
      loader: ({ abortController }) => {
        abortController.abort()
      },
    })
    const response = await createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () => createTestRouter({ routeTree: root, isServer: true }),
      ssr: { streaming: async () => ({ render: false }) },
    })(({ router }) => Response.json(router.serverSsr!.shouldStream('render')))
    expect(await response.json()).toBe(false)
  })

  test('a custom renderer reloading the router does not rerun the policy', async () => {
    const router = createTestRouter({
      routeTree: new BaseRootRoute({}),
      isServer: true,
    })
    const streaming = vi.fn(() => ({ render: false }))
    await createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () => router,
      ssr: { streaming },
    })(async () => {
      await router.load()
      expect(router.serverSsr!.shouldStream('render')).toBe(false)
      return new Response()
    })
    expect(streaming).toHaveBeenCalledOnce()
  })

  test.each(['same turn', 'after cleanup'])(
    'cancels an unread policy response on abort (%s)',
    async (timing) => {
      const controller = new AbortController()
      const started = createControlledPromise<void>()
      const policy = createControlledPromise<undefined>()
      const cancel = vi.fn()
      const handle = createRequestHandler({
        request: new Request('http://localhost/', {
          signal: controller.signal,
        }),
        createRouter: () =>
          createTestRouter({
            routeTree: new BaseRootRoute({}),
            isServer: true,
          }),
        ssr: {
          streaming: () => {
            started.resolve()
            return policy
          },
        },
      })
      const response = handle(() => new Response())
      await started
      const lateResponse = new Response(new ReadableStream({ cancel }))
      controller.abort()
      if (timing === 'same turn') {
        policy.reject(lateResponse)
      }
      await expect(response).rejects.toBe(controller.signal.reason)
      if (timing === 'after cleanup') {
        policy.reject(lateResponse)
      }
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(cancel).toHaveBeenCalledOnce()
    },
  )

  test('disposal during onBeforeLoad prevents projection', async () => {
    const head = vi.fn(() => ({}))
    const router = createTestRouter({
      routeTree: new BaseRootRoute({ head }),
      isServer: true,
    })
    router.subscribe('onBeforeLoad', () => router.serverSsr!.cleanup())
    const handle = createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () => router,
    })
    await expect(handle(() => new Response())).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(head).not.toHaveBeenCalled()
  })

  test.each([
    'throw',
    'reject',
    'abort then resolve',
    'abort then reject',
    'cleanup',
    'cleanup before returning a promise',
    'cleanup after policy resolution',
  ] as const)(
    '%s: aborts the loader signal without running head or rendering',
    async (mode) => {
      const controller = new AbortController()
      const started = createControlledPromise<void>()
      const policy = createControlledPromise<undefined>()
      const failure = new Error('stop')
      const aborted = vi.fn()
      const head = vi.fn(() => ({}))
      const dehydrate = vi.fn(() => ({}))
      const render = vi.fn(() => new Response())
      const root = new BaseRootRoute({
        loader: ({ abortController }) => {
          abortController.signal.addEventListener('abort', aborted)
        },
        head,
      })
      const router = createTestRouter({
        routeTree: root,
        isServer: true,
        dehydrate,
      })
      const handle = createRequestHandler({
        request: new Request('http://localhost/', {
          signal: controller.signal,
        }),
        createRouter: () => router,
        ssr: {
          streaming: () => {
            started.resolve()
            if (mode === 'throw') {
              throw failure
            }
            if (mode === 'cleanup before returning a promise') {
              router.serverSsr!.cleanup()
            }
            return policy
          },
        },
      })
      const response = handle(render)
      await Promise.race([started, response])
      if (mode === 'reject') {
        policy.reject(failure)
      } else if (mode.startsWith('abort')) {
        controller.abort(failure)
      }
      if (mode.startsWith('cleanup')) {
        if (mode === 'cleanup after policy resolution') {
          policy.resolve(undefined)
          // Allow the policy to settle before the load resumes projection.
          await Promise.resolve()
          await Promise.resolve()
        }
        router.serverSsr?.cleanup()
        await expect(response).rejects.toMatchObject({ name: 'AbortError' })
      } else {
        await expect(response).rejects.toBe(failure)
      }
      expect(aborted).toHaveBeenCalledTimes(1)
      if (
        mode === 'abort then reject' ||
        mode === 'cleanup before returning a promise'
      ) {
        policy.reject(new Error('late'))
      } else if (mode === 'abort then resolve' || mode === 'cleanup') {
        policy.resolve(undefined)
      }
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(head).not.toHaveBeenCalled()
      expect(dehydrate).not.toHaveBeenCalled()
      expect(render).not.toHaveBeenCalled()
    },
  )
})
