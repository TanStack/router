import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, test, vi } from 'vitest'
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

  test.each(['client', 'server'])(
    '%s calls head and scripts with the params and the data of their match',
    async (side) => {
      const head = vi.fn()
      const scripts = vi.fn()
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/posts/$postId',
        loader: () => 'a post',
        head,
        scripts,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
        isServer: side === 'server',
        ssr: { nonce: 'abc' },
      })

      if (side === 'server') {
        await loadServerResponse(router, '/posts/1')
      } else {
        await router.load()
      }

      for (const hook of [head, scripts]) {
        expect(hook).toHaveBeenCalledOnce()
        expect(hook.mock.calls[0]![0]).toMatchObject({
          match: { routeId: pageRoute.id },
          params: { postId: '1' },
          loaderData: 'a post',
          ssr: { nonce: 'abc' },
        })
      }
    },
  )

  test('a match receives everything that its head returns', async () => {
    const head = {
      meta: [{ title: 'Page' }],
      links: [{ rel: 'icon', href: '/icon.svg' }],
      styles: [{ children: 'body { margin: 0 }' }],
      scripts: [{ children: 'window.page = true' }],
    }
    const router = createTestRouter({
      routeTree: new BaseRootRoute({ head: () => head }),
      history: createMemoryHistory(),
    })

    await router.load()

    const { scripts: headScripts, ...tags } = head
    expect(router.state.matches[0]).toMatchObject({ ...tags, headScripts })
  })

  test.each(['a value', 'a promise'])(
    'a route without a head can return %s from scripts',
    async (kind) => {
      const scripts = [{ children: 'window.page = true' }]
      const rootRoute = new BaseRootRoute({
        scripts: () =>
          kind === 'a promise' ? Promise.resolve(scripts) : scripts,
      })
      const router = createTestRouter({
        routeTree: rootRoute,
        history: createMemoryHistory(),
      })

      await router.load()

      expect(router.state.matches[0]!.scripts).toEqual(scripts)
    },
  )

  test.each([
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
          queueMicrotask(cancel)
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
