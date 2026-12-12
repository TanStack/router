import * as Solid from 'solid-js'
import { rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from 'solid-js/web'
import { CatchBoundary } from './CatchBoundary'
import { markSsrBoundaryError } from './ssrBoundaryErrors'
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
  AnyRouter,
  RootRouteOptions,
} from '@tanstack/router-core'

function renderPending(getComponent: () => any) {
  return process.env.NODE_ENV !== 'production' ? (
    renderInNonRouteComponentContext(
      () => <Dynamic component={getComponent()} />,
      'pendingComponent',
    )
  ) : (
    <Dynamic component={getComponent()} />
  )
}

function wrapNotFound(
  router: AnyRouter,
  route: AnyRoute,
  track: () => unknown,
  children: () => Solid.JSX.Element,
  isOutlet?: boolean,
) {
  const getNotFoundComponent = () => {
    track()
    return route.isRoot
      ? (route.options.notFoundComponent ??
          router.options.notFoundRoute?.options.component)
      : route.options.notFoundComponent
  }
  return (
    <Dynamic
      component={getNotFoundComponent() ? CatchNotFound : SafeFragment}
      fallback={(notFoundError: any) => {
        let ids
        if (
          notFoundError.routeId &&
          (isOutlet
            ? !route.isRoot &&
              (ids = router.stores.ids.get()).indexOf(notFoundError.routeId) <=
                ids.indexOf(route.id)
            : notFoundError.routeId !== route.id)
        ) {
          throw notFoundError
        }
        const component = getNotFoundComponent()
        return process.env.NODE_ENV !== 'production' ? (
          renderInNonRouteComponentContext(
            () => (
              <Dynamic
                component={component}
                {...notFoundError}
                routeId={route.id}
              />
            ),
            'notFoundComponent',
          )
        ) : (
          <Dynamic
            component={component}
            {...notFoundError}
            routeId={route.id}
          />
        )
      }}
    >
      {children()}
    </Dynamic>
  )
}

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

function hasErrorBoundary(router: AnyRouter, routeId: string) {
  return Boolean(
    router.routesById[routeId]?.options.errorComponent ??
    router.options.defaultErrorComponent,
  )
}

function resolveHydratedError(
  router: AnyRouter,
  start: number,
  error: Error,
): Error {
  if (!Solid.sharedConfig.context || getNotFound(error)) {
    return error
  }
  const matches = router.stores.matches.get()
  for (let i = start; i < matches.length; i++) {
    const m = matches[i]!
    if (
      m.ssr === false ||
      m.ssr === 'data-only' ||
      (i > start && hasErrorBoundary(router, m.routeId))
    ) {
      break
    }
    if (m.status === 'error') {
      const thrown = m.error
      const normalized =
        thrown instanceof Error
          ? thrown
          : new Error(typeof thrown === 'string' ? thrown : 'Unknown error', {
              cause: thrown,
            })
      return normalized.message === error.message &&
        normalized.name === error.name
        ? normalized
        : error
    }
    if (m.status !== 'success' || m._notFound) {
      break
    }
  }
  return error
}

export const Match = (props: { routeId: string }) => {
  const router = useRouter()

  const currentMatch = Solid.createMemo(
    () => router.stores.byRoute.get(props.routeId)!.get()!,
  )

  const nearestMatch = [() => props.routeId, currentMatch] as const

  const route: AnyRoute = router.routesById[props.routeId]

  // Lazy route option mutations become observable with the next client match
  // publication. Server stores are non-reactive and options load before render.
  const routeOptions =
    (isServer ?? router.isServer)
      ? () => route.options
      : () => {
          currentMatch()
          return route.options
        }

  const resolvePendingComponent = () =>
    routeOptions().pendingComponent ?? router.options.defaultPendingComponent

  const routeErrorComponent = () =>
    routeOptions().errorComponent ?? router.options.defaultErrorComponent

  const resolvedNoSsr = () =>
    currentMatch().ssr === false || currentMatch().ssr === 'data-only'

  const ShellComponent = route.isRoot
    ? ((route.options as RootRouteOptions).shellComponent ?? SafeFragment)
    : SafeFragment

  const MatchContent = () => (
    <Solid.Show
      when={currentMatch().status !== 'pending'}
      fallback={renderPending(resolvePendingComponent)}
    >
      <MatchInner />
    </Solid.Show>
  )

  const resolveError =
    (isServer ?? router.isServer)
      ? undefined
      : (error: Error) =>
          resolveHydratedError(router, currentMatch().index, error)

  const useCatchBoundary = () =>
    Boolean(
      routeErrorComponent() ||
      (!router.options.disableGlobalCatchBoundary &&
        currentMatch().status === 'error' &&
        !((isServer ?? router.isServer) && resolvedNoSsr()) &&
        !router.stores.ids
          .get()
          .slice(0, currentMatch().index)
          .some((id) => hasErrorBoundary(router, id))),
    )

  return (
    <ShellComponent>
      <nearestMatchContext.Provider value={nearestMatch}>
        <Solid.Suspense
          fallback={
            // Data-only SSR renders the inner fallback on the server, so
            // avoid adding an extra suspense fallback on the client.
            (
              (isServer ?? router.isServer)
                ? resolvedNoSsr()
                : currentMatch().ssr === 'data-only'
            )
              ? undefined
              : renderPending(resolvePendingComponent)
          }
        >
          <Dynamic
            component={useCatchBoundary() ? CatchBoundary : SafeFragment}
            getResetKey={currentMatch}
            errorComponent={(routeErrorComponent() || undefined) as any}
            resolveError={resolveError}
            onCatch={(error: Error) => {
              // Forward not found errors (we don't want to show the error component for these)
              const notFoundError = getNotFound(error)
              if (notFoundError) {
                throw notFoundError
              }
              if (!(isServer ?? router.isServer)) {
                if (process.env.NODE_ENV !== 'production') {
                  console.warn(
                    `Warning: Error in route match: ${currentMatch().routeId}`,
                  )
                }
                ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(
                  error,
                )
              }
            }}
          >
            {wrapNotFound(router, route, routeOptions, () => (
              <Solid.Show when={resolvedNoSsr()} fallback={<MatchContent />}>
                <ClientOnly fallback={renderPending(resolvePendingComponent)}>
                  <MatchContent />
                </ClientOnly>
              </Solid.Show>
            ))}
          </Dynamic>
        </Solid.Suspense>
      </nearestMatchContext.Provider>

      {renderScrollRestoration?.(router, route)}
    </ShellComponent>
  )
}

export const MatchInner = (): any => {
  const router = useRouter()
  const [routeId, match] = Solid.useContext(nearestMatchContext)
  const route = router.routesById[routeId()!]!

  const componentKey = () => {
    const current = match()!
    const remount =
      route.options.remountDeps ?? router.options.defaultRemountDeps
    if (!remount) {
      return routeId()
    }
    return (
      JSON.stringify(
        remount({
          routeId: routeId()!,
          loaderDeps: current.loaderDeps,
          params: current._strictParams,
          search: current._strictSearch,
        }),
      ) ?? routeId()
    )
  }

  return (
    <Solid.Switch
      fallback={
        <Solid.Show when={componentKey()} keyed>
          {(_key) => {
            const Comp =
              route.options.component ?? router.options.defaultComponent
            return Comp ? <Comp /> : <Outlet />
          }}
        </Solid.Show>
      }
    >
      <Solid.Match when={match()!.status === 'notFound'}>
        {(_) => renderRouteNotFound(router, route, match()!.error)}
      </Solid.Match>
      <Solid.Match when={match()!.status === 'error'}>
        {(_) => {
          const error = match()!.error
          if (isServer ?? router.isServer) {
            markSsrBoundaryError(error)
          }
          throw error
        }}
      </Solid.Match>
    </Solid.Switch>
  )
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
  const [routeId, parentMatch] = Solid.useContext(nearestMatchContext)
  const route = router.routesById[routeId()!]!

  const trackParent = (isServer ?? router.isServer) ? () => {} : parentMatch

  const childRouteId = () => {
    if (parentMatch()!._notFound) {
      return
    }
    const ids = router.stores.ids.get()
    return ids[ids.indexOf(routeId()!) + 1]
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
      {(_routeKey: string) => {
        const child = wrapNotFound(
          router,
          route,
          trackParent,
          () => <Match routeId={childRouteId()!} />,
          true,
        )
        return route.isRoot ? (
          <Solid.Suspense
            fallback={renderPending(
              () => router.options.defaultPendingComponent,
            )}
          >
            {child}
          </Solid.Suspense>
        ) : (
          child
        )
      }}
    </Solid.Show>
  )
}
