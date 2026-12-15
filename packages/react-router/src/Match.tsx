'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { _getServerErrorBoundary, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { CatchNotFound } from './not-found'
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

function wrapNotFound(
  router: ReturnType<typeof useRouter>,
  route: AnyRoute,
  children: React.ReactElement,
  isOutlet?: boolean,
): React.ReactElement {
  // React doesn't invoke error boundaries during SSR. MatchInner handles
  // loader outcomes directly; render-time catches are client-only.
  if (isServer ?? router.isServer) {
    return children
  }
  const NotFound = route.isRoot
    ? (route.options.notFoundComponent ??
      router.options.notFoundRoute?.options.component)
    : route.options.notFoundComponent
  if (!NotFound) {
    return children
  }
  return (
    <CatchNotFound
      fallback={(error) => {
        let ids
        if (
          error.routeId &&
          (isOutlet
            ? !route.isRoot &&
              (ids = router.stores.ids.get()).indexOf(error.routeId) <=
                ids.indexOf(route.id)
            : error.routeId !== route.id)
        ) {
          throw error
        }
        const el = React.createElement(NotFound, {
          ...error,
          routeId: route.id,
        } as any)
        return process.env.NODE_ENV !== 'production'
          ? wrapInNonRouteComponentContext(el, 'notFoundComponent')
          : el
      }}
    >
      {children}
    </CatchNotFound>
  )
}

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

type OutletMatchSelection = [
  parentGlobalNotFound: boolean,
  parentNotFoundError: unknown,
]

const outletMatchSelectionEqual = (
  a: OutletMatchSelection,
  b: OutletMatchSelection,
) => a[0] === b[0] && a[1] === b[1]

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
  const match =
    (isServer ?? router.isServer)
      ? router.stores.byRoute.get(routeId)!.get()!
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.getMatchStore(routeId))!
  const routeErrorComponent =
    route.options.errorComponent ?? router.options.defaultErrorComponent

  const pendingElement = renderPending(router, route)

  const routeOnCatch = route.options.onCatch ?? router.options.defaultOnCatch

  const resolvedNoSsr = match.ssr === false || match.ssr === 'data-only'
  // A root component may render the document itself. Only place its Suspense
  // boundary in pure CSR, inside an explicit shell, or when explicitly opted in.
  const wrapInSuspense =
    canWrapInSuspense(router, route, match.ssr) &&
    (route.options.wrapInSuspense ??
      pendingElement ??
      ((route.options.errorComponent as any)?.preload || resolvedNoSsr))

  let content = <MatchInner match={match} />
  if (resolvedNoSsr) {
    content = <ClientOnly fallback={pendingElement}>{content}</ClientOnly>
  }
  content = wrapNotFound(router, route, content)
  if (!(isServer ?? router.isServer) && routeErrorComponent) {
    content = (
      <CatchBoundary
        getResetKey={() => match}
        errorComponent={routeErrorComponent as any}
        _skipNotFound
        onCatch={
          process.env.NODE_ENV !== 'production'
            ? (error, errorInfo) => {
                console.warn(`Warning: Error in route match: ${match.id}`)
                routeOnCatch?.(error, errorInfo)
              }
            : routeOnCatch
        }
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

  const ShellComponent =
    route.isRoot && (route.options as RootRouteOptions).shellComponent

  // Keep scroll restoration in its own child slot for stable hydration IDs.
  return ShellComponent ? (
    <matchContext.Provider value={match.routeId}>
      <ShellComponent>
        {content}
        {scrollRestoration}
      </ShellComponent>
    </matchContext.Provider>
  ) : (
    <matchContext.Provider value={match.routeId}>
      {content}
      {scrollRestoration}
    </matchContext.Provider>
  )
})

export const MatchInner = React.memo(function MatchInnerImpl({
  match,
}: {
  match: AnyRouteMatch
}): any {
  const router = useRouter()
  const routeId = match.routeId
  const route = router.routesById[routeId] as AnyRoute
  const key = React.useMemo(() => {
    const remountFn =
      route.options.remountDeps ?? router.options.defaultRemountDeps
    const remountDeps = remountFn?.({
      routeId,
      loaderDeps: match.loaderDeps,
      params: match._strictParams,
      search: match._strictSearch,
    })
    return remountDeps ? JSON.stringify(remountDeps) : undefined
  }, [
    routeId,
    match.loaderDeps,
    match._strictParams,
    match._strictSearch,
    route.options.remountDeps,
    router.options.defaultRemountDeps,
  ])
  const out = React.useMemo(() => {
    const Comp = route.options.component ?? router.options.defaultComponent
    return Comp ? <Comp key={key} /> : <Outlet />
  }, [key, route.options.component, router.options.defaultComponent])

  if (match.status === 'pending') {
    if (router.ssr && !canWrapInSuspense(router, route, match.ssr)) {
      // Replacing an SSR document root with pending UI would remove <html>.
      // Hydrated matches retain their prior data, so keep rendering it.
      return out
    }
    if (router._tx) {
      throw router._tx[5]
    }
    return renderPending(router, route)
  }

  if (match.status === 'notFound') {
    return renderRouteNotFound(router, route, match.error)
  }

  if (isServer ?? router.isServer) {
    const errorComponent =
      route.options.errorComponent ?? router.options.defaultErrorComponent
    const serverErrorMatch =
      match.status === 'error'
        ? match
        : errorComponent && _getServerErrorBoundary(router, match)
    if (serverErrorMatch) {
      const RouteErrorComponent = errorComponent || ErrorComponent
      const errorElement = (
        <RouteErrorComponent
          error={serverErrorMatch.error}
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
  }

  if (match.status === 'error') {
    throw match.error
  }

  return out
})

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
      (match): OutletMatchSelection => [!!match!._notFound, match!.error],
      { compare: outletMatchSelectionEqual },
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

  const nextMatch = wrapNotFound(
    router,
    router.routesById[routeId],
    <Match routeId={childRouteId} />,
    true,
  )

  if (routeId === rootRouteId) {
    return (
      <React.Suspense fallback={renderPending(router)}>
        {nextMatch}
      </React.Suspense>
    )
  }

  return nextMatch
})
