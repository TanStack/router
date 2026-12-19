'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  _getFallbackComponent,
  isNotFound,
  isNotFoundMatch,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { matchContext } from './matchContext'
import { DefaultGlobalNotFound } from './not-found'
import { ScrollRestoration } from './scroll-restoration'
import { ClientOnly } from './ClientOnly'
import { reactUse } from './utils'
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
  outletScript: React.ReactElement | null = null,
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
          if (
            isNotFoundMatch(match) ||
            !isNotFound(error) ||
            (error.routeId ??= routeId) !== routeId
          ) {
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
        errorComponent={
          match._error || match.status === 'error'
            ? rethrow
            : routeErrorComponent
        }
        onCatch={(error, errorInfo) => {
          // Not-found errors belong to the enclosing not-found boundary.
          if (isNotFound(error)) {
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
      // A warmed lazy component clears the value, not the property.
      // Keep Suspense in place so the layout doesn't remount.
      (errorComponent && 'preload' in errorComponent) ||
      resolvedNoSsr)
  ) {
    content = (
      <React.Suspense fallback={pendingElement}>{content}</React.Suspense>
    )
  }

  // React 19 places trailing scripts before </body>. React 18 closes a
  // shell-less root document first, so use its outlet when it renders.
  const scrollRestoration =
    (isServer ?? router.isServer) &&
    router.options.scrollRestoration &&
    route.isRoot &&
    (Shell || reactUse || match.status !== 'success') ? (
      <ScrollRestoration />
    ) : (
      outletScript
    )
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

  return match.status === 'success' ? out : renderFallback(router, match)
})

// Keep the boundary mounted around the layout, but let a broken fallback
// escape instead of asking it to handle its own render error.
function rethrow({ error }: { error: unknown }): never {
  throw error
}

function renderFallback(
  router: ReturnType<typeof useRouter>,
  match: AnyRouteMatch,
) {
  const Component = _getFallbackComponent(router, match)
  const missing = isNotFoundMatch(match)
  if (!Component) {
    if (missing) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Warning: A notFoundError was encountered on the route with ID "${match.routeId}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
        )
      }
      return <DefaultGlobalNotFound />
    }
    if (
      !(isServer ?? router.isServer) &&
      router.options.disableGlobalCatchBoundary
    ) {
      throw match.error
    }
  }
  const View = Component || ErrorComponent
  const element = missing ? (
    <View {...(match.error as NotFoundRouteProps)} />
  ) : (
    <View error={match.error} reset={() => {}} info={{ componentStack: '' }} />
  )
  return process.env.NODE_ENV !== 'production'
    ? wrapInNonRouteComponentContext(
        element,
        missing ? 'notFoundComponent' : 'errorComponent',
      )
    : element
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

  const select = (matches: Array<AnyRouteMatch>) => {
    const parent =
      (isServer ?? router.isServer) &&
      routeId !== router.options.notFoundRoute?.id
        ? router.stores.byRoute.get(routeId)?.get()
        : matches.find((match) => match.routeId === routeId)
    return (
      parent &&
      (parent._notFound || parent._error ? parent : matches[parent.index + 1])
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
  const scrollRestoration =
    (isServer ?? router.isServer) &&
    !reactUse &&
    routeId === rootRouteId &&
    router.options.scrollRestoration &&
    !(router.routeTree.options as RootRouteOptions).shellComponent ? (
      <ScrollRestoration />
    ) : null
  if (child.routeId === routeId) {
    return (
      <>
        {renderFallback(router, child)}
        {scrollRestoration}
      </>
    )
  }
  // Use the provider's existing script slot, not an extra Suspense child.
  const nextMatch = matchView(router, child, scrollRestoration)

  // The owner of Suspense must observe the publication even if the child
  // suspended before it could subscribe.
  if (routeId === rootRouteId) {
    return (
      <React.Suspense fallback={renderPending(router)}>
        {nextMatch}
      </React.Suspense>
    )
  }

  return nextMatch
})
