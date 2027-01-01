import { describe, expectTypeOf, test } from 'vitest'
import {
  RootRoute,
  Route,
  RouteApi,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
} from '@tanstack/vue-router'
import type * as Vue from 'vue'
import type { MakeRouteMatch, UseNavigateResult } from '@tanstack/router-core'

const rootRoute = createRootRoute()

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
})

const invoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'invoices',
})

const invoicesIndexRoute = createRoute({
  getParentRoute: () => invoicesRoute,
  path: '/',
})

const invoiceRoute = createRoute({
  getParentRoute: () => invoicesRoute,
  path: '$invoiceId',
  validateSearch: () => ({ page: 0 }),
  beforeLoad: () => ({ beforeLoadContext: 0 }),
  loaderDeps: () => ({ dep: 0 }),
  loader: () => ({ data: 0 }),
})

const routeTree = rootRoute.addChildren([
  invoicesRoute.addChildren([invoicesIndexRoute, invoiceRoute]),
  indexRoute,
])

const defaultRouter = createRouter({
  routeTree,
})

type DefaultRouter = typeof defaultRouter

type ExtractDefaultFrom<T> =
  T extends UseNavigateResult<infer DefaultFrom> ? DefaultFrom : never

describe('getRouteApi', () => {
  const invoiceRouteApi = getRouteApi<'/invoices/$invoiceId', DefaultRouter>(
    '/invoices/$invoiceId',
  )
  describe('useNavigate', () => {
    test('has a static `from`', () => {
      const navigate = invoiceRouteApi.useNavigate()
      navigate
      expectTypeOf<
        ExtractDefaultFrom<typeof navigate>
      >().toEqualTypeOf<'/invoices/$invoiceId'>()
    })
  })
  test('useParams', () => {
    expectTypeOf(invoiceRouteApi.useParams<DefaultRouter>()).toEqualTypeOf<
      Vue.Ref<{
        invoiceId: string
      }>
    >()

    expectTypeOf(
      invoiceRouteApi.useParams<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<Vue.Ref<{ invoiceId: string } | undefined>>()
  })
  test('useContext', () => {
    expectTypeOf(
      invoiceRouteApi.useRouteContext<DefaultRouter>(),
    ).toEqualTypeOf<
      Vue.Ref<{
        beforeLoadContext: number
      }>
    >()
  })
  test('useSearch', () => {
    expectTypeOf(invoiceRouteApi.useSearch<DefaultRouter>()).toEqualTypeOf<
      Vue.Ref<{
        page: number
      }>
    >()

    expectTypeOf(
      invoiceRouteApi.useSearch<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<Vue.Ref<{ page: number } | undefined>>()
  })
  test('useLoaderData', () => {
    expectTypeOf(invoiceRouteApi.useLoaderData<DefaultRouter>()).toEqualTypeOf<
      Vue.Ref<{
        data: number
      }>
    >()
  })
  test('useLoaderDeps', () => {
    expectTypeOf(invoiceRouteApi.useLoaderDeps<DefaultRouter>()).toEqualTypeOf<
      Vue.Ref<{
        dep: number
      }>
    >()
  })
  test('useMatch', () => {
    expectTypeOf(invoiceRouteApi.useMatch<DefaultRouter>()).toEqualTypeOf<
      Vue.Ref<MakeRouteMatch<typeof routeTree, '/invoices/$invoiceId'>>
    >()

    expectTypeOf(
      invoiceRouteApi.useMatch<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<
      Vue.Ref<
        MakeRouteMatch<typeof routeTree, '/invoices/$invoiceId'> | undefined
      >
    >()
  })
})

describe('createRoute', () => {
  describe('useNavigate', () => {
    test('has a static `from`', () => {
      const navigate = invoiceRoute.useNavigate()
      expectTypeOf<
        ExtractDefaultFrom<typeof navigate>
      >().toEqualTypeOf<'/invoices/$invoiceId'>()
    })
  })
})

describe('root routes and classes', () => {
  const typedRootRoute = createRootRoute({
    validateSearch: () => ({ rootPage: 1 }),
    beforeLoad: () => ({ rootAuth: true }),
    loaderDeps: ({ search }) => ({ rootDep: search.rootPage }),
    loader: () => ({ rootData: 'ok' }),
  })

  const childRoute = createRoute({
    getParentRoute: () => typedRootRoute,
    path: 'items',
  })

  const typedRouteTree = typedRootRoute.addChildren([childRoute])

  const _typedRouter = createRouter({
    routeTree: typedRouteTree,
  })

  type TypedRouter = typeof _typedRouter

  test('createRootRoute has typed hooks and a typed Link', () => {
    expectTypeOf(typedRootRoute.useMatch<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<MakeRouteMatch<typeof typedRouteTree, '__root__'>>
    >()
    expectTypeOf(typedRootRoute.useRouteContext<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<{ rootAuth: boolean }>
    >()
    expectTypeOf(typedRootRoute.useSearch<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<{ rootPage: number }>
    >()
    expectTypeOf(typedRootRoute.useParams<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<{}>
    >()
    expectTypeOf(typedRootRoute.useLoaderDeps<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<{ rootDep: number }>
    >()
    expectTypeOf(typedRootRoute.useLoaderData<TypedRouter>()).toEqualTypeOf<
      Vue.Ref<{ rootData: string }>
    >()
    expectTypeOf<
      ExtractDefaultFrom<ReturnType<typeof typedRootRoute.useNavigate>>
    >().toEqualTypeOf<'/'>()
    expectTypeOf(typedRootRoute.Link.defaultFrom).toEqualTypeOf<'/'>()
  })

  test('the deprecated classes have the same types', () => {
    const legacyRoot = new RootRoute({
      loader: () => ({ legacyRoot: 1 }),
    })
    const legacyChild = new Route({
      getParentRoute: () => legacyRoot,
      path: 'legacy/$id',
      loader: () => ({ legacyChild: 'a' }),
    })
    const legacyTree = legacyRoot.addChildren([legacyChild])
    const _legacyRouter = createRouter({ routeTree: legacyTree })
    type LegacyRouter = typeof _legacyRouter

    const legacyApi = new RouteApi<'/legacy/$id', LegacyRouter>({
      id: '/legacy/$id',
    })

    expectTypeOf(legacyRoot.useLoaderData<LegacyRouter>()).toEqualTypeOf<
      Vue.Ref<{ legacyRoot: number }>
    >()
    expectTypeOf(legacyRoot.Link.defaultFrom).toEqualTypeOf<'/'>()
    expectTypeOf(legacyChild.useLoaderData<LegacyRouter>()).toEqualTypeOf<
      Vue.Ref<{ legacyChild: string }>
    >()
    expectTypeOf(legacyChild.Link.defaultFrom).toEqualTypeOf<'/legacy/$id'>()
    expectTypeOf(legacyApi.useLoaderData<LegacyRouter>()).toEqualTypeOf<
      Vue.Ref<{ legacyChild: string }>
    >()
    expectTypeOf(legacyApi.Link.defaultFrom).toEqualTypeOf<'/legacy/$id'>()
  })
})
