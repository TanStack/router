import { describe, expectTypeOf, test } from 'vitest'
import {
  RootRoute,
  Route,
  RouteApi,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
} from '../src'
import type { Accessor } from 'solid-js'
import type { MakeRouteMatch, UseNavigateResult } from '@tanstack/router-core'
import type { LinkComponentRoute } from '../src/link'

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
      Accessor<{
        invoiceId: string
      }>
    >()

    expectTypeOf(
      invoiceRouteApi.useParams<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<Accessor<{ invoiceId: string } | undefined>>()
  })
  test('useContext', () => {
    expectTypeOf(
      invoiceRouteApi.useRouteContext<DefaultRouter>(),
    ).toEqualTypeOf<
      Accessor<{
        beforeLoadContext: number
      }>
    >()
  })
  test('useSearch', () => {
    expectTypeOf(invoiceRouteApi.useSearch<DefaultRouter>()).toEqualTypeOf<
      Accessor<{
        page: number
      }>
    >()

    expectTypeOf(
      invoiceRouteApi.useSearch<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<Accessor<{ page: number } | undefined>>()
  })
  test('useLoaderData', () => {
    expectTypeOf(invoiceRouteApi.useLoaderData<DefaultRouter>()).toEqualTypeOf<
      Accessor<{
        data: number
      }>
    >()
  })
  test('useLoaderDeps', () => {
    expectTypeOf(invoiceRouteApi.useLoaderDeps<DefaultRouter>()).toEqualTypeOf<
      Accessor<{
        dep: number
      }>
    >()
  })
  test('useMatch', () => {
    expectTypeOf(invoiceRouteApi.useMatch<DefaultRouter>()).toEqualTypeOf<
      Accessor<MakeRouteMatch<typeof routeTree, '/invoices/$invoiceId'>>
    >()

    expectTypeOf(
      invoiceRouteApi.useMatch<DefaultRouter, unknown, false>({
        shouldThrow: false,
      }),
    ).toEqualTypeOf<
      Accessor<
        MakeRouteMatch<typeof routeTree, '/invoices/$invoiceId'> | undefined
      >
    >()
  })
  test('Link', () => {
    const Link = invoiceRouteApi.Link
    expectTypeOf(Link).toEqualTypeOf<
      LinkComponentRoute<'/invoices/$invoiceId'>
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

describe('RootRoute inherited hooks and Link', () => {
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

  test('createRootRoute exposes typed hooks and Link', () => {
    expectTypeOf(typedRootRoute.useMatch<TypedRouter>()).toEqualTypeOf<
      Accessor<MakeRouteMatch<typeof typedRouteTree, '__root__'>>
    >()
    expectTypeOf(typedRootRoute.useRouteContext<TypedRouter>()).toEqualTypeOf<
      Accessor<{ rootAuth: boolean }>
    >()
    expectTypeOf(typedRootRoute.useSearch<TypedRouter>()).toEqualTypeOf<
      Accessor<{ rootPage: number }>
    >()
    expectTypeOf(typedRootRoute.useParams<TypedRouter>()).toEqualTypeOf<
      Accessor<{}>
    >()
    expectTypeOf(typedRootRoute.useLoaderDeps<TypedRouter>()).toEqualTypeOf<
      Accessor<{ rootDep: number }>
    >()
    expectTypeOf(typedRootRoute.useLoaderData<TypedRouter>()).toEqualTypeOf<
      Accessor<{ rootData: string }>
    >()
    expectTypeOf<
      ExtractDefaultFrom<ReturnType<typeof typedRootRoute.useNavigate>>
    >().toEqualTypeOf<'/'>()
    expectTypeOf(typedRootRoute.Link).toEqualTypeOf<LinkComponentRoute<'/'>>()
  })

  test('direct legacy constructors preserve declared hook and Link types', () => {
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
      Accessor<{ legacyRoot: number }>
    >()
    expectTypeOf(legacyRoot.Link).toEqualTypeOf<LinkComponentRoute<'/'>>()
    expectTypeOf(legacyChild.useLoaderData<LegacyRouter>()).toEqualTypeOf<
      Accessor<{ legacyChild: string }>
    >()
    expectTypeOf(legacyChild.Link).toEqualTypeOf<
      LinkComponentRoute<'/legacy/$id'>
    >()
    expectTypeOf(legacyApi.useLoaderData<LegacyRouter>()).toEqualTypeOf<
      Accessor<{ legacyChild: string }>
    >()
    expectTypeOf(legacyApi.Link).toEqualTypeOf<
      LinkComponentRoute<'/legacy/$id'>
    >()
  })

  test('updateLoader updates inferred loaderData', () => {
    const updatedInvoiceRoute = invoiceRoute.updateLoader({
      loader: ({ params, deps, context }) => {
        expectTypeOf(params).toEqualTypeOf<{ invoiceId: string }>()
        expectTypeOf(deps).toEqualTypeOf<{ dep: number }>()
        expectTypeOf(context).toEqualTypeOf<{ beforeLoadContext: number }>()
        return { updated: params.invoiceId }
      },
    })

    expectTypeOf(updatedInvoiceRoute.types.loaderData).toEqualTypeOf<{
      updated: string
    }>()
  })
})
