import * as Vue from 'vue'
import { deepEqual, resolvePath, trimPathRight } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useSelector } from '@tanstack/vue-store'
import { CatchBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import { useTransitionerSetup } from './Transitioner'
import { routeIdContext } from './matchContext'
import { Match } from './Match'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import type {
  AnyRoute,
  AnyRouter,
  DeepPartial,
  ErrorComponentProps,
  MakeOptionalPathParams,
  MakeOptionalSearchParams,
  MakeRouteMatchUnion,
  MaskOptions,
  MatchRouteOptions,
  ParsedLocation,
  RegisteredRouter,
  ResolveRoute,
  ToSubOptionsProps,
} from '@tanstack/router-core'

// Define a type for the error component function
type ErrorRouteComponentType = (props: ErrorComponentProps) => Vue.VNode

declare module '@tanstack/router-core' {
  export interface RouteMatchExtensions {
    meta?: Array<Vue.ComponentOptions['meta'] | undefined>
    links?: Array<Vue.ComponentOptions['link'] | undefined>
    scripts?: Array<Vue.ComponentOptions['script'] | undefined>
    headScripts?: Array<Vue.ComponentOptions['script'] | undefined>
  }
}

export const Matches = Vue.defineComponent({
  name: 'Matches',
  setup() {
    const router = useRouter()
    useTransitionerSetup()

    return () => {
      const pendingElement = router.options.defaultPendingComponent
        ? process.env.NODE_ENV !== 'production'
          ? renderInNonRouteComponentContext(
              router.options.defaultPendingComponent,
              undefined,
              'pendingComponent',
            )
          : Vue.h(router.options.defaultPendingComponent)
        : null

      // Do not render a root Suspense during SSR or hydrating from SSR
      const inner =
        (isServer ?? router.isServer) ||
        (typeof document !== 'undefined' && router.ssr)
          ? Vue.h(MatchesInner)
          : Vue.h(
              Vue.Suspense,
              { fallback: pendingElement },
              {
                default: () => Vue.h(MatchesInner),
              },
            )

      return router.options.InnerWrap
        ? Vue.h(router.options.InnerWrap, null, { default: () => inner })
        : inner
    }
  },
})

// Create a simple error component function that matches ErrorRouteComponent
const errorComponentFn: ErrorRouteComponentType = (
  props: ErrorComponentProps,
) => {
  return Vue.h('div', { class: 'error' }, [
    Vue.h('h1', null, 'Error'),
    Vue.h(
      'p',
      null,
      (props.error as { message?: string } | null)?.message ||
        String(props.error),
    ),
    Vue.h('button', { onClick: props.reset }, 'Try Again'),
  ])
}

const MatchesInner = Vue.defineComponent({
  name: 'MatchesInner',
  setup() {
    const router = useRouter()

    const matches = useSelector(router.stores.matches)
    const routeId = Vue.computed(() => matches.value[0]?.routeId)

    return () => {
      // Generate a placeholder element if routeId.value is not present
      const childElement = routeId.value
        ? Vue.h(Match, { routeId: routeId.value })
        : Vue.h('div')

      // If disableGlobalCatchBoundary is true, don't wrap in CatchBoundary
      if (router.options.disableGlobalCatchBoundary) {
        return childElement
      }

      return Vue.h(CatchBoundary, {
        getResetKey: () => matches.value,
        errorComponent: errorComponentFn,
        onCatch:
          process.env.NODE_ENV !== 'production'
            ? (error: unknown) => {
                console.warn(
                  `Warning: The following error wasn't caught by any route! At the very least, consider setting an 'errorComponent' in your RootRoute!`,
                )
                console.warn('Warning:', error)
              }
            : undefined,
        children: childElement,
      })
    }
  },
})

export type UseMatchRouteOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '',
> = ToSubOptionsProps<TRouter, TFrom, TTo> &
  DeepPartial<MakeOptionalSearchParams<TRouter, TFrom, TTo>> &
  DeepPartial<MakeOptionalPathParams<TRouter, TFrom, TTo>> &
  MaskOptions<TRouter, TMaskFrom, TMaskTo> &
  MatchRouteOptions

type RouterSnap = readonly [
  status: string,
  location: ParsedLocation,
  resolvedLocation: ParsedLocation | undefined,
  routes: object,
  trailingSlash: string | undefined,
]

interface RouterSnapStore {
  ref: Vue.ShallowRef<RouterSnap>
  subscribe: (scope: Vue.EffectScope) => void
  isStale: () => boolean
}

const routerSnapStores = new WeakMap<object, RouterSnapStore>()

function hasRouteSearchMiddlewares(route: AnyRoute | undefined): boolean {
  const opts = route?.options
  return !!(
    opts &&
    ('search' in opts
      ? opts.search?.middlewares?.length
      : opts.preSearchFilters?.length || opts.postSearchFilters?.length)
  )
}

function branchHasSearchMiddlewares(
  router: AnyRouter,
  from: string | undefined,
  to: string | undefined,
): boolean {
  if (!to) {
    return false
  }
  const nextTo = resolvePath(
    from || '',
    to,
    router.options.trailingSlash,
    router.resolvePathCache,
  )
  let route = router.routesByPath[trimPathRight(nextTo)] as AnyRoute | undefined
  let checkNotFound = false
  if (!route) {
    if (nextTo.includes('$')) {
      return false
    }
    const [matched, rawParams, foundRoute] = router.getMatchedRoutes(nextTo)
    route = matched[matched.length - 1]
    checkNotFound =
      !foundRoute || (foundRoute.path !== '/' && !!rawParams['**'])
  }
  for (let r: AnyRoute | undefined = route; r; r = r.parentRoute) {
    if (hasRouteSearchMiddlewares(r)) {
      return true
    }
  }
  return (
    checkNotFound && hasRouteSearchMiddlewares(router.options.notFoundRoute)
  )
}

function getRouterSnapStore(router: AnyRouter): RouterSnapStore {
  let entry = routerSnapStores.get(router.stores)
  if (!entry) {
    const { status, location, resolvedLocation } = router.stores
    const read = (): RouterSnap => [
      status.get(),
      location.get(),
      resolvedLocation.get(),
      router.routesById,
      router.options.trailingSlash,
    ]
    let published = read()
    const ref = Vue.shallowRef(published)
    const scopes = new WeakSet<object>()
    let count = 0
    let syncing = false
    let unsubs: Array<() => void> | undefined

    const sync = () => {
      if (syncing) {
        return
      }
      syncing = true
      try {
        while (count > 0) {
          const next = read()
          if (next.every((v, i) => published[i] === v)) {
            break
          }
          published = next
          ref.value = next
        }
      } finally {
        syncing = false
      }
    }

    entry = {
      ref,
      isStale: () => syncing && !read().every((v, i) => published[i] === v),
      subscribe(scope) {
        if (!scopes.has(scope)) {
          scope.run(() => {
            scopes.add(scope)
            const first = count++ === 0
            if (first) {
              unsubs = [
                status.subscribe(sync).unsubscribe,
                location.subscribe(sync).unsubscribe,
                resolvedLocation.subscribe(sync).unsubscribe,
              ]
            }
            Vue.onScopeDispose(() => {
              if (--count === 0) {
                unsubs?.forEach((u) => u())
                unsubs = undefined
              }
            })
            if (first) {
              sync()
            }
          })
        }
      },
    }
    routerSnapStores.set(router.stores, entry)
  }
  return entry
}

function readonlyRef<T>(get: () => T): Vue.Ref<T> {
  return {
    __v_isRef: true,
    __v_isReadonly: true,
    get value() {
      return get()
    },
  } as any
}

function runMatchRoute(router: AnyRouter, opts: any) {
  const { pending, caseSensitive, fuzzy, includeSearch, ...rest } = opts
  return router.matchRoute(rest, {
    pending,
    caseSensitive,
    fuzzy,
    includeSearch,
  })
}

export function useMatchRoute<TRouter extends AnyRouter = RegisteredRouter>() {
  const router = useRouter()

  if (isServer ?? router.isServer) {
    return <
      const TFrom extends string = string,
      const TTo extends string | undefined = undefined,
      const TMaskFrom extends string = TFrom,
      const TMaskTo extends string = '',
    >(
      opts: UseMatchRouteOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
    ): Vue.Ref<
      false | ResolveRoute<TRouter, TFrom, TTo>['types']['allParams']
    > => Vue.toRef(() => runMatchRoute(router, opts)) as any
  }

  const hookScope: Vue.EffectScope | undefined =
    Vue.getCurrentScope() ?? (Vue.getCurrentInstance() as any)?.scope
  const snapStore = getRouterSnapStore(router)

  return <
    const TFrom extends string = string,
    const TTo extends string | undefined = undefined,
    const TMaskFrom extends string = TFrom,
    const TMaskTo extends string = '',
  >(
    opts: UseMatchRouteOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  ): Vue.Ref<
    false | ResolveRoute<TRouter, TFrom, TTo>['types']['allParams']
  > => {
    const activeScope = Vue.getCurrentScope()
    if (activeScope?.active) {
      snapStore.subscribe(activeScope)
      let disposed: Vue.ShallowRef<boolean> | undefined
      if (hookScope && hookScope !== activeScope && hookScope.active) {
        snapStore.subscribe(hookScope)
        disposed = Vue.shallowRef(false)
        Vue.onScopeDispose(() => {
          disposed!.value = true
        })
      }
      let prevBase: ParsedLocation | undefined
      let prevLive: ParsedLocation | undefined
      let prevRoutes: object | undefined
      let prevTrailingSlash: string | undefined
      let prevDynamic = false
      let prevPending = false
      let effectiveVer = 0

      const effective = Vue.computed(() => {
        const [status, location, resolvedLocation, routes, trailingSlash] =
          snapStore.ref.value
        if (!activeScope.active) {
          return ++effectiveVer
        }
        const pending = opts.pending
        const isPending = status === 'pending'
        if (pending && !isPending) {
          prevBase = undefined
          return 0
        }
        const includeSearch = opts.includeSearch ?? true
        const dynamic =
          !opts.to ||
          (includeSearch &&
            (opts.search === true ||
              typeof opts.search === 'function' ||
              branchHasSearchMiddlewares(
                router,
                opts.from,
                opts.to as string | undefined,
              )))
        const base =
          pending || (pending === undefined && !isPending)
            ? location
            : resolvedLocation || location
        const live = dynamic ? location : base
        const pendingFlag = dynamic && isPending
        if (
          prevRoutes === routes &&
          prevTrailingSlash === trailingSlash &&
          prevDynamic === dynamic &&
          prevPending === pendingFlag &&
          (prevBase === base ||
            (!!prevBase &&
              prevBase.pathname === base.pathname &&
              (!includeSearch || prevBase.search === base.search))) &&
          (!dynamic || prevLive === live)
        ) {
          return effectiveVer
        }
        prevBase = base
        prevLive = live
        prevRoutes = routes
        prevTrailingSlash = trailingSlash
        prevDynamic = dynamic
        prevPending = pendingFlag
        return ++effectiveVer
      })

      let prevResult: any
      const stabilize = (next: any) =>
        prevResult !== undefined && deepEqual(prevResult, next, false, true)
          ? prevResult
          : (prevResult = next)
      const computed = Vue.computed(() => {
        const ver = effective.value
        if (!activeScope.active) {
          return stabilize(runMatchRoute(router, opts))
        }
        return stabilize(ver ? runMatchRoute(router, opts) : false)
      })

      return readonlyRef(() => {
        if (
          (!disposed || !disposed.value) &&
          activeScope.active &&
          !snapStore.isStale()
        ) {
          return computed.value
        }
        if (activeScope.active || hookScope?.active) {
          snapStore.ref.value
        }
        return stabilize(runMatchRoute(router, opts))
      })
    }

    if (hookScope?.active) {
      snapStore.subscribe(hookScope)
    }
    return readonlyRef(() => {
      if (hookScope?.active) {
        snapStore.ref.value
      }
      return runMatchRoute(router, opts)
    })
  }
}

export type MakeMatchRouteOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '',
> = UseMatchRouteOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
  // If a function is passed as a child, it will be given the `isActive` boolean to aid in further styling on the element it returns
  children?:
    | ((
        params?: ResolveRoute<TRouter, TFrom, TTo>['types']['allParams'],
      ) => Vue.VNode)
    | Vue.VNode
}

// Create a type for the MatchRoute component that includes the generics
export interface MatchRouteComponentType {
  <
    TRouter extends AnyRouter = RegisteredRouter,
    TFrom extends string = string,
    TTo extends string | undefined = undefined,
  >(
    props: MakeMatchRouteOptions<TRouter, TFrom, TTo>,
  ): Vue.VNode
  new (): {
    $props: {
      from?: string
      to?: string
      params?: any
      search?: any
      unsafeRelative?: 'path'
      fuzzy?: boolean
      caseSensitive?: boolean
      includeSearch?: boolean
      pending?: boolean
    }
  }
}

const optionalBooleanProp = {
  type: Boolean,
  default: undefined,
} as const

export const MatchRoute = Vue.defineComponent({
  name: 'MatchRoute',
  props: {
    // Define props to match MakeMatchRouteOptions
    from: String,
    to: String,
    params: null as any,
    search: null as any,
    unsafeRelative: String,
    fuzzy: Boolean,
    caseSensitive: Boolean,
    includeSearch: optionalBooleanProp,
    pending: optionalBooleanProp,
  },
  setup(props, { slots }) {
    const params = useMatchRoute()(props as any)

    return () => {
      const match = params.value as boolean

      // Create a component that renders the slot in a reactive manner
      if (!match || !slots.default) {
        return null
      }

      // For function slots, pass the params
      if (typeof slots.default === 'function') {
        // Use h to create a wrapper component that will call the slot function
        return Vue.h(Vue.Fragment, null, slots.default(match))
      }

      // For normal slots, just render them
      return Vue.h(Vue.Fragment, null, slots.default)
    }
  },
}) as unknown as MatchRouteComponentType

export interface UseMatchesBaseOptions<TRouter extends AnyRouter, TSelected> {
  select?: (matches: Array<MakeRouteMatchUnion<TRouter>>) => TSelected
}

export type UseMatchesResult<
  TRouter extends AnyRouter,
  TSelected,
> = unknown extends TSelected ? Array<MakeRouteMatchUnion<TRouter>> : TSelected

export function useMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
>(
  opts?: UseMatchesBaseOptions<TRouter, TSelected>,
): Vue.Ref<UseMatchesResult<TRouter, TSelected>> {
  const router = useRouter<TRouter>()
  return useSelector(router.stores.matches, (matches) => {
    return opts?.select
      ? opts.select(matches as Array<MakeRouteMatchUnion<TRouter>>)
      : (matches as any)
  })
}

export function useParentMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
>(
  opts?: UseMatchesBaseOptions<TRouter, TSelected>,
): Vue.Ref<UseMatchesResult<TRouter, TSelected>> {
  const contextRouteId = Vue.inject(routeIdContext)

  return useMatches({
    select: (matches: Array<MakeRouteMatchUnion<TRouter>>) => {
      matches = matches.slice(
        0,
        matches.findIndex((d) => d.routeId === contextRouteId),
      )
      return opts?.select ? opts.select(matches) : matches
    },
  } as any)
}

export function useChildMatches<
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
>(
  opts?: UseMatchesBaseOptions<TRouter, TSelected>,
): Vue.Ref<UseMatchesResult<TRouter, TSelected>> {
  const contextRouteId = Vue.inject(routeIdContext)

  return useMatches({
    select: (matches: Array<MakeRouteMatchUnion<TRouter>>) => {
      matches = matches.slice(
        matches.findIndex((d) => d.routeId === contextRouteId) + 1,
      )
      return opts?.select ? opts.select(matches) : matches
    },
  } as any)
}
