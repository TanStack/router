import { createMemoryHistory } from '@tanstack/history'
import { afterEach, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { processRouteTree } from '../src/new-process-route-tree'
import { createTestRouter } from './routerTestUtils'
import type { AnyRoute } from '../src'

afterEach(() => vi.restoreAllMocks())

test('initializes routes parent-first before reading their IDs and paths', () => {
  const root = new BaseRootRoute({})
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
  })
  const child = new BaseRoute({
    getParentRoute: () => layout,
    path: '/$id',
  })
  const sibling = new BaseRoute({
    getParentRoute: () => root,
    path: '/sibling',
  })
  const routes = [root, layout, child, sibling]
  const calls = routes.map((route) => vi.spyOn(route, 'init'))
  const { routesById } = processRouteTree<AnyRoute>(
    root.addChildren([layout.addChildren([child]), sibling]),
  )
  for (const init of calls) {
    expect(init).toHaveBeenCalledOnce()
  }
  const order = calls.map((init) => init.mock.invocationCallOrder[0]!)
  expect(order).toEqual([...order].sort((a, b) => a - b))
  expect(root.id).toBe('__root__')
  expect(child.fullPath).toBe('/layout/$id')
  for (const route of routes) {
    expect(routesById[route.id]).toBe(route)
  }
})

test('normalizes nested route IDs without changing pathless layout paths', () => {
  const root = new BaseRootRoute({})
  const layout = new BaseRoute({
    getParentRoute: () => root,
    id: '//_layout//',
  })
  const item = new BaseRoute({
    getParentRoute: () => layout,
    path: '//items//$id//',
  })
  const { routesById } = processRouteTree<AnyRoute>(
    root.addChildren([layout.addChildren([item])]),
  )
  expect(root.id).toBe('__root__')
  expect(layout.id).toBe('/_layout/')
  expect(layout.fullPath).toBe('/')
  expect(item.id).toBe('/_layout/items/$id/')
  expect(item.fullPath).toBe('/items/$id/')
  expect(item.to).toBe('/items/$id')
  expect(routesById[item.id]).toBe(item)
})

test('a route whose parent is not in the tree leaves the other routes alone', async () => {
  const root = new BaseRootRoute({})
  const forgotten = new BaseRoute({
    getParentRoute: () => root,
    id: '_forgotten',
  })
  const page = new BaseRoute({
    getParentRoute: () => forgotten,
    path: '/page',
  })
  const about = new BaseRoute({ getParentRoute: () => root, path: '/about' })
  const router = createTestRouter({
    routeTree: root.addChildren([page, about]),
    history: createMemoryHistory({ initialEntries: ['/about'] }),
  })
  await router.load()
  expect(router.state.matches.map((match) => match.routeId)).toEqual([
    '__root__',
    '/about',
  ])
})

test('updateLoader adds the loader of another file', async () => {
  const root = new BaseRootRoute({})
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/',
    staticData: { title: 'Home' } as any,
  }).updateLoader({ loader: () => 'data' })
  const router = createTestRouter({
    routeTree: root.addChildren([page as unknown as AnyRoute]),
    history: createMemoryHistory(),
  })
  await router.load()
  expect(router.state.matches[1]).toMatchObject({
    loaderData: 'data',
    staticData: { title: 'Home' },
  })
})

test('explains wrong routes', () => {
  const root = new BaseRootRoute({})
  expect(
    () =>
      new BaseRoute({
        getParentRoute: () => root,
        id: 'page',
        path: '/page',
      } as any),
  ).toThrow("Route cannot have both an 'id' and a 'path' option.")
  expect(() =>
    createTestRouter({
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => undefined, path: '/a' } as any),
      ]),
    }),
  ).toThrow("Child Route instances must pass a 'getParentRoute")
  expect(() =>
    createTestRouter({
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => root, path: '/a' }),
        new BaseRoute({ getParentRoute: () => root, path: 'a' }),
      ]),
    }),
  ).toThrow('Duplicate routes found with id: /a')
})

test('sets up routes the way a generated route tree does', async () => {
  const component = () => null
  const root = new BaseRootRoute({})
  const settingsImport: any = new BaseRoute({
    getParentRoute: () => root,
    path: '/',
  })
  const settings: AnyRoute = settingsImport
    .update({ id: '/settings', path: '/settings' })
    .updateLoader({ loader: () => 'data' })
    .lazy(() => Promise.resolve({ options: { component } }))
  const router = createTestRouter({
    routeTree: root._addFileChildren({ settings })._addFileTypes(),
    history: createMemoryHistory({ initialEntries: ['/settings'] }),
  })
  await router.load()

  expect(router.state.matches.at(-1)!.loaderData).toBe('data')
  expect(settings.options.component).toBe(component)
})
