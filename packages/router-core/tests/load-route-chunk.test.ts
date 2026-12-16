import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  lazyFn,
  preloadRouteCode,
} from '../src'
import { createTestRouter } from './routerTestUtils'

test('warming matched chunks imports a split loader without running route hooks', async () => {
  const importer = vi.fn(() => import('./fixtures/split-loader'))
  const beforeLoad = vi.fn()
  const preload = vi.fn(async () => {})
  const root = new BaseRootRoute({})
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/posts/$id',
    beforeLoad,
    loader: lazyFn(importer, 'loader'),
    component: Object.assign(() => null, { preload }),
  })
  const router = createTestRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory(),
  })

  const warming = preloadRouteCode(router, {
    to: '/posts/$id',
    params: { id: '42' },
  })
  expect(preload).toHaveBeenCalledOnce()
  expect(importer).toHaveBeenCalledTimes(1)
  // A custom component hook that stays installed can't confirm readiness.
  await expect(warming).resolves.toBe(false)
  const { loader } = await import('./fixtures/split-loader')
  expect(beforeLoad).not.toHaveBeenCalled()
  expect(loader).not.toHaveBeenCalled()
  expect(router.state.matches).toEqual([])
  expect(router.state.location.pathname).toBe('/')

  await router.navigate({ to: '/posts/$id', params: { id: '42' } })
  expect(router.state.matches.at(-1)?.loaderData).toBe('42')
  expect(loader).toHaveBeenCalledTimes(1)
  expect(importer).toHaveBeenCalledTimes(1)
})

test('warms the internal relative branch, not the mask or boundary components', async () => {
  const parentImport = vi.fn(async () => ({ default: () => null }))
  const pageImport = vi.fn(async () => ({ default: () => null }))
  const maskImport = vi.fn(async () => ({ default: () => null }))
  const boundary = Object.assign(() => null, { preload: vi.fn() })
  const root = new BaseRootRoute({})
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts',
    loader: { handler: lazyFn(parentImport) },
  })
  const page = new BaseRoute({
    getParentRoute: () => posts,
    path: '$id',
    loader: lazyFn(pageImport),
    errorComponent: boundary,
    notFoundComponent: boundary,
  })
  const mask = new BaseRoute({
    getParentRoute: () => root,
    path: 'preview',
    loader: lazyFn(maskImport),
  })
  const router = createTestRouter({
    routeTree: root.addChildren([posts.addChildren([page]), mask]),
    basepath: '/app',
    history: createMemoryHistory({ initialEntries: ['/app/posts'] }),
  })

  await expect(
    preloadRouteCode(router, {
      from: '/posts',
      to: './$id',
      params: { id: '42' },
      mask: { to: '/preview' },
    }),
  ).resolves.toBe(true)
  expect(parentImport).toHaveBeenCalledOnce()
  expect(pageImport).toHaveBeenCalledOnce()
  expect(maskImport).not.toHaveBeenCalled()
  expect(boundary.preload).not.toHaveBeenCalled()
})

test('lazyFn shares its pending import with real calls, not their results', async () => {
  const module = createControlledPromise<{ default: (id: number) => number }>()
  const importer = vi.fn(() => module)
  const handler = lazyFn(importer)
  const warming = handler.preload()
  const first = handler(1)
  const second = handler(2)
  expect(importer).toHaveBeenCalledTimes(1)
  module.resolve({ default: (id) => id })
  await warming
  expect(await Promise.all([first, second])).toEqual([1, 2])
})

test('concurrent warm-ups cannot discard a retry after an import fails', async () => {
  const first = createControlledPromise<{ default: () => 'ready' }>()
  const importer = vi.fn(async () => ({ default: () => 'ready' }))
  importer.mockReturnValueOnce(first)
  const handler = lazyFn(importer)
  const warming = handler.preload()
  const retry = first.catch(() => handler.preload())
  const other = handler.preload()
  first.reject(new Error('offline'))
  await Promise.allSettled([warming, retry, other])
  await expect(handler()).resolves.toBe('ready')
  expect(importer).toHaveBeenCalledTimes(2)
})

test('a pending warm-up cannot replace an updated split loader', async () => {
  const previous = createControlledPromise<{ default: () => string }>()
  const original = lazyFn(() => previous)
  const root = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => root,
    path: '/updated',
    loader: original,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory(),
  })

  const warming = preloadRouteCode(router, { to: '/updated' })
  route.updateLoader({ loader: lazyFn(async () => ({ default: () => 'new' })) })
  previous.resolve({ default: () => 'old' })
  await expect(warming).resolves.toBe(false)
  await router.navigate({ to: '/updated' })
  expect(router.state.matches.at(-1)?.loaderData).toBe('new')
})

test('failed split loader imports reject warming and can be retried', async () => {
  const error = new Error('failed to download loader')
  const importer = vi.fn(async () => ({ default: () => 'loaded' }))
  importer.mockRejectedValueOnce(error)
  const handler = lazyFn(importer)
  const root = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => root,
    path: '/retry',
    loader: { handler },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory(),
  })

  await expect(preloadRouteCode(router, { to: '/retry' })).rejects.toBe(error)
  await router.navigate({ to: '/retry' })
  expect(router.state.matches.at(-1)?.loaderData).toBe('loaded')
  expect(importer).toHaveBeenCalledTimes(2)
})

test('router.loadRouteChunk exposes a failed lazy import and remains retryable', async () => {
  const chunkError = new TypeError('Failed to fetch lazy route')
  const component = () => null
  let fail = true
  const rootRoute = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/route',
  }).lazy(() => {
    if (fail) {
      fail = false
      return Promise.reject(chunkError)
    }
    return Promise.resolve({ options: { component } } as any)
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  await expect(router.loadRouteChunk(route as any)).rejects.toBe(chunkError)
  await router.loadRouteChunk(route as any)

  expect(route.options.component).toBe(component)
})
