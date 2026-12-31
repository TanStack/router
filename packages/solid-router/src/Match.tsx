import * as Solid from 'solid-js'
import { _getFallbackComponent, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from 'solid-js/web'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { CatchNotFound, DefaultGlobalNotFound, getNotFound } from './not-found'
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
  NotFoundError,
  NotFoundRouteProps,
  RootRouteOptions,
} from '@tanstack/router-core'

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

function matchView(routeId: string) {
  const router = useRouter()

  const route = router.routesById[routeId]!
  let currentMatch: () => AnyRouteMatch
  if (isServer ?? router.isServer) {
    const match = router.stores.byRoute.get(route.id)!.get()!
    currentMatch = () => match
  } else {
    currentMatch = Solid.createMemo(
      () =>
        router.stores.published
          .get()
          .find((match) => match.routeId === routeId)!,
    )
  }
  const nearestMatch = [() => routeId, currentMatch] as const

  // Lazy route option mutations become observable with the next client match
  // publication. Server stores are non-reactive and options load before render.
  const routeOptions =
    (isServer ?? router.isServer)
      ? () => route.options
      : () => {
          currentMatch()
          return route.options
        }

  const renderPending = () => {
    const component = () =>
      routeOptions().pendingComponent ?? router.options.defaultPendingComponent
    if (process.env.NODE_ENV !== 'production') {
      return renderInNonRouteComponentContext(
        () => <Dynamic component={component()} />,
        'pendingComponent',
      )
    }
    return <Dynamic component={component()} />
  }

  const routeErrorComponent = () =>
    routeOptions().errorComponent ?? router.options.defaultErrorComponent

  const routeNotFoundComponent = () =>
    routeOptions().notFoundComponent ??
    (route.isRoot ? router.options.notFoundRoute?.options.component : undefined)

  const resolvedNoSsr = () =>
    currentMatch().ssr === false || currentMatch().ssr === 'data-only'

  const shouldSkipSuspenseFallback = () =>
    (isServer ?? router.isServer)
      ? resolvedNoSsr()
      : currentMatch().ssr === 'data-only'

  const ShellComponent = route.isRoot
    ? ((route.options as RootRouteOptions).shellComponent ?? SafeFragment)
    : SafeFragment

  const MatchContent = () => (
    <Solid.Show when={currentMatch().status} keyed>
      {renderStatus}
    </Solid.Show>
  )

  return (
    <ShellComponent>
      <nearestMatchContext.Provider value={nearestMatch}>
        <Solid.Suspense
          // Data-only SSR already renders the inner fallback.
          fallback={shouldSkipSuspenseFallback() ? undefined : renderPending()}
        >
          <Dynamic
            component={routeErrorComponent() ? CatchBoundary : SafeFragment}
            getResetKey={currentMatch}
            errorComponent={routeErrorComponent()}
            onCatch={(error: Error) => {
              // Forward not found errors (we don't want to show the error component for these)
              const notFoundError = getNotFound(error)
              if (notFoundError) {
                throw notFoundError
              }
              if (process.env.NODE_ENV !== 'production') {
                console.warn(`Warning: Error in route match: ${route.id}`)
              }
              ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(error)
            }}
          >
            <Dynamic
              component={
                routeNotFoundComponent() ? CatchNotFound : SafeFragment
              }
              fallback={(notFoundError: NotFoundError) => {
                if ((notFoundError.routeId ??= route.id) !== route.id) {
                  throw notFoundError
                }
                const props = notFoundError as NotFoundRouteProps
                return process.env.NODE_ENV !== 'production' ? (
                  renderInNonRouteComponentContext(
                    () => (
                      <Dynamic
                        component={routeNotFoundComponent()}
                        {...props}
                      />
                    ),
                    'notFoundComponent',
                  )
                ) : (
                  <Dynamic component={routeNotFoundComponent()} {...props} />
                )
              }}
            >
              <Solid.Show when={resolvedNoSsr()} fallback={<MatchContent />}>
                <ClientOnly fallback={renderPending()}>
                  <MatchContent />
                </ClientOnly>
              </Solid.Show>
            </Dynamic>
          </Dynamic>
        </Solid.Suspense>
      </nearestMatchContext.Provider>

      {renderScrollRestoration?.(router, route)}
    </ShellComponent>
  )

  function renderStatus(status: AnyRouteMatch['status']) {
    if (status === 'pending') {
      return renderPending()
    }
    if (status !== 'success') {
      return renderFallback(router, currentMatch)
    }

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

function renderFallback(router: AnyRouter, current: () => AnyRouteMatch) {
  const match = current()
  const Component = _getFallbackComponent(router, match)
  if (match.status === 'notFound' || match._notFound) {
    if (!Component) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Warning: A notFoundError was encountered on the route with ID "${match.routeId}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
        )
      }
      return <DefaultGlobalNotFound />
    }
    const render = () => (
      <Component {...(current().error as NotFoundRouteProps)} />
    )
    return process.env.NODE_ENV !== 'production'
      ? renderInNonRouteComponentContext(render, 'notFoundComponent')
      : render()
  }
  if (
    !Component &&
    !(isServer ?? router.isServer) &&
    router.options.disableGlobalCatchBoundary
  ) {
    throw match.error
  }
  const ErrorView = Component || ErrorComponent
  const render = () => (
    // Like an error boundary, one view displays one error: a component may
    // read its props once.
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
    ? renderInNonRouteComponentContext(render, 'errorComponent')
    : render()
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
  if (nearestParentMatch[2 /* isFailureView */]) {
    return null
  }
  const parentMatch = nearestParentMatch[1 /* match */]
  const routeId = nearestParentMatch[0 /* route id */]
  const route = router.routesById[routeId()!]!

  // The child route, or a number for the kind of failure that this route
  // displays in its place.
  const outlet = () => {
    const parent = parentMatch()
    return (
      parent &&
      (parent._notFound
        ? 1
        : parent._error
          ? 2
          : // A route that failed itself gives up the pages below it.
            (!parent.error ||
              router.stores.published.get()[parent.index + 1]?.status !==
                'pending') &&
            router.stores.ids.get()[parent.index + 1])
    )
  }

  return (
    <Solid.Show when={outlet()} keyed>
      {(child: string | number) => {
        if (typeof child !== 'string') {
          const fallback = (
            <nearestMatchContext.Provider value={[routeId, parentMatch, true]}>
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
            fallback={(() => {
              if (process.env.NODE_ENV !== 'production') {
                return renderInNonRouteComponentContext(
                  () => (
                    <Dynamic
                      component={router.options.defaultPendingComponent}
                    />
                  ),
                  'pendingComponent',
                )
              }
              return (
                <Dynamic component={router.options.defaultPendingComponent} />
              )
            })()}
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
