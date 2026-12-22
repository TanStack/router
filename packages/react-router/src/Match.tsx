'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { isNotFound, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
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
  // The legacy fallback can occur twice in a branch. Keep the first match.
  const select = (matches: Array<AnyRouteMatch>) =>
    (isServer ?? router.isServer) &&
    routeId !== router.options.notFoundRoute?.id
      ? router.stores.byRoute.get(routeId)?.get()
      : matches.find((match) => match.routeId === routeId)
  const match =
    (isServer ?? router.isServer)
      ? select(router.stores.published.get())
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.published, select)
  return match ? matchView(router, match) : null
})

export function matchView(
  router: ReturnType<typeof useRouter>,
  match: AnyRouteMatch,
) {
  const routeId = match.routeId
  const route: AnyRoute = router.routesById[routeId]
  const { options } = route
  const { wrapInSuspense, errorComponent } = options
  const Shell = route.isRoot && (options as RootRouteOptions).shellComponent

  const routeErrorComponent =
    errorComponent ?? router.options.defaultErrorComponent

  const routeNotFoundComponent =
    options.notFoundComponent ??
    (route.isRoot && router.options.notFoundRoute?.options.component)

  const resolvedNoSsr = match.ssr === false || match.ssr === 'data-only'
  // A root component may render the document itself. Only place its Suspense
  // boundary in pure CSR, inside an explicit shell, or when explicitly opted in.
  const canSuspend =
    wrapInSuspense ?? canWrapInSuspense(router, route, match.ssr)
  const pendingElement =
    (canSuspend || resolvedNoSsr) && renderPending(router, route)

  const getResetKey = () => match

  // A shell can inspect its children. Keep its tree and any remount keys
  // intact, but skip MatchInner's client memoization for ordinary SSR.
  let content: React.JSX.Element
  if (
    (isServer ?? router.isServer) &&
    match.status === 'success' &&
    !resolvedNoSsr &&
    !Shell &&
    !options.remountDeps &&
    !router.options.defaultRemountDeps
  ) {
    const Component = options.component ?? router.options.defaultComponent
    content = Component ? <Component /> : <Outlet />
  } else {
    content = <MatchInner match={match} />
  }
  if (resolvedNoSsr) {
    content = <ClientOnly fallback={pendingElement}>{content}</ClientOnly>
  }
  if (routeNotFoundComponent) {
    content = (
      <CatchBoundary
        getResetKey={getResetKey}
        errorComponent={({ error }) => {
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
        getResetKey={getResetKey}
        errorComponent={routeErrorComponent as any}
        onCatch={(error, errorInfo) => {
          // Not-found errors belong to the enclosing not-found boundary.
          if (isNotFound(error)) {
            error.routeId ??= routeId
            throw error
          }
          if (process.env.NODE_ENV !== 'production') {
            console.warn(`Warning: Error in route match: ${match.id}`)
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
  if (
    canSuspend &&
    (wrapInSuspense ||
      pendingElement ||
      (errorComponent as any)?.preload ||
      resolvedNoSsr)
  ) {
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

  return Shell ? (
    <matchContext.Provider value={routeId}>
      <Shell>
        {content}
        {scrollRestoration}
      </Shell>
    </matchContext.Provider>
  ) : (
    <matchContext.Provider value={routeId}>
      {content}
      {scrollRestoration}
    </matchContext.Provider>
  )
}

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

  if (match.status === 'error') {
    if (isServer ?? router.isServer) {
      const RouteErrorComponent =
        (route.options.errorComponent ??
          router.options.defaultErrorComponent) ||
        ErrorComponent
      const errorElement = (
        <RouteErrorComponent
          error={match.error}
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

  const select = (matches: Array<AnyRouteMatch>) => {
    const parent =
      (isServer ?? router.isServer) &&
      routeId !== router.options.notFoundRoute?.id
        ? router.stores.byRoute.get(routeId)?.get()
        : matches.find((match) => match.routeId === routeId)
    return parent && (parent._notFound ? parent : matches[parent.index + 1])
  }
  const child =
    (isServer ?? router.isServer)
      ? select(router.stores.published.get())
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.published, select)

  if (!child) {
    return null
  }
  if (child.routeId === routeId) {
    return renderRouteNotFound(router, router.routesById[routeId], child.error)
  }

  // The owner of Suspense must observe the publication even if the child
  // suspended before it could subscribe.
  const nextMatch = matchView(router, child)

  if (routeId === rootRouteId) {
    return (
      <React.Suspense fallback={renderPending(router)}>
        {nextMatch}
      </React.Suspense>
    )
  }

  return nextMatch
})
