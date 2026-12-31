import * as Solid from 'solid-js'
import {
  _getFallbackComponent,
  _isRouteDeparting,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { DefaultGlobalNotFound, getNotFound } from './not-found'
import { nearestMatchContext } from './matchContext'
import { SafeFragment } from './SafeFragment'
import { ScrollRestoration } from './scroll-restoration'
import { ClientOnly } from './ClientOnly'
import { asError } from './utils'
import {
  nonRouteComponentContext,
  renderInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type {
  AnyRoute,
  AnyRouteMatch,
  AnyRouter,
  ErrorComponentProps,
  NotFoundRouteProps,
  ParsedLocation,
  RootRouteOptions,
} from '@tanstack/router-core'
import type { NotFoundRouteComponent, RouteComponent } from './route'

// Keep the client constant undefined so the server-only script can be dropped.
const renderScrollRestoration =
  isServer === false
    ? undefined
    : (router: AnyRouter, route: AnyRoute, outlet?: boolean) =>
        (isServer ?? router.isServer) &&
        // After each first-level route, and after a fallback in the root's
        // outlet.
        (outlet ? route.isRoot : route.parentRoute?.id === rootRouteId) &&
        router.options.scrollRestoration ? (
          <ScrollRestoration />
        ) : null

export const Match = (props: { routeId: string }) => (
  <Solid.Show when={props.routeId} keyed>
    {matchView}
  </Solid.Show>
)

// The root's outlet calls this in a tracked scope: a signal that the body itself
// reads would create the page again whenever it changes.
function matchView(routeId: string) {
  const router = useRouter()

  const route = router.routesById[routeId]!
  let currentMatch: () => AnyRouteMatch
  let linkLocation: (() => ParsedLocation) | undefined
  if (isServer ?? router.isServer) {
    const match = router.stores.byRoute!.get(route.id)!
    currentMatch = () => match
  } else {
    currentMatch = Solid.createMemo(
      () =>
        router.stores.published
          .get()
          .find((match) => match.routeId === routeId)!,
    )
    // While a publishing navigation leaves this route, its links keep the
    // location that the route still presents, so they do no work. The route
    // unmounts when that navigation commits, and any other outcome publishes a
    // newer location.
    linkLocation = Solid.createMemo((prev?: ParsedLocation) => {
      const location = router.stores.location.get()
      return prev && _isRouteDeparting(router, routeId, location)
        ? prev
        : location
    })
  }
  const nearestMatch = [() => routeId, currentMatch, linkLocation] as const

  // Lazy route option mutations become observable with the next client match
  // publication. Server stores are non-reactive and options load before render.
  const routeOptions =
    (isServer ?? router.isServer)
      ? () => route.options
      : () => {
          currentMatch()
          return route.options
        }

  const renderPending = () => (
    <Solid.Show
      when={
        routeOptions().pendingComponent ??
        router.options.defaultPendingComponent
      }
      keyed
    >
      {renderPendingComponent}
    </Solid.Show>
  )

  const routeErrorComponent = () =>
    routeOptions().errorComponent ?? router.options.defaultErrorComponent

  // The root is the last stop of a miss. The default view stands in for the
  // global boundary.
  const routeNotFoundComponent = () =>
    routeOptions().notFoundComponent ??
    (route.isRoot &&
      !router.options.disableGlobalCatchBoundary &&
      router.options.defaultNotFoundComponent)

  // The view of this route for an error, if the error belongs to it.
  const errorView = (
    missing: ReturnType<typeof getNotFound>,
  ): Solid.Component<any> | false | undefined =>
    missing
      ? (route.isRoot || (missing.routeId ?? routeId) === routeId) &&
        routeNotFoundComponent()
      : routeErrorComponent()

  const resolvedNoSsr = () =>
    currentMatch().ssr === false || currentMatch().ssr === 'data-only'

  const shouldSkipSuspenseFallback = () =>
    (isServer ?? router.isServer)
      ? resolvedNoSsr()
      : currentMatch().ssr === 'data-only'

  const ShellComponent = route.isRoot
    ? ((route.options as RootRouteOptions).shellComponent ?? SafeFragment)
    : SafeFragment

  return (
    <ShellComponent>
      <nearestMatchContext.Provider value={nearestMatch}>
        <Solid.Suspense
          // Data-only SSR already renders the inner fallback.
          fallback={shouldSkipSuspenseFallback() ? undefined : renderPending()}
        >
          <Solid.Show when={currentMatch().status} keyed>
            {renderStatus}
          </Solid.Show>
        </Solid.Suspense>
      </nearestMatchContext.Provider>

      {renderScrollRestoration?.(router, route)}
    </ShellComponent>
  )

  function renderStatus(status: AnyRouteMatch['status']) {
    // Solid removes the content of a boundary that passes its error on. Without
    // any view and without the global boundary, an error leaves the page alone.
    // The lazy file of a pending route can still bring a view.
    const Boundary =
      router.options.disableGlobalCatchBoundary &&
      !routeErrorComponent() &&
      !routeNotFoundComponent()
        ? SafeFragment
        : CatchBoundary
    const Content = () =>
      status === 'pending'
        ? renderPending()
        : status === 'success'
          ? renderComponent()
          : renderFallback(router, currentMatch)

    return (
      <Boundary
        getResetKey={currentMatch}
        onCatch={(error: Error) => {
          const missing = getNotFound(error)
          if (!errorView(missing)) {
            // It belongs to the boundary of a parent.
            throw error
          }
          if (!missing) {
            if (process.env.NODE_ENV !== 'production') {
              console.warn(`Warning: Error in route match: ${route.id}`)
            }
            ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(error)
          }
        }}
        errorComponent={(props: ErrorComponentProps<Error>) => {
          const missing = getNotFound(props.error)
          const View = errorView(missing) as Solid.Component<any>
          const viewProps = missing ? { ...missing, routeId } : props
          const view = () => <View {...viewProps} />
          return process.env.NODE_ENV !== 'production' && missing
            ? renderInNonRouteComponentContext(view, 'notFoundComponent')
            : view()
        }}
      >
        <Solid.Show when={resolvedNoSsr()} fallback={<Content />}>
          <ClientOnly fallback={renderPending()}>
            <Content />
          </ClientOnly>
        </Solid.Show>
      </Boundary>
    )
  }

  function renderComponent() {
    const componentKey = () => {
      const current = currentMatch()
      const remount =
        route.options.remountDeps ?? router.options.defaultRemountDeps
      if (!remount) {
        return route.id
      }
      const deps = remount({
        routeId: route.id,
        loaderDeps: current.loaderDeps,
        params: current._strictParams,
        search: current._strictSearch,
      })
      return JSON.stringify(deps) ?? route.id
    }

    return (
      <Solid.Show when={componentKey()} keyed>
        {(_key) => {
          const Comp =
            route.options.component ?? router.options.defaultComponent ?? Outlet
          return <Comp />
        }}
      </Solid.Show>
    )
  }
}

/** Pending UI, if there is any. */
export function renderPendingComponent(
  Component: RouteComponent | null | undefined,
) {
  const view = () => Component && <Component />
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(view, 'pendingComponent')
    : view()
}

function renderFallback(router: AnyRouter, current: () => AnyRouteMatch) {
  const match = current()
  const missing = match.status === 'notFound' || match._notFound
  const Component = _getFallbackComponent(router, match)
  if (!Component) {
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
  }
  if (missing) {
    const NotFound = (Component ??
      DefaultGlobalNotFound) as NotFoundRouteComponent
    // An unknown URL has none.
    const error = () => current().error as NotFoundRouteProps | undefined
    // The view stays while its data changes, also after a reload.
    const view = () => (
      <NotFound data={error()?.data} isNotFound routeId={error()?.routeId} />
    )
    return process.env.NODE_ENV !== 'production'
      ? renderInNonRouteComponentContext(view, 'notFoundComponent')
      : view()
  }
  const ErrorView = Component || ErrorComponent
  // Like an error boundary, one view displays one error: a component may read
  // its props once.
  const view = () => (
    <Solid.Show when={asError(current().error)} keyed>
      {(error) => (
        <ErrorView
          error={error}
          reset={() => {}}
          info={{ componentStack: '' }}
        />
      )}
    </Solid.Show>
  )
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(view, 'errorComponent')
    : view()
}

export const Outlet = () => {
  if (process.env.NODE_ENV !== 'production') {
    const nonRouteComponent = Solid.useContext(nonRouteComponentContext!)
    if (nonRouteComponent) {
      console.warn(
        `Warning: An <Outlet /> was rendered inside a ${nonRouteComponent}. <Outlet /> should only be rendered inside a route component.`,
      )
    }
  }

  const router = useRouter()
  const nearestParentMatch = Solid.useContext(nearestMatchContext)
  if (nearestParentMatch[3 /* isFailureView */]) {
    return null
  }
  const parentMatch = nearestParentMatch[1 /* match */]
  const routeId = nearestParentMatch[0 /* route id */]
  const route = router.routesById[routeId()!]!

  // The child route, or a number for the kind of failure that this route
  // displays in its place.
  const outlet = () => {
    const parent = parentMatch()
    const next = parent && router.stores.published.get()[parent.index + 1]
    return parent?._notFound
      ? 1
      : parent?._error
        ? 2
        : // A route that failed itself gives up the pages below it.
          (!parent?.error || next?.status !== 'pending') && next?.routeId
  }

  return (
    <Solid.Show when={outlet()} keyed>
      {(child: string | number) => {
        if (typeof child !== 'string') {
          const fallback = (
            <nearestMatchContext.Provider
              value={[routeId, parentMatch, nearestParentMatch[2], true]}
            >
              {renderFallback(router, parentMatch as () => AnyRouteMatch)}
            </nearestMatchContext.Provider>
          )
          // The root's outlet restores scroll like the page it replaces.
          return renderScrollRestoration
            ? [fallback, renderScrollRestoration(router, route, true)]
            : fallback
        }
        return route.isRoot ? (
          <Solid.Suspense
            fallback={renderPendingComponent(
              router.options.defaultPendingComponent,
            )}
          >
            {matchView(child)}
          </Solid.Suspense>
        ) : (
          matchView(child)
        )
      }}
    </Solid.Show>
  )
}
