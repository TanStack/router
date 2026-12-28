import { expectTypeOf, test } from 'vitest'
import {
  createLazyRoute,
  createRootRoute,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  getRouteApi,
  useRouteContext,
} from '@tanstack/react-router'

test('when there is no context', () => {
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

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([invoicesIndexRoute]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useRouteContext<DefaultRouter>)
    .parameter(0)
    .toHaveProperty('from')
    .toEqualTypeOf<'/invoices' | '__root__' | '/invoices/' | '/'>()

  expectTypeOf(useRouteContext<DefaultRouter>)
    .parameter(0)
    .toHaveProperty('strict')
    .toEqualTypeOf<true | undefined>()

  expectTypeOf(useRouteContext<DefaultRouter, '/'>)
    .parameter(0)
    .toHaveProperty('select')
    .parameter(0)
    .toEqualTypeOf<{}>()

  expectTypeOf(useRouteContext<DefaultRouter, '/'>)
    .parameter(0)
    .toHaveProperty('select')
    .returns.toEqualTypeOf<unknown>()

  expectTypeOf(useRouteContext<DefaultRouter, '/'>).returns.toEqualTypeOf<{}>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/', false>({
      strict: false,
    }),
  ).toEqualTypeOf<{}>()
})

test('when there is the root context', () => {
  interface Context {
    userId: string
  }

  const rootRoute = createRootRouteWithContext<Context>()()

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
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([invoicesIndexRoute, invoiceRoute]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
    context: { userId: 'userId' },
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useRouteContext<DefaultRouter, '/'>).returns.toEqualTypeOf<{
    userId: string
  }>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices/$invoiceId'>,
  ).returns.toEqualTypeOf<{ userId: string }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices/$invoiceId'>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<((search: { userId: string }) => unknown) | undefined>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', false>,
  ).returns.toEqualTypeOf<{ userId?: string }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices', false>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<((search: { userId?: string }) => unknown) | undefined>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', false, number>,
  ).returns.toEqualTypeOf<number>()
})

test('when there are multiple contexts', () => {
  interface Context {
    userId: string
  }

  const rootRoute = createRootRouteWithContext<Context>()()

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
  })

  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'posts',
  })

  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$postId',
    beforeLoad: () => ({ username: 'username' }),
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([
      invoicesIndexRoute,
      invoiceRoute,
      postsRoute.addChildren([postRoute]),
    ]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
    context: { userId: 'userId' },
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useRouteContext<DefaultRouter, '/'>).returns.toEqualTypeOf<{
    userId: string
  }>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices/$invoiceId'>,
  ).returns.toEqualTypeOf<{ userId: string }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices/$invoiceId'>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<((search: { userId: string }) => unknown) | undefined>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', false>,
  ).returns.toEqualTypeOf<{ userId?: string; username?: string }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices', false>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<
      ((search: { userId?: string; username?: string }) => unknown) | undefined
    >()
})

test('when there are overlapping contexts', () => {
  interface Context {
    userId: string
  }

  const rootRoute = createRootRouteWithContext<Context>()()

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'invoices',
    validateSearch: () => ({ page: 0 }),
  })

  const invoicesIndexRoute = createRoute({
    getParentRoute: () => invoicesRoute,
    path: '/',
  })

  const invoiceRoute = createRoute({
    getParentRoute: () => invoicesRoute,
    path: '$invoiceId',
    beforeLoad: () => ({ username: 'username2' }) as const,
  })

  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'posts',
  })

  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$postId',
    beforeLoad: () => ({ username: 'username1' }) as const,
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([
      invoicesIndexRoute,
      invoiceRoute,
      postsRoute.addChildren([postRoute]),
    ]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
    context: { userId: 'userId' },
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useRouteContext<DefaultRouter, '/'>).returns.toEqualTypeOf<{
    userId: string
  }>

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices/$invoiceId'>,
  ).returns.toEqualTypeOf<{
    userId: string
    readonly username: 'username2'
  }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices/$invoiceId'>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<
      | ((search: {
          userId: string
          readonly username: 'username2'
        }) => unknown)
      | undefined
    >()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', false>,
  ).returns.toEqualTypeOf<{
    userId?: string
    username?: 'username1' | 'username2'
  }>()

  expectTypeOf(useRouteContext<DefaultRouter, '/invoices', false>)
    .parameter(0)
    .toHaveProperty('select')
    .toEqualTypeOf<
      | ((search: {
          userId?: string
          username?: 'username2' | 'username1'
        }) => unknown)
      | undefined
    >()
})

test('structuralSharing option and ValidateSelected', () => {
  interface Client {
    getValue: () => string
  }

  interface Context {
    userId: string
    client: Client
    fn: () => void
  }

  const rootRoute = createRootRouteWithContext<Context>()()

  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'invoices',
    beforeLoad: () => ({ label: 'invoices' }),
  })

  const routeTree = rootRoute.addChildren([invoicesRoute])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
    context: {
      userId: '123',
      client: { getValue: () => 'ok' },
      fn: () => {},
    },
  })

  // eslint-disable-next-line unused-imports/no-unused-vars
  const routerWithStructuralSharing = createRouter({
    routeTree,
    context: {
      userId: '123',
      client: { getValue: () => 'ok' },
      fn: () => {},
    },
    defaultStructuralSharing: true,
  })

  type DefaultRouter = typeof defaultRouter
  type RouterWithStructuralSharing = typeof routerWithStructuralSharing

  // Default router (defaultStructuralSharing: false)
  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', true, { id: string }>,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', true, { func: () => void }>,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('select')
    .exclude<undefined>()
    .returns.toEqualTypeOf<{ func: () => void }>()

  expectTypeOf(
    useRouteContext<DefaultRouter, '/invoices', true, { func: () => void }>,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false | undefined>()

  expectTypeOf(
    useRouteContext<
      DefaultRouter,
      '/invoices',
      true,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('select')
    .exclude<undefined>()
    .returns.toEqualTypeOf<{ func: 'Function is not serializable' }>()

  expectTypeOf(
    useRouteContext<
      DefaultRouter,
      '/invoices',
      true,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false | undefined>()

  // Router with defaultStructuralSharing: true
  expectTypeOf(
    useRouteContext<
      RouterWithStructuralSharing,
      '/invoices',
      true,
      { id: string }
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    useRouteContext<
      RouterWithStructuralSharing,
      '/invoices',
      true,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('select')
    .exclude<undefined>()
    .returns.toEqualTypeOf<{ func: 'Function is not serializable' }>()

  expectTypeOf(
    useRouteContext<
      RouterWithStructuralSharing,
      '/invoices',
      true,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  expectTypeOf(
    useRouteContext<
      RouterWithStructuralSharing,
      '/invoices',
      true,
      { func: () => void },
      false
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('select')
    .exclude<undefined>()
    .returns.toEqualTypeOf<{ func: () => void }>()

  expectTypeOf(
    useRouteContext<
      RouterWithStructuralSharing,
      '/invoices',
      true,
      { func: () => void },
      false
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  // Unselected useRouteContext with non-JSON context properties under defaultStructuralSharing: true
  expectTypeOf(useRouteContext<RouterWithStructuralSharing, '/invoices'>)
    .parameter(0)
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    useRouteContext<RouterWithStructuralSharing, '/invoices'>,
  ).returns.toEqualTypeOf<{
    userId: string
    client: Client
    fn: () => void
    label: string
  }>()

  // Route, RootRoute, RouteApi, and LazyRoute wrappers
  const routeApi = getRouteApi<'/invoices', DefaultRouter>('/invoices')
  const lazyRoute = createLazyRoute('/invoices')({})

  expectTypeOf(invoicesRoute.useRouteContext<DefaultRouter, { id: string }>)
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  expectTypeOf(
    invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('select')
    .exclude<undefined>()
    .returns.toEqualTypeOf<{ func: 'Function is not serializable' }>()

  expectTypeOf(rootRoute.useRouteContext<DefaultRouter, { id: string }>)
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    rootRoute.useRouteContext<
      RouterWithStructuralSharing,
      { func: () => void },
      false
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  expectTypeOf(routeApi.useRouteContext<DefaultRouter, { id: string }>)
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    routeApi.useRouteContext<
      RouterWithStructuralSharing,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  expectTypeOf(lazyRoute.useRouteContext<DefaultRouter, { id: string }>)
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<boolean | undefined>()

  expectTypeOf(
    lazyRoute.useRouteContext<
      RouterWithStructuralSharing,
      { func: () => void },
      true
    >,
  )
    .parameter(0)
    .exclude<undefined>()
    .toHaveProperty('structuralSharing')
    .toEqualTypeOf<false>()

  // Call-site inference checks (not executed at runtime)
  // eslint-disable-next-line unused-imports/no-unused-vars
  function useCallSiteChecks() {
    // Unselected calls with non-JSON context properties
    useRouteContext<RouterWithStructuralSharing, '/invoices'>({
      from: '/invoices',
    })
    useRouteContext<RouterWithStructuralSharing, '/invoices'>({
      from: '/invoices',
      structuralSharing: false,
    })
    invoicesRoute.useRouteContext<RouterWithStructuralSharing>()
    invoicesRoute.useRouteContext<RouterWithStructuralSharing>({
      structuralSharing: false,
    })
    routeApi.useRouteContext<RouterWithStructuralSharing>({
      structuralSharing: false,
    })
    lazyRoute.useRouteContext<RouterWithStructuralSharing>({
      structuralSharing: false,
    })

    // JSON-compatible select under defaultStructuralSharing: false and true
    const jsonDefault = useRouteContext<
      DefaultRouter,
      '/invoices',
      true,
      { id: string },
      true
    >({
      from: '/invoices',
      select: (context) => ({ id: context.userId }),
      structuralSharing: true,
    })
    expectTypeOf(jsonDefault).toEqualTypeOf<{ id: string }>()

    const jsonEnabled = invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { id: string }
    >({
      select: (context) => ({ id: context.userId }),
    })
    expectTypeOf(jsonEnabled).toEqualTypeOf<{ id: string }>()

    // Non-JSON select allowed with defaultStructuralSharing: false or explicit structuralSharing: false
    const fnDefault = invoicesRoute.useRouteContext<
      DefaultRouter,
      { client: Client }
    >({
      select: (context) => ({ client: context.client }),
    })
    expectTypeOf(fnDefault).toEqualTypeOf<{ client: Client }>()

    const fnOptOut = invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { client: Client },
      false
    >({
      select: (context) => ({ client: context.client }),
      structuralSharing: false,
    })
    expectTypeOf(fnOptOut).toEqualTypeOf<{ client: Client }>()

    // Non-JSON select rejected when structuralSharing: true or defaultStructuralSharing: true without opt-out
    invoicesRoute.useRouteContext<DefaultRouter, { client: Client }, true>({
      // @ts-expect-error non-JSON select is rejected when structuralSharing is true
      select: (context) => ({ client: context.client }),
      // @ts-expect-error structuralSharing cannot be true for non-JSON select
      structuralSharing: true,
    })

    invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { client: Client }
    >({
      // @ts-expect-error non-JSON select is rejected when defaultStructuralSharing is true
      select: (context) => ({ client: context.client }),
    })

    invoicesRoute.useRouteContext<
      RouterWithStructuralSharing,
      { client: Client }
    >(
      // @ts-expect-error structuralSharing: false is required when TSelected is non-JSON and defaultStructuralSharing is true
      {},
    )
  }
})
