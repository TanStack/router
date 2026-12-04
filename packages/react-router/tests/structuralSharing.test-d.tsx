import { describe, expectTypeOf, test } from 'vitest'
import {
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
  useSearch,
} from '../src'
import type {
  AnyRouter,
  JSONValidationError,
  ParsedLocation,
  RouterState,
  ThrowConstraint,
  ThrowOrOptional,
  UseLoaderDataResult,
  UseParamsResult,
  UseSearchResult,
} from '@tanstack/router-core'
import type { StructuralSharingOption } from '../src/structuralSharing'
import type { UseLoaderDataOptions } from '../src/useLoaderData'
import type {
  UseLocationBaseOptions,
  UseLocationResult,
} from '../src/useLocation'
import type { UseMatchesBaseOptions, UseMatchesResult } from '../src/Matches'
import type { UseParamsOptions } from '../src/useParams'
import type { UseSearchOptions } from '../src/useSearch'

type JsonValue =
  | string
  | number
  | boolean
  | null
  | Array<JsonValue>
  | { [key: string]: JsonValue }

const rootRoute = createRootRoute()

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
})

const itemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/items/$itemId',
  validateSearch: (search): { page?: number; filter?: string } => ({
    page: typeof search.page === 'number' ? search.page : undefined,
    filter: typeof search.filter === 'string' ? search.filter : undefined,
  }),
  loader: () => ({
    title: 'Item',
    createdAt: new Date(),
    meta: { nested: [1, 2] as readonly [number, number] },
    payload: { ok: true } as JsonValue,
    raw: 'opaque' as unknown,
    dynamic: {} as any,
    callback: () => 'hi',
  }),
})

const routeTree = rootRoute.addChildren([indexRoute, itemRoute])

const routerDefaultOff = createRouter({
  routeTree,
  defaultStructuralSharing: false,
})

const routerDefaultOn = createRouter({
  routeTree,
  defaultStructuralSharing: true,
})

type RouterOff = typeof routerDefaultOff
type RouterOn = typeof routerDefaultOn

// Bound hook declarations simulate `Register['router']` for a given router
// without augmenting global module types across test files, letting TypeScript
// infer `TSelected` and `TStructuralSharing` from call-site options.
type BoundUseLocation<TRouter extends AnyRouter> = <
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: UseLocationBaseOptions<TRouter, TSelected, TStructuralSharing> &
    StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => UseLocationResult<TRouter, TSelected>

type BoundUseMatches<TRouter extends AnyRouter> = <
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: UseMatchesBaseOptions<TRouter, TSelected, TStructuralSharing> &
    StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => UseMatchesResult<TRouter, TSelected>

type BoundUseLoaderData<TRouter extends AnyRouter> = <
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: UseLoaderDataOptions<
    TRouter,
    TFrom,
    TStrict,
    TSelected,
    TStructuralSharing
  >,
) => UseLoaderDataResult<TRouter, TFrom, TStrict, TSelected>

type BoundUseSearch<TRouter extends AnyRouter> = <
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: UseSearchOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    TSelected,
    TStructuralSharing
  >,
) => ThrowOrOptional<
  UseSearchResult<TRouter, TFrom, TStrict, TSelected>,
  TThrow
>

type BoundUseParams<TRouter extends AnyRouter> = <
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: UseParamsOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    TSelected,
    TStructuralSharing
  >,
) => ThrowOrOptional<
  UseParamsResult<TRouter, TFrom, TStrict, TSelected>,
  TThrow
>

declare const useLocationOn: BoundUseLocation<RouterOn>
declare const useLocationOff: BoundUseLocation<RouterOff>
declare const useMatchesOn: BoundUseMatches<RouterOn>
declare const useLoaderDataOn: BoundUseLoaderData<RouterOn>
declare const useLoaderDataOff: BoundUseLoaderData<RouterOff>
declare const useSearchOn: BoundUseSearch<RouterOn>
declare const useParamsOn: BoundUseParams<RouterOn>
declare const useParamsOff: BoundUseParams<RouterOff>

describe('structuralSharing across TanStack Router hooks', () => {
  test('useRouterState with defaultStructuralSharing: true and false', () => {
    void (() => {
      const status = useRouterState({
        router: routerDefaultOn,
        select: (s) => s.status,
      })
      expectTypeOf(status).toEqualTypeOf<'pending' | 'idle'>()

      const location = useRouterState({
        router: routerDefaultOn,
        select: (s) => s.location,
      })
      expectTypeOf(location).toEqualTypeOf<
        RouterState<RouterOn['routeTree']>['location']
      >()

      const summary = useRouterState({
        router: routerDefaultOn,
        select: (s) => ({
          status: s.status,
          pathname: s.location.pathname,
          isLoading: s.isLoading,
        }),
      })
      expectTypeOf(summary).toEqualTypeOf<{
        status: 'pending' | 'idle'
        pathname: string
        isLoading: boolean
      }>()

      const empty = useRouterState({
        router: routerDefaultOn,
        select: () => ({}),
      })
      expectTypeOf(empty).toEqualTypeOf<{}>()

      // Escape hatch allows non-JSON selections when defaultStructuralSharing: true
      const withDate = useRouterState({
        router: routerDefaultOn,
        select: () => ({ at: new Date() }),
        structuralSharing: false,
      })
      expectTypeOf(withDate).toEqualTypeOf<{ at: Date }>()

      // defaultStructuralSharing: false allows non-JSON selections by default
      const offDate = useRouterState({
        router: routerDefaultOff,
        select: () => ({ at: new Date(), fn: () => {} }),
      })
      expectTypeOf(offDate).toEqualTypeOf<{ at: Date; fn: () => void }>()

      // Non-JSON selections are rejected when defaultStructuralSharing: true
      useRouterState({
        router: routerDefaultOn,
        // @ts-expect-error structuralSharing must be false for non-JSON Date values
        select: () => ({ at: new Date() }),
      })

      useRouterState({
        router: routerDefaultOn,
        // @ts-expect-error unions containing non-JSON members require structuralSharing: false
        select: (s) => (s.isLoading ? 'loading' : () => {}),
      })

      useRouterState({
        router: routerDefaultOff,
        // @ts-expect-error explicit structuralSharing: true rejects non-JSON selections
        select: () => ({ at: new Date() }),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })
    })
  })

  test('useLocation with defaultStructuralSharing: true and false', () => {
    void (() => {
      const full = useLocationOn({
        select: (l) => l,
      })
      expectTypeOf(full).toEqualTypeOf<
        ParsedLocation<{ page?: number; filter?: string }>
      >()

      const pathAndHash = useLocationOn({
        select: (l) => [l.pathname, l.hash] as const,
      })
      expectTypeOf(pathAndHash).toEqualTypeOf<readonly [string, string]>()

      const escaped = useLocationOn({
        select: (l) => ({ pathname: l.pathname, createdAt: new Date() }),
        structuralSharing: false,
      })
      expectTypeOf(escaped).toEqualTypeOf<{
        pathname: string
        createdAt: Date
      }>()

      useLocationOn({
        // @ts-expect-error Date is not JSON-serializable when structural sharing is enabled
        select: (l) => ({ pathname: l.pathname, createdAt: new Date() }),
      })

      useLocationOff({
        // @ts-expect-error unknown property requires structuralSharing: false
        select: () => ({ unknownValue: 'x' as unknown }),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })
    })
  })

  test('useMatches with defaultStructuralSharing: true and false', () => {
    void (() => {
      const routeIds = useMatchesOn({
        select: (matches) => matches.map((m) => m.routeId),
      })
      expectTypeOf(routeIds).toEqualTypeOf<
        Array<'__root__' | '/' | '/items/$itemId'>
      >()

      const summaries = useMatchesOn({
        select: (matches) =>
          matches.map((m) => ({
            id: m.id,
            pathname: m.pathname,
            status: m.status,
          })),
      })
      expectTypeOf(summaries).toEqualTypeOf<
        Array<{
          id: string
          pathname: string
          status: 'pending' | 'success' | 'error' | 'notFound'
        }>
      >()

      // Selecting raw matches includes AbortController & unknown fields, so escape hatch works
      const rawMatches = useMatchesOn({
        select: (matches) => matches,
        structuralSharing: false,
      })
      expectTypeOf(rawMatches).toMatchTypeOf<Array<{ id: string }>>()

      useMatchesOn({
        // @ts-expect-error raw RouteMatch contains non-JSON fields (AbortController, unknown)
        select: (matches) => matches,
      })
    })
  })

  test('useLoaderData with primitives, recursive JSON, unknown, any, and built-ins', () => {
    void (() => {
      const valid = useLoaderDataOn({
        from: '/items/$itemId',
        select: (d) => ({
          title: d.title,
          nested: d.meta.nested,
          payload: d.payload,
          dynamic: d.dynamic,
        }),
      })
      expectTypeOf(valid).toEqualTypeOf<{
        title: string
        nested: readonly [number, number]
        payload: JsonValue
        dynamic: any
      }>()

      const escapedDate = useLoaderDataOn({
        from: '/items/$itemId',
        select: (d) => ({ createdAt: d.createdAt, raw: d.raw }),
        structuralSharing: false,
      })
      expectTypeOf(escapedDate).toEqualTypeOf<{
        createdAt: Date
        raw: unknown
      }>()

      useLoaderDataOn({
        from: '/items/$itemId',
        // @ts-expect-error Date is rejected when defaultStructuralSharing: true
        select: (d) => d.createdAt,
      })

      useLoaderDataOn({
        from: '/items/$itemId',
        // @ts-expect-error top-level unknown is rejected by ValidateJSON
        select: (d) => d.raw,
      })

      useLoaderDataOn({
        from: '/items/$itemId',
        // @ts-expect-error nested unknown requires structuralSharing: false
        select: (d) => ({ raw: d.raw }),
      })

      useLoaderDataOff({
        from: '/items/$itemId',
        // @ts-expect-error Map is rejected when explicit structuralSharing: true
        select: () => new Map<string, number>(),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })

      useLoaderDataOff({
        from: '/items/$itemId',
        // @ts-expect-error Set is rejected when explicit structuralSharing: true
        select: () => new Set<string>(),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })

      useLoaderDataOff({
        from: '/items/$itemId',
        // @ts-expect-error RegExp is rejected when explicit structuralSharing: true
        select: () => /abc/,
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })

      useLoaderDataOff({
        from: '/items/$itemId',
        // @ts-expect-error Promise is rejected when explicit structuralSharing: true
        select: () => Promise.resolve('ok'),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })

      useLoaderDataOff({
        from: '/items/$itemId',
        // @ts-expect-error top-level unknown is rejected when explicit structuralSharing: true
        select: (d) => d.raw,
        structuralSharing: true,
      })
    })
  })

  test('useSearch and useParams with empty objects, unions, and escape hatches', () => {
    void (() => {
      const rootSearch = useSearchOn({
        from: '/',
        select: (s) => s,
      })
      expectTypeOf(rootSearch).toEqualTypeOf<{}>()

      const rootParams = useParamsOn({
        from: '/',
        select: (p) => p,
      })
      expectTypeOf(rootParams).toEqualTypeOf<{}>()

      const itemSearch = useSearchOn({
        from: '/items/$itemId',
        select: (s) => s,
      })
      expectTypeOf(itemSearch).toEqualTypeOf<{
        page?: number
        filter?: string
      }>()

      const itemId = useParamsOn({
        from: '/items/$itemId',
        select: (p) => p.itemId,
      })
      expectTypeOf(itemId).toEqualTypeOf<string>()

      // No select passed should remain valid when defaultStructuralSharing: true
      const fullSearch = useSearchOn({
        from: '/items/$itemId',
      })
      expectTypeOf(fullSearch).toEqualTypeOf<{
        page?: number
        filter?: string
      }>()

      // Escape hatch for union with invalid member
      const unionEscaped = useSearchOn({
        from: '/items/$itemId',
        select: (s) => (s.page ? new Date() : null),
        structuralSharing: false,
      })
      expectTypeOf(unionEscaped).toEqualTypeOf<Date | null>()

      useSearchOn({
        from: '/items/$itemId',
        // @ts-expect-error Date | null union requires structuralSharing: false
        select: (s) => (s.page ? new Date() : null),
      })

      // Symbols are compared by identity in replaceEqualDeep and allowed with structuralSharing: true
      const statusSymbol = Symbol('status')
      const withSymbol = useParamsOn({
        from: '/items/$itemId',
        select: () => ({ id: Symbol('id'), status: statusSymbol }),
      })
      expectTypeOf(withSymbol).toEqualTypeOf<{
        id: symbol
        status: symbol
      }>()

      const selectedSymbol = useParamsOn({
        from: '/items/$itemId',
        select: () => statusSymbol,
      })
      expectTypeOf(selectedSymbol).toEqualTypeOf<symbol>()

      expectTypeOf(
        useSearch<RouterOn, '/items/$itemId', true, true, typeof statusSymbol>,
      )
        .parameter(0)
        .toHaveProperty('structuralSharing')
        .toEqualTypeOf<boolean | undefined>()

      useParamsOff({
        from: '/items/$itemId',
        // @ts-expect-error function is rejected when structuralSharing: true
        select: () => ({ getId: () => 'id' }),
        // @ts-expect-error structuralSharing cannot be true for non-JSON selections
        structuralSharing: true,
      })
    })
  })

  test('branded object search schemas work across hooks with defaultStructuralSharing: true', () => {
    const $brand = Symbol('brand')
    type BrandedSearch = { page?: number; q?: string } & {
      readonly [$brand]: { readonly BrandedSearch: true }
    }
    type BrandedLoaderData = { item: string } & {
      readonly [$brand]: { readonly BrandedLoaderData: true }
    }

    const brandedRoot = createRootRoute()
    const brandedRoute = createRoute({
      getParentRoute: () => brandedRoot,
      path: '/branded',
      validateSearch: (search): BrandedSearch =>
        ({
          page: typeof search.page === 'number' ? search.page : undefined,
          q: typeof search.q === 'string' ? search.q : undefined,
        }) as BrandedSearch,
      loader: (): BrandedLoaderData => ({ item: 'ok' }) as BrandedLoaderData,
    })
    const brandedRouter = createRouter({
      routeTree: brandedRoot.addChildren([brandedRoute]),
      defaultStructuralSharing: true,
    })

    type BrandedRouter = typeof brandedRouter
    const useBrandedLocation = {} as BoundUseLocation<BrandedRouter>
    const useBrandedSearch = {} as BoundUseSearch<BrandedRouter>
    const useBrandedLoaderData = {} as BoundUseLoaderData<BrandedRouter>

    void (() => {
      const locationFromState = useRouterState({
        router: brandedRouter,
        select: (s) => s.location,
      })
      expectTypeOf(locationFromState).toEqualTypeOf<
        RouterState<BrandedRouter['routeTree']>['location']
      >()

      const location = useBrandedLocation({
        select: (l) => l,
      })
      expectTypeOf(location).toEqualTypeOf<
        RouterState<BrandedRouter['routeTree']>['location']
      >()

      const search = useBrandedSearch({
        from: '/branded',
        select: (s) => s,
      })
      expectTypeOf(search).branded.toEqualTypeOf<BrandedSearch>()

      const loaderData = useBrandedLoaderData({
        from: '/branded',
        select: (d) => d,
      })
      expectTypeOf(loaderData).branded.toEqualTypeOf<BrandedLoaderData>()
    })
  })

  test('StructuralSharingOption does not distribute over unions or collapse never', () => {
    expectTypeOf(
      useSearch<RouterOn, '/items/$itemId', true, true, string | (() => void)>,
    )
      .parameter(0)
      .toHaveProperty('structuralSharing')
      .toEqualTypeOf<false>()

    expectTypeOf(useSearch<RouterOn, '/items/$itemId', true, true, Date | null>)
      .parameter(0)
      .toHaveProperty('structuralSharing')
      .toEqualTypeOf<false>()

    expectTypeOf(
      useSearch<RouterOn, '/items/$itemId', true, true, string | (() => void)>,
    )
      .parameter(0)
      .toHaveProperty('select')
      .toEqualTypeOf<
        | ((state: {
            page?: number
            filter?: string
          }) =>
            | string
            | JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>)
        | undefined
      >()

    expectTypeOf(useSearch<RouterOn, '/items/$itemId', true, true, never>)
      .parameter(0)
      .toHaveProperty('structuralSharing')
      .toEqualTypeOf<boolean | undefined>()
  })
})
