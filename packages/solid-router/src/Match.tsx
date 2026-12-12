import * as Solid from 'solid-js'
import { rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from 'solid-js/web'
import { CatchBoundary, ErrorComponent } from './CatchBoundary'
import { useRouter } from './useRouter'
import { CatchNotFound, getNotFound } from './not-found'
import { nearestMatchContext } from './matchContext'
import { SafeFragment } from './SafeFragment'
import { renderRouteNotFound } from './renderRouteNotFound'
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
    : (router: AnyRouter, route: AnyRoute) =>
        (isServer ?? router.isServer) &&
        route.parentRoute?.id === rootRouteId &&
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
    <Solid.Show
      when={currentMatch().status !== 'pending'}
      fallback={renderPending()}
    >
      <MatchInner />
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
                notFoundError.routeId ??= route.id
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

  function MatchInner() {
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
      <Solid.Switch>
        <Solid.Match when={currentMatch().status === 'notFound'}>
          {(_) => renderRouteNotFound(router, route, currentMatch().error)}
        </Solid.Match>
        <Solid.Match when={currentMatch().status === 'error'}>
          {(_) => {
            if (isServer ?? router.isServer) {
              // Match Solid.ErrorBoundary's normalization without changing router state.
              const thrown = currentMatch().error
              const error =
                thrown instanceof Error
                  ? thrown
                  : new Error(
                      typeof thrown === 'string' ? thrown : 'Unknown error',
                      {
                        cause: thrown,
                      },
                    )
              const RouteErrorComponent =
                (route.options.errorComponent ??
                  router.options.defaultErrorComponent) ||
                ErrorComponent

              return process.env.NODE_ENV !== 'production' ? (
                renderInNonRouteComponentContext(
                  () => (
                    <RouteErrorComponent
                      error={error}
                      info={{
                        componentStack: '',
                      }}
                    />
                  ),
                  'errorComponent',
                )
              ) : (
                <RouteErrorComponent
                  error={error}
                  info={{
                    componentStack: '',
                  }}
                />
              )
            }

            throw currentMatch().error
          }}
        </Solid.Match>
        <Solid.Match when={currentMatch().status === 'success'}>
          <Solid.Show when={componentKey()} keyed>
            {(_key) => {
              const Comp =
                route.options.component ??
                router.options.defaultComponent ??
                Outlet
              return <Comp />
            }}
          </Solid.Show>
        </Solid.Match>
      </Solid.Switch>
    )
  }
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
    if (parent && !parent._notFound) {
      return router.stores.ids.get()[parent.index + 1]
    }
    return
  }

  return (
    <Solid.Show
      when={childRouteId()}
      keyed
      fallback={
        parentMatch()!._notFound
          ? renderRouteNotFound(router, route, parentMatch()!.error)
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
