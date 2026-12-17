import * as Solid from 'solid-js'
import {
  _findFirstRouteMatch,
  _getLoadFallback,
  _getPendingComponent,
  _getTerminalKind,
  replaceEqualDeep,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { createDynamic } from 'solid-js/web'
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
  RootRouteOptions,
} from '@tanstack/router-core'
import type { RouteComponent } from './route'

// Keep the client constant undefined so the server-only script can be dropped.
const renderScrollRestoration =
  isServer === false
    ? undefined
    : (router: AnyRouter, route: AnyRoute, match: () => AnyRouteMatch) =>
        (isServer ?? router.isServer) &&
        (route.parentRoute?.id === rootRouteId ||
          (route.isRoot &&
            (match()._fallback || match().status === 'error'))) &&
        router.options.scrollRestoration ? (
          <ScrollRestoration />
        ) : null

function renderPending(component: () => RouteComponent | undefined) {
  if (process.env.NODE_ENV !== 'production') {
    return renderInNonRouteComponentContext(
      () => createDynamic(component, {}),
      'pendingComponent',
    )
  }
  return createDynamic(component, {})
}

type NotFoundKey = readonly [
  component: AnyRoute['options']['notFoundComponent'],
  data: unknown,
]

function renderLoadFallback(
  router: AnyRouter,
  route: AnyRoute,
  currentMatch: () => AnyRouteMatch | undefined,
  notFound: boolean,
) {
  if (!notFound) {
    // Show invokes its keyed child untracked. Follow errors within this key.
    const renderLoadError = () => {
      const match = currentMatch()!
      const configured = _getLoadFallback(route, false, match, router)
      if (
        !configured &&
        router.options.disableGlobalCatchBoundary &&
        !(isServer ?? router.isServer)
      ) {
        throw match.error
      }
      const Component = configured || ErrorComponent
      const thrown = match.error
      // Match Solid's normalization without changing the original match payload.
      const error =
        thrown instanceof Error
          ? thrown
          : new Error(typeof thrown === 'string' ? thrown : 'Unknown error', {
              cause: thrown,
            })
      // A recorded load failure has no render boundary to reset.
      const render = () => <Component error={error} reset={() => {}} />
      return process.env.NODE_ENV !== 'production'
        ? renderInNonRouteComponentContext(render, 'errorComponent')
        : render()
    }
    return <>{renderLoadError()}</>
  }

  const component = (match: AnyRouteMatch) =>
    _getLoadFallback(route, true, match, router)
  if (isServer ?? router.isServer) {
    const match = currentMatch()!
    return renderRouteNotFound(route, component(match), match.error)
  }
  // Only a different view or data should remount the 404. Read the rest of
  // the original throw without subscribing the view to each publication.
  const key = Solid.createMemo((prev) => {
    const match = currentMatch()!
    return replaceEqualDeep<NotFoundKey>(prev, [
      component(match),
      (match.error as NotFoundError)?.data,
    ])
  })
  return (
    <>
      {renderRouteNotFound(route, key()[0], Solid.untrack(currentMatch)!.error)}
    </>
  )
}

function keyed<T extends string | number>(
  key: () => T | undefined,
  render: (key: T) => Solid.JSX.Element,
) {
  return (
    <Solid.Show when={key()} keyed>
      {render}
    </Solid.Show>
  )
}

export const Match = (props: { routeId: string }) =>
  renderMatch(() => props.routeId)

export function renderMatch(routeId: () => string | undefined) {
  return keyed(routeId, matchView)
}

function matchView(routeId: string) {
  const router = useRouter()

  const route = router.routesById[routeId]!
  let currentMatch: () => AnyRouteMatch
  if (isServer ?? router.isServer) {
    const match =
      routeId === router.options.notFoundRoute?.id
        ? _findFirstRouteMatch(router.stores.published.get(), routeId)!
        : router.stores.byRoute.get(route.id)!.get()!
    currentMatch = () => match
  } else {
    currentMatch = Solid.createMemo(
      () => _findFirstRouteMatch(router.stores.published.get(), routeId)!,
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

  const pending = () =>
    renderPending(() => _getPendingComponent(routeOptions(), router))

  const routeErrorComponent = () =>
    routeOptions().errorComponent ?? router.options.defaultErrorComponent

  const routeNotFoundComponent = () =>
    routeOptions().notFoundComponent ??
    (route.isRoot ? router.options.notFoundRoute?.options.component : undefined)

  const dataOnly = () => currentMatch().ssr === 'data-only'
  const resolvedNoSsr = () => currentMatch().ssr === false || dataOnly()
  const shouldSkipSuspenseFallback =
    (isServer ?? router.isServer) ? resolvedNoSsr : dataOnly

  const ShellComponent = route.isRoot
    ? ((route.options as RootRouteOptions).shellComponent ?? SafeFragment)
    : SafeFragment

  const content = {
    get fallback() {
      return pending()
    },
    get children() {
      return keyed(() => currentMatch().status, renderStatus)
    },
  }

  const withNotFound = () =>
    createDynamic(
      () => (routeNotFoundComponent() ? CatchNotFound : SafeFragment),
      {
        fallback(error: NotFoundError) {
          if (
            _getTerminalKind(currentMatch()) === 404 ||
            (error.routeId && error.routeId !== route.id)
          ) {
            throw error
          }
          return renderRouteNotFound(route, routeNotFoundComponent(), error)
        },
        get children() {
          return createDynamic(
            () => (resolvedNoSsr() ? ClientOnly : SafeFragment),
            content,
          )
        },
      },
    )

  const renderBoundaries = () =>
    createDynamic(
      () => (routeErrorComponent() ? CatchBoundary : SafeFragment),
      {
        getResetKey: currentMatch,
        get errorComponent() {
          return routeErrorComponent()
        },
        onCatch(error: Error) {
          // Only a not-found handler can claim an untargeted miss.
          const match = currentMatch()
          if (getNotFound(error) || _getTerminalKind(match) === 500) {
            throw error
          }
          if (process.env.NODE_ENV !== 'production') {
            console.warn(`Warning: Error in route match: ${route.id}`)
          }
          ;(route.options.onCatch ?? router.options.defaultOnCatch)?.(error)
        },
        get children() {
          return withNotFound()
        },
      },
    )

  return (
    <ShellComponent>
      <nearestMatchContext.Provider value={nearestMatch}>
        <Solid.Suspense
          // Data-only SSR already renders the inner fallback.
          fallback={shouldSkipSuspenseFallback() ? undefined : pending()}
        >
          {renderBoundaries()}
        </Solid.Suspense>
        {/* Keep the server-only script in the provider's hydration scope. */}
        {renderScrollRestoration?.(router, route, currentMatch)}
      </nearestMatchContext.Provider>
    </ShellComponent>
  )

  function renderStatus(status: AnyRouteMatch['status']) {
    if (status === 'pending') {
      return pending()
    }
    if (status !== 'success') {
      return renderLoadFallback(
        router,
        route,
        currentMatch,
        status === 'notFound',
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

    return keyed(componentKey, (_key) => {
      const Comp =
        route.options.component ?? router.options.defaultComponent ?? Outlet
      return <Comp />
    })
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
  const [routeId, parentMatch] = Solid.useContext(nearestMatchContext)
  const route = router.routesById[routeId()!]!

  // Route IDs are strings; numeric fallback keys cannot collide with them.
  const outletKey = (): string | 404 | 500 | undefined => {
    const parent = parentMatch()
    if (parent?._notFound) {
      return 404
    }
    if (parent?.status === 'success') {
      return parent._fallback ? 500 : router.stores.ids.get()[parent.index + 1]
    }
    return
  }

  return keyed(outletKey, (child) => {
    if (typeof child === 'number') {
      if (
        !(isServer ?? router.isServer) &&
        Solid.sharedConfig.context &&
        !parentMatch()!._fallback
      ) {
        // A shell can match the layout without rendering this URL's 404.
        return (
          <ClientOnly>
            {renderLoadFallback(router, route, parentMatch, true)}
          </ClientOnly>
        )
      }
      return renderLoadFallback(router, route, parentMatch, child === 404)
    }
    return route.isRoot ? (
      <Solid.Suspense
        fallback={renderPending(() => router.options.defaultPendingComponent)}
      >
        {matchView(child)}
      </Solid.Suspense>
    ) : (
      matchView(child)
    )
  })
}
