'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { arraysEqual, isNotFound, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { useLayoutEffect } from './utils'
import { matchContext } from './matchContext'
import { renderRouteNotFound } from './renderRouteNotFound'
import { ScrollRestoration } from './scroll-restoration'
import { ClientOnly } from './ClientOnly'
import {
  nonRouteComponentContext,
  wrapInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type {
  AnyRoute,
  AnyRouteMatch,
  RootRouteOptions,
} from '@tanstack/router-core'

export function renderPending(
  router: ReturnType<typeof useRouter>,
  route?: AnyRoute,
) {
  const PendingComponent =
    route?.options.pendingComponent ?? router.options.defaultPendingComponent
  if (!PendingComponent) {
    return null
  }

  const pendingElement = <PendingComponent />
  return process.env.NODE_ENV !== 'production'
    ? wrapInNonRouteComponentContext(pendingElement, 'pendingComponent')
    : pendingElement
}

const EMPTY_SELECTION: Array<any> = []
const compareArrays = { compare: arraysEqual }

const canWrapInSuspense = (
  router: ReturnType<typeof useRouter>,
  route: AnyRoute,
  ssr: AnyRouteMatch['ssr'],
) =>
  !route.isRoot ||
  (route.options as RootRouteOptions).shellComponent ||
  route.options.wrapInSuspense ||
  ssr === false ||
  ssr === 'data-only' ||
  !((isServer ?? router.isServer) || router.ssr)

export const Match = React.memo(function MatchImpl({
  routeId,
}: {
  routeId: string
}) {
  const router = useRouter()
  const route: AnyRoute = router.routesById[routeId]
  const matchStore = router.stores.getMatchStore(routeId)
  // 1 = optimistic initial mount; 2 = MatchInner committed; 0 = suspended or faulted.
  let mountedRef: React.RefObject<number> | undefined
  const select = (match: AnyRouteMatch | undefined) => {
    if (!match) {
      return EMPTY_SELECTION
    }
    const remountDeps = (
      route.options.remountDeps ?? router.options.defaultRemountDeps
    )?.({
      routeId,
      loaderDeps: match.loaderDeps,
      params: match._strictParams,
      search: match._strictSearch,
    })
    return [
      match.status,
      match.error,
      match.ssr,
      remountDeps ? JSON.stringify(remountDeps) : undefined,
      route.options.component ?? router.options.defaultComponent,
      // Track `match` identity whenever `<MatchInner>` is not committed
      // (suspended on mount, lazy error chunk, or faulted boundary) so
      // `<Match>` wakes Suspense and resets boundaries atomically on SyncLane.
      !(isServer ?? router.isServer) && !mountedRef!.current ? match : 0,
      route.options.pendingComponent ?? router.options.defaultPendingComponent,
      route.options.errorComponent ?? router.options.defaultErrorComponent,
      route.options.notFoundComponent ??
        (route.isRoot && router.options.notFoundRoute?.options.component),
      route.options.wrapInSuspense,
      route.isRoot && (route.options as RootRouteOptions).shellComponent,
    ]
  }

  let selection: Array<any>
  if (isServer ?? router.isServer) {
    selection = select(matchStore.get())
  } else {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const r = React.useRef(1)
    mountedRef = r
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    selection = useSelector(matchStore, select, compareArrays)
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    useLayoutEffect(() => {
      if (r.current === 1) {
        r.current = 0
      }
    }, [])
  }

  if (!selection.length) {
    return null
  }
  const [
    ,
    ,
    ssr,
    ,
    ,
    ,
    ,
    routeErrorComponent,
    routeNotFoundComponent,
    wrapInSuspenseOpt,
    ShellComponent,
  ] = selection

  const pendingElement = renderPending(router, route)

  const resolvedNoSsr = ssr === false || ssr === 'data-only'
  // A root component may render the document itself. Only place its Suspense
  // boundary in pure CSR, inside an explicit shell, or when explicitly opted in.
  const wrapInSuspense =
    canWrapInSuspense(router, route, ssr) &&
    (wrapInSuspenseOpt ??
      pendingElement ??
      ((route.options.errorComponent as any)?.preload || resolvedNoSsr))

  const getMatch = () => matchStore.get()
  let content = (
    <MatchInner
      router={router}
      route={route}
      selection={selection}
      mountedRef={mountedRef}
    />
  )
  if (resolvedNoSsr) {
    content = <ClientOnly fallback={pendingElement}>{content}</ClientOnly>
  }
  if (routeNotFoundComponent) {
    content = (
      <CatchBoundary
        getResetKey={getMatch}
        errorComponent={({ error }: any) => {
          if (!isNotFound(error) || (error.routeId ??= routeId) !== routeId) {
            throw error
          }
          const notFoundElement = React.createElement(
            routeNotFoundComponent,
            error as any,
          )
          return process.env.NODE_ENV !== 'production'
            ? wrapInNonRouteComponentContext(
                notFoundElement,
                'notFoundComponent',
              )
            : notFoundElement
        }}
      >
        {content}
      </CatchBoundary>
    )
  }
  if (routeErrorComponent) {
    content = (
      <CatchBoundary
        getResetKey={getMatch}
        errorComponent={routeErrorComponent}
        onCatch={(error, errorInfo) => {
          // Not-found errors belong to the enclosing not-found boundary.
          if (isNotFound(error)) {
            error.routeId ??= routeId
            throw error
          }
          if (process.env.NODE_ENV !== 'production') {
            console.warn(
              `Warning: Error in route match: ${matchStore.get()?.id}`,
            )
          }
          ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(
            error,
            errorInfo,
          )
        }}
      >
        {content}
      </CatchBoundary>
    )
  }
  if (wrapInSuspense) {
    content = (
      <React.Suspense fallback={pendingElement}>{content}</React.Suspense>
    )
  }

  const scrollRestoration =
    (isServer ?? router.isServer) &&
    route.parentRoute?.id === rootRouteId &&
    router.options.scrollRestoration ? (
      <ScrollRestoration />
    ) : null

  const children = (
    <>
      {content}
      {scrollRestoration}
    </>
  )

  return (
    // The shell and route boundaries must share this match's context.
    <matchContext.Provider value={routeId}>
      {ShellComponent ? <ShellComponent>{children}</ShellComponent> : children}
    </matchContext.Provider>
  )
})

function MatchInner({
  router,
  route,
  selection,
  mountedRef,
}: {
  router: ReturnType<typeof useRouter>
  route: AnyRoute
  selection: Array<any>
  mountedRef?: React.RefObject<number>
}): any {
  if (!(isServer ?? router.isServer)) {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    useLayoutEffect(() => {
      mountedRef!.current = 2
      return () => {
        mountedRef!.current = 0
      }
    }, [mountedRef])
  }

  const [status, error, ssr, key, Comp] = selection
  const out = Comp ? <Comp key={key} /> : <Outlet />

  if (status === 'pending') {
    if (router.ssr && !canWrapInSuspense(router, route, ssr)) {
      // Replacing an SSR document root with pending UI would remove <html>.
      // Hydrated matches retain their prior data, so keep rendering it.
      return out
    }
    if (router._tx) {
      throw router._tx[5]
    }
    return renderPending(router, route)
  }

  if (status === 'notFound') {
    return renderRouteNotFound(router, route, error)
  }

  if (status === 'error') {
    if (isServer ?? router.isServer) {
      const RouteErrorComponent =
        (route.options.errorComponent ??
          router.options.defaultErrorComponent) ||
        ErrorComponent
      const errorElement = (
        <RouteErrorComponent
          error={error}
          reset={undefined as any}
          info={{
            componentStack: '',
          }}
        />
      )
      return process.env.NODE_ENV !== 'production'
        ? wrapInNonRouteComponentContext(errorElement, 'errorComponent')
        : errorElement
    }
    throw error
  }

  return out
}

/**
 * Render the next child match in the route tree. Typically used inside
 * a route component to render nested routes.
 *
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/outletComponent
 */
export const Outlet = React.memo(function OutletImpl() {
  if (process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const nonRouteComponent = React.useContext(nonRouteComponentContext!)
    if (nonRouteComponent) {
      console.warn(
        `Warning: An <Outlet /> was rendered inside a ${nonRouteComponent}. <Outlet /> should only be rendered inside a route component.`,
      )
    }
  }

  const router = useRouter()
  const routeId = React.useContext(matchContext)!

  let parentGlobalNotFound: boolean
  let parentNotFoundError: unknown
  let childRouteId: string | undefined

  if (isServer ?? router.isServer) {
    const matches = router.stores.matches.get()
    const parentIndex = matches.findIndex((match) => match.routeId === routeId)
    const parentMatch = matches[parentIndex]!
    parentGlobalNotFound = !!parentMatch._notFound
    parentNotFoundError = parentMatch.error
    childRouteId = matches[parentIndex + 1]?.routeId
  } else {
    const parentMatchStore = router.stores.getMatchStore(routeId)

    // eslint-disable-next-line react-hooks/rules-of-hooks
    ;[parentGlobalNotFound, parentNotFoundError] = useSelector(
      parentMatchStore,
      (match) => (match ? [!!match._notFound, match.error] : EMPTY_SELECTION),
      compareArrays,
    )

    // eslint-disable-next-line react-hooks/rules-of-hooks
    childRouteId = useSelector(router.stores.ids, (ids) => {
      return ids[ids.indexOf(routeId) + 1]
    })
  }

  if (parentGlobalNotFound) {
    return renderRouteNotFound(
      router,
      router.routesById[routeId],
      parentNotFoundError,
    )
  }

  if (!childRouteId) {
    return null
  }

  const nextMatch = <Match routeId={childRouteId} />

  if (routeId === rootRouteId) {
    return (
      <React.Suspense fallback={renderPending(router)}>
        {nextMatch}
      </React.Suspense>
    )
  }

  return nextMatch
})
