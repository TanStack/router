'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  _getFallbackComponent,
  isNotFound,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { failureViewContext, matchContext } from './matchContext'
import { DefaultGlobalNotFound } from './not-found'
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

/** The server sends the pending UI of this match instead of its component. */
const isClientOnly = (match: AnyRouteMatch) =>
  match.ssr === false || match.ssr === 'data-only'

/**
 * Whether the root component may render the document itself. Pending UI in its
 * place would remove `<html>`.
 */
const rendersDocument = (
  router: ReturnType<typeof useRouter>,
  route: AnyRoute,
  match: AnyRouteMatch,
) =>
  route.isRoot &&
  !(route.options as RootRouteOptions).shellComponent &&
  !route.options.wrapInSuspense &&
  !isClientOnly(match) &&
  ((isServer ?? router.isServer) || router.ssr)

export const Match = /* @__PURE__ */ React.memo(function MatchImpl({
  routeId,
}: {
  routeId: string
}) {
  const router = useRouter()
  const match =
    (isServer ?? router.isServer)
      ? router.stores.byRoute?.get(routeId)
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.published, (matches) =>
          matches.find((match) => match.routeId === routeId),
        )
  return match ? matchView(router, match) : null
})

export function matchView(
  router: ReturnType<typeof useRouter>,
  match: AnyRouteMatch,
) {
  const routeId = match.routeId
  const route: AnyRoute = router.routesById[routeId]
  const { options, isRoot } = route
  const { wrapInSuspense, errorComponent } = options
  const Shell =
    (isRoot && (options as RootRouteOptions).shellComponent) || React.Fragment

  const routeErrorComponent =
    errorComponent ?? router.options.defaultErrorComponent

  // The root is the last stop of a miss. The default view stands in for the
  // global boundary.
  const routeNotFoundComponent =
    options.notFoundComponent ??
    (isRoot &&
      !router.options.disableGlobalCatchBoundary &&
      router.options.defaultNotFoundComponent)

  const resolvedNoSsr = isClientOnly(match)
  const canSuspend = wrapInSuspense ?? !rendersDocument(router, route, match)
  const pendingElement =
    (canSuspend || resolvedNoSsr) && renderPending(router, route)

  // A shell can inspect its children. Keep its tree and any remount keys
  // intact, but skip MatchInner's client memoization for ordinary SSR.
  let content: React.JSX.Element
  if (
    (isServer ?? router.isServer) &&
    match.status === 'success' &&
    !resolvedNoSsr &&
    Shell === React.Fragment &&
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
  // React's server renderer has no error boundaries.
  if (
    !(isServer ?? router.isServer) &&
    (routeErrorComponent || routeNotFoundComponent)
  ) {
    content = (
      <CatchBoundary
        getResetKey={() => match}
        fallback={(props) => {
          const error: unknown = props.error
          const missing = isNotFound(error)
          const View: any = missing
            ? (isRoot || (error.routeId ?? routeId) === routeId) &&
              routeNotFoundComponent
            : routeErrorComponent
          if (!View) {
            // It belongs to the boundary of a parent.
            throw error
          }
          const element = (
            <View {...(missing ? { ...error, routeId } : props)} />
          )
          return process.env.NODE_ENV !== 'production' && missing
            ? wrapInNonRouteComponentContext(element, 'notFoundComponent')
            : element
        }}
        onCatch={(error, errorInfo) => {
          if (!isNotFound(error)) {
            if (process.env.NODE_ENV !== 'production') {
              console.warn(`Warning: Error in route match: ${match.id}`)
            }
            ;(options.onCatch ?? router.options.defaultOnCatch)?.(
              error,
              errorInfo,
            )
          }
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

  const scrollRestoration =
    (isServer ?? router.isServer) &&
    route.parentRoute?.id === rootRouteId &&
    router.options.scrollRestoration ? (
      <ScrollRestoration />
    ) : null

  // The client drops a fragment that is the only child, the server renders it.
  return (isServer ?? router.isServer) && Shell === React.Fragment ? (
    <matchContext.Provider value={routeId}>
      {content}
      {scrollRestoration}
    </matchContext.Provider>
  ) : (
    <matchContext.Provider value={routeId}>
      <Shell>
        {content}
        {scrollRestoration}
      </Shell>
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
  const remountDeps = (
    route.options.remountDeps ?? router.options.defaultRemountDeps
  )?.({
    routeId,
    loaderDeps: match.loaderDeps,
    params: match._strictParams,
    search: match._strictSearch,
  })
  const key = remountDeps ? JSON.stringify(remountDeps) : undefined
  const Comp = route.options.component ?? router.options.defaultComponent
  const out = React.useMemo(
    () => (Comp ? <Comp key={key} /> : <Outlet />),
    [key, Comp],
  )

  if (match.status === 'pending') {
    if (rendersDocument(router, route, match)) {
      // A hydrated match keeps its data, so its component can stay.
      return out
    }
    if (router._settled) {
      throw router._settled
    }
    return renderPending(router, route)
  }

  return match.status === 'success' ? out : renderFallback(router, match)
})

function renderFallback(
  router: ReturnType<typeof useRouter>,
  match: AnyRouteMatch,
) {
  const missing = match.status === 'notFound' || match._notFound
  let View: any = _getFallbackComponent(router, match)
  if (!View) {
    if (missing) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Warning: A notFoundError was encountered on the route with ID "${match.routeId}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
        )
      }
    } else if (
      !(isServer ?? router.isServer) &&
      router.options.disableGlobalCatchBoundary
    ) {
      throw match.error
    }
    View = missing ? DefaultGlobalNotFound : ErrorComponent
  }
  const props = missing
    ? match.error
    : { error: match.error, reset() {}, info: { componentStack: '' } }
  const element = <View {...(props as object)} />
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
  const isFailureView = React.useContext(failureViewContext) === router

  const select = (matches: Array<AnyRouteMatch>) => {
    const parent =
      (isServer ?? router.isServer)
        ? router.stores.byRoute?.get(routeId)
        : matches.find((match) => match.routeId === routeId)
    const next = parent && matches[parent.index + 1]
    return parent?._notFound || parent?._error
      ? !isFailureView && parent
      : // A route that failed itself gives up the pages below it.
        (!parent?.error || next?.status !== 'pending') && next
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
    // The root's outlet restores scroll like the page it replaces. The client
    // renders the same two slots, otherwise `useId` differs below.
    return (
      <failureViewContext.Provider value={router}>
        {renderFallback(router, child)}
        {(isServer ?? router.isServer) &&
        routeId === rootRouteId &&
        router.options.scrollRestoration ? (
          <ScrollRestoration />
        ) : null}
      </failureViewContext.Provider>
    )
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
