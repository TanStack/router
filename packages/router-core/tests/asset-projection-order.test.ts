import { createMemoryHistory } from '@tanstack/history'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
import type { AnyRouteMatch } from '../src'

type AssetContext = {
  matches: Array<AnyRouteMatch>
  match: AnyRouteMatch
}

function setup(isServer = false) {
  const parentHead = vi.fn((_context: AssetContext) => ({
    meta: [{ title: 'Parent' }],
  }))
  const parentScripts = vi.fn((_context: AssetContext) => [
    { children: 'window.parent = true' },
  ])
  const childHead = vi.fn(({ matches, match }: AssetContext) => {
    const parentMatch = matches[match.index - 1]
    const parentTitle = (parentMatch?.meta as Array<{ title?: string }>)[0]
      ?.title
    return { meta: [{ title: `${parentTitle} | Child` }] }
  })
  const childScripts = vi.fn(({ matches, match }: AssetContext) => {
    const parentMatch = matches[match.index - 1]
    const parentScript = (
      parentMatch?.scripts as Array<{ children?: string }> | undefined
    )?.[0]?.children
    return [{ children: `${parentScript}; window.child = true` }]
  })
  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    head: parentHead,
    scripts: parentScripts,
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    head: childHead,
    scripts: childScripts,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    isServer,
  })

  return {
    parentHead,
    parentScripts,
    childHead,
    childScripts,
    parentRoute,
    childRoute,
    router,
  }
}

function expectSequentialProjection(result: ReturnType<typeof setup>): void {
  expect(result.parentHead).toHaveBeenCalledTimes(1)
  expect(result.parentScripts).toHaveBeenCalledTimes(1)
  expect(result.childHead).toHaveBeenCalledTimes(1)
  expect(result.childScripts).toHaveBeenCalledTimes(1)

  const childHeadContext = result.childHead.mock.calls[0]![0]
  expect(childHeadContext.match.routeId).toBe(result.childRoute.id)
  expect(
    childHeadContext.matches[childHeadContext.match.index - 1],
  ).toMatchObject({
    routeId: result.parentRoute.id,
    meta: [{ title: 'Parent' }],
  })

  const childScriptsContext = result.childScripts.mock.calls[0]![0]
  expect(childScriptsContext.match.routeId).toBe(result.childRoute.id)
  expect(
    childScriptsContext.matches[childScriptsContext.match.index - 1],
  ).toMatchObject({
    routeId: result.parentRoute.id,
    scripts: [{ children: 'window.parent = true' }],
  })

  expect(
    result.router.state.matches.find(
      (match) => match.routeId === result.parentRoute.id,
    ),
  ).toMatchObject({
    meta: [{ title: 'Parent' }],
    scripts: [{ children: 'window.parent = true' }],
  })
  expect(
    result.router.state.matches.find(
      (match) => match.routeId === result.childRoute.id,
    ),
  ).toMatchObject({
    meta: [{ title: 'Parent | Child' }],
    scripts: [{ children: 'window.parent = true; window.child = true' }],
  })
}

describe('asset projection order', () => {
  test('client calls head and scripts sequentially from parent to child', async () => {
    const result = setup()

    await result.router.load()

    expectSequentialProjection(result)
  })

  test('server calls head and scripts sequentially from parent to child', async () => {
    const result = setup(true)

    const response = await loadServerResponse(result.router, '/parent/child')

    expect(response.status).toBe(200)
    expectSequentialProjection(result)
  })

  test.each([
    ['immediate', []],
    ['queued', ['scripts', 'headers', 'child']],
    ['pending', ['scripts', 'headers']],
  ] as const)(
    'server handles %s cancellation during projection',
    async (timing, expected) => {
      const controller = new AbortController()
      const cancellation = new Error('disconnected')
      const cancel = () => controller.abort(cancellation)
      const calls: Array<string> = []
      const root = new BaseRootRoute({
        head: () => {
          if (timing === 'immediate') {
            cancel()
          } else {
            queueMicrotask(cancel)
          }
          const head = { meta: [{ title: 'Parent' }] }
          return timing === 'pending'
            ? Promise.resolve().then(() => head)
            : head
        },
        scripts: () => {
          calls.push('scripts')
          return []
        },
        headers: () => {
          calls.push('headers')
          return {}
        },
      })
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: '/',
        head: () => {
          calls.push('child')
          return {}
        },
      })
      const router = createTestRouter({
        routeTree: root.addChildren([child]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        isServer: true,
      })

      await expect(
        loadServerResponse(router, '/', controller.signal),
      ).rejects.toBe(cancellation)
      expect(calls).toEqual(expected)
    },
  )

  test('server resolves the parent head before child headers read it', async () => {
    const meta = [{ title: 'Resolved' }]
    const root = new BaseRootRoute({
      head: () => Promise.resolve({ meta }),
    })
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      headers: ({ matches }) => ({
        'x-parent-meta': JSON.stringify(matches[0]!.meta),
      }),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/')
    expect(response.headers.get('x-parent-meta')).toBe(JSON.stringify(meta))
  })
})

describe('errors in head, scripts and headers on the server', () => {
  const policy = "default-src 'self'"

  function setupRoot(options: ConstructorParameters<typeof BaseRootRoute>[0]) {
    const root = new BaseRootRoute(options)
    const child = new BaseRoute({ getParentRoute: () => root, path: '/' })
    return createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: true,
    })
  }

  function fail(how: 'throws' | 'rejects', error: Error): Promise<never> {
    if (how === 'throws') {
      throw error
    }
    return Promise.reject(error)
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test.each(['throws', 'rejects'] as const)(
    'the request fails when headers %s',
    async (how) => {
      const error = new Error('no policy')
      const router = setupRoot({ headers: () => fail(how, error) })

      await expect(loadServerResponse(router, '/')).rejects.toBe(error)
    },
  )

  test('the request fails with the error of headers when head fails too', async () => {
    const error = new Error('no policy')
    const router = setupRoot({
      head: () => fail('rejects', new Error('no tags')),
      headers: () => fail('throws', error),
    })

    await expect(loadServerResponse(router, '/')).rejects.toBe(error)
  })

  test.each([
    ['head', 'throws'],
    ['head', 'rejects'],
    ['scripts', 'throws'],
  ] as const)('the response has its headers when %s %s', async (hook, how) => {
    const error = new Error('no tags')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = setupRoot({
      [hook]: () => fail(how, error),
      headers: () => ({ 'content-security-policy': policy }),
    })

    const response = await loadServerResponse(router, '/')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toBe(policy)
    expect(logged.mock.calls).toEqual([[error]])
  })
})
