import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

/** A page whose first refresh never ends in time. */
function setup() {
  const refresh = createControlledPromise<string>()
  const loader = vi
    .fn<() => string | Promise<string>>()
    .mockReturnValueOnce('old')
    .mockReturnValueOnce(refresh)
    .mockReturnValue('new')
  return { refresh, loader }
}

test('leaving a page before its refresh is done does not make its old data fresh', async () => {
  const { loader } = setup()
  const nextRefresh = createControlledPromise<string>()
  loader.mockReturnValueOnce(nextRefresh)
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const post = new BaseRoute({
    getParentRoute: () => root,
    path: 'post',
    staleTime: Infinity,
    loader,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, post]),
    history: createMemoryHistory({ initialEntries: ['/post'] }),
  })
  await router.load()

  await router.invalidate()
  await router.navigate({ to: '/' })
  await router.navigate({ to: '/post' })
  expect(router.state.matches[1]).toMatchObject({
    status: 'success',
    loaderData: 'old',
  })

  nextRefresh.resolve('new')
  await vi.waitFor(() =>
    expect(router.state.matches[1]?.loaderData).toBe('new'),
  )
  expect(loader).toHaveBeenCalledTimes(3)
})

test('navigations within the page take over its refresh', async () => {
  const { loader, refresh } = setup()
  const root = new BaseRootRoute({})
  const post = new BaseRoute({
    getParentRoute: () => root,
    path: 'post',
    shouldReload: false,
    loader,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([post]),
    history: createMemoryHistory({ initialEntries: ['/post'] }),
  })
  await router.load()

  await router.invalidate()
  await router.navigate({ to: '/post', hash: 'comments' })
  await router.navigate({ to: '/post', hash: 'author' })
  refresh.resolve('refreshed')

  await vi.waitFor(() =>
    expect(router.state.matches[1]?.loaderData).toBe('refreshed'),
  )
  expect(loader).toHaveBeenCalledTimes(2)
})

test('a child preload loads a parent whose refresh was canceled', async () => {
  const { loader } = setup()
  const leaving = createControlledPromise<void>()
  const root = new BaseRootRoute({})
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: 'parent',
    staleTime: Infinity,
    loader,
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    loader: async ({ parentMatchPromise }) =>
      (await parentMatchPromise)?.loaderData,
  })
  const other = new BaseRoute({
    getParentRoute: () => root,
    path: 'other',
    loader: () => leaving,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([parent.addChildren([child]), other]),
    history: createMemoryHistory({ initialEntries: ['/parent'] }),
  })
  await router.load()

  await router.invalidate()
  const navigation = router.navigate({ to: '/other' })
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/other'))
  const matches = await router.preloadRoute({ to: '/parent/child' })

  expect(matches?.at(-1)?.loaderData).toBe('new')
  leaving.resolve()
  await navigation
})

test('a child preload waits for a parent that reloads in the foreground', async () => {
  const { loader, refresh } = setup()
  const root = new BaseRootRoute({})
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: 'parent',
    staleTime: Infinity,
    loader,
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    loader: async ({ parentMatchPromise }) =>
      (await parentMatchPromise)?.loaderData,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([parent.addChildren([child])]),
    history: createMemoryHistory({ initialEntries: ['/parent'] }),
  })
  await router.load()

  const reload = router.invalidate({ sync: true })
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
  const preload = router.preloadRoute({ to: '/parent/child' })
  refresh.resolve('refreshed')

  expect((await preload)?.at(-1)?.loaderData).toBe('refreshed')
  await reload
  expect(loader).toHaveBeenCalledTimes(2)
})

test('a layout loads again when its refresh redirects to another page below it', async () => {
  const loader = vi
    .fn()
    .mockReturnValueOnce('old')
    .mockImplementationOnce(() => {
      throw redirect({ to: '/app/new' })
    })
    .mockReturnValue('new')
  const root = new BaseRootRoute({})
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: 'app',
    staleTime: Infinity,
    loader,
  })
  const pages = ['old', 'new'].map(
    (path) => new BaseRoute({ getParentRoute: () => layout, path }),
  )
  const router = createTestRouter({
    routeTree: root.addChildren([layout.addChildren(pages)]),
    history: createMemoryHistory({ initialEntries: ['/app/old'] }),
  })
  await router.load()

  await router.invalidate()
  await vi.waitFor(() =>
    expect(router.state.matches[1]?.loaderData).toBe('new'),
  )
  expect(router.state.location.pathname).toBe('/app/new')
  expect(loader).toHaveBeenCalledTimes(3)
})
