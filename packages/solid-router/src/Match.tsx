import * as Solid from 'solid-js'
import {
  _getFallbackComponent,
  isNotFoundMatch,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from 'solid-js/web'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { CatchNotFound, DefaultGlobalNotFound, getNotFound } from './not-found'
import { nearestMatchContext } from './matchContext'
import { SafeFragment } from './SafeFragment'
import { ScrollRestoration } from './scroll-restoration'
import { ClientOnly } from './ClientOnly'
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
    : (router: AnyRouter, route: AnyRoute, match: AnyRouteMatch) =>
        (isServer ?? router.isServer) &&
        router.options.scrollRestoration &&
        (route.parentRoute?.id === rootRouteId ||
          (route.isRoot &&
            (match._error ||
              isNotFoundMatch(match) ||
              match.status === 'error'))) ? (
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
              if (currentMatch()._error || currentMatch().status === 'error') {
                throw error
              }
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
                if (
                  isNotFoundMatch(currentMatch()) ||
                  (notFoundError.routeId ??= route.id) !== route.id
                ) {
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
        {renderScrollRestoration?.(router, route, currentMatch())}
      </nearestMatchContext.Provider>
    </ShellComponent>
  )

  function renderStatus(status: AnyRouteMatch['status']) {
    if (status === 'pending') {
      return renderPending()
    }
    if (status !== 'success') {
      return (
        <Solid.Show when={currentMatch().id} keyed>
          {(_id) => renderFallback(router, currentMatch)}
        </Solid.Show>
      )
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
  if (isNotFoundMatch(match)) {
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
  // Match Solid.ErrorBoundary without changing the value exposed by the router.
  const error = () => {
    const thrown = current().error
    return thrown instanceof Error
      ? thrown
      : new Error(typeof thrown === 'string' ? thrown : 'Unknown error', {
          cause: thrown,
        })
  }
  const ErrorView = Component || ErrorComponent
  const render = () => (
    <ErrorView error={error()} reset={() => {}} info={{ componentStack: '' }} />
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
  const parentMatch = nearestParentMatch[1 /* match */]
  const routeId = nearestParentMatch[0 /* route id */]
  const route = router.routesById[routeId()!]!

  const childRouteId = () => {
    const parent = parentMatch()
    if (parent && !parent._notFound && !parent._error) {
      return router.stores.ids.get()[parent.index + 1]
    }
    return
  }

  return (
    <Solid.Show
      when={childRouteId()}
      keyed
      fallback={
        parentMatch()?._notFound || parentMatch()?._error
          ? renderFallback(router, () => parentMatch()!)
          : undefined
      }
    >
      {(child: string) => {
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
