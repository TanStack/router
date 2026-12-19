'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  _findFirstRouteMatch,
  _getLoadFallback,
  _getPendingComponent,
  _getTerminalKind,
  isNotFound,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import {
  CatchBoundary,
  ErrorComponent,
  RouteCatchBoundary,
} from './CatchBoundary'
import { useRouter } from './useRouter'
import { DefaultGlobalNotFound } from './not-found'
import { matchContext } from './matchContext'
import { ScrollRestoration } from './scroll-restoration'
import { ClientOnly } from './ClientOnly'
import {
  nonRouteComponentContext,
  wrapInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type {
  AnyRoute,
  AnyRouteMatch,
  NotFoundRouteProps,
  RootRouteOptions,
} from '@tanstack/router-core'
import type { ErrorRouteComponent } from './route'

export function renderPending(
  router: ReturnType<typeof useRouter>,
  route?: AnyRoute,
) {
  const PendingComponent = _getPendingComponent(route?.options, router)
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
      : _findFirstRouteMatch(matches, routeId)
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
  const { routeId, ssr } = match
  const route: AnyRoute = router.routesById[routeId]

  const pendingElement = renderPending(router, route)

  const { errorComponent, notFoundComponent, wrapInSuspense } = route.options
  const RouteError = errorComponent ?? router.options.defaultErrorComponent

  const routeNotFoundComponent =
    notFoundComponent ??
    (route.isRoot && router.options.notFoundRoute?.options.component)

  const resolvedNoSsr = ssr === false || ssr === 'data-only'

  const getResetKey = () => match
  let content = <MatchInner match={match} />
  if (resolvedNoSsr) {
    content = <ClientOnly fallback={pendingElement}>{content}</ClientOnly>
  }
  if (routeNotFoundComponent && !(isServer ?? router.isServer)) {
    content = (
      <CatchBoundary
        getResetKey={getResetKey}
        errorComponent={({ error }) => {
          if (
            !isNotFound(error) ||
            _getTerminalKind(match) === 404 ||
            (error.routeId && error.routeId !== routeId)
          ) {
            throw error
          }
          const element = React.createElement(routeNotFoundComponent, {
            ...error,
            isNotFound: true,
            routeId,
          })
          return process.env.NODE_ENV !== 'production'
            ? wrapInNonRouteComponentContext(element, 'notFoundComponent')
            : element
        }}
      >
        {content}
      </CatchBoundary>
    )
  }
  if (RouteError && !(isServer ?? router.isServer)) {
    // Keep the error catcher distinct from the nested not-found catcher.
    content = (
      <RouteCatchBoundary
        key="error"
        getResetKey={getResetKey}
        _routeMatch={match}
        errorComponent={RouteError}
        onCatch={(error, info) => {
          if (process.env.NODE_ENV !== 'production') {
            console.warn(`Warning: Error in route match: ${match.id}`)
          }
          ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(
            error,
            info,
          )
        }}
      >
        {content}
      </RouteCatchBoundary>
    )
  }
  if (canWrapInSuspense(router, route, ssr)) {
    if (wrapInSuspense ?? (pendingElement || resolvedNoSsr)) {
      content = (
        <React.Suspense fallback={pendingElement}>{content}</React.Suspense>
      )
    } else if (
      wrapInSuspense !== false &&
      errorComponent &&
      'preload' in errorComponent
    ) {
      content = (
        <LazyErrorSuspense key={routeId} component={errorComponent}>
          {content}
        </LazyErrorSuspense>
      )
    }
  }

  const scrollRestoration =
    (isServer ?? router.isServer) &&
    (route.parentRoute?.id === rootRouteId ||
      (route.isRoot && (match._fallback || match.status === 'error'))) &&
    router.options.scrollRestoration ? (
      <ScrollRestoration />
    ) : null

  const Shell =
    route.isRoot && (route.options as RootRouteOptions).shellComponent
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

function LazyErrorSuspense({
  component,
  children,
}: {
  component: ErrorRouteComponent
  children: React.ReactElement
}) {
  const router = useRouter()
  // A completed import clears preload. Do not remount a staying layout.
  const wrap =
    (isServer ?? router.isServer) ||
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    React.useState(!!router._handoff || !!component.preload)[0]
  return wrap ? (
    <React.Suspense fallback={null}>{children}</React.Suspense>
  ) : (
    children
  )
}

function renderLoadFallback(
  router: ReturnType<typeof useRouter>,
  match: AnyRouteMatch,
  route: AnyRoute = router.routesById[match.routeId],
) {
  if (_getTerminalKind(match) === 404) {
    const Component = _getLoadFallback(route, true, match, router)
    if (!Component) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Warning: A notFoundError was encountered on the route with ID "${route.id}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
        )
      }
      return <DefaultGlobalNotFound />
    }
    const element = React.createElement(
      Component,
      match.error as NotFoundRouteProps,
    )
    return process.env.NODE_ENV !== 'production'
      ? wrapInNonRouteComponentContext(element, 'notFoundComponent')
      : element
  }
  const Component = _getLoadFallback(route, false, match, router)
  if (
    !Component &&
    router.options.disableGlobalCatchBoundary &&
    !(isServer ?? router.isServer)
  ) {
    throw match.error
  }
  const Fallback = Component || ErrorComponent
  // A recorded load failure has no render boundary to reset.
  const element = <Fallback error={match.error} reset={() => {}} />
  return process.env.NODE_ENV !== 'production'
    ? wrapInNonRouteComponentContext(element, 'errorComponent')
    : element
}

export const MatchInner = React.memo(function MatchInnerImpl({
  match,
}: {
  match: AnyRouteMatch
}): any {
  const router = useRouter()
  const { routeId, loaderDeps, _strictParams, _strictSearch, status } = match
  const route: AnyRoute = router.routesById[routeId]
  const pending = status === 'pending'
  const terminal = !pending && status !== 'success'
  const remountFn = terminal
    ? undefined
    : (route.options.remountDeps ?? router.options.defaultRemountDeps)
  const key = React.useMemo(() => {
    const remountDeps = remountFn?.({
      routeId,
      loaderDeps,
      params: _strictParams,
      search: _strictSearch,
    })
    return remountDeps ? JSON.stringify(remountDeps) : undefined
  }, [routeId, loaderDeps, _strictParams, _strictSearch, remountFn])
  const Comp = route.options.component ?? router.options.defaultComponent
  const out = React.useMemo(
    () => (Comp ? <Comp key={key} /> : <Outlet />),
    [Comp, key],
  )

  if (pending) {
    if (router.ssr && !canWrapInSuspense(router, route, match.ssr)) {
      // Replacing an SSR document root with pending UI would remove <html>.
      // Hydrated matches retain their prior data, so keep rendering it.
      return out
    }
    // After commit a skipped layout can stay pending. The transaction no
    // longer owns work that could reveal it.
    if (router._tx?.[3 /* matches */].length) {
      throw router._tx[5 /* done */]
    }
    return renderPending(router, route)
  }

  return terminal ? renderLoadFallback(router, match, route) : out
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
        : _findFirstRouteMatch(matches, routeId)
    return (
      parent &&
      parent.status === 'success' &&
      (parent._notFound || parent._fallback
        ? parent
        : matches[parent.index + 1])
    )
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
    return renderLoadFallback(router, child)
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
