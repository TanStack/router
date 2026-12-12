import * as Vue from 'vue'
import { isNotFound, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouterStore } from './routerStores'
import { CatchBoundary } from './CatchBoundary'
import { ClientOnly } from './ClientOnly'
import { useRouter } from './useRouter'
import { CatchNotFound } from './not-found'
import { provideLinkLocation, routeIdContext } from './matchContext'
import { renderRouteNotFound } from './renderRouteNotFound'
import { ScrollRestoration } from './scroll-restoration'
import {
  nonRouteComponentContext,
  renderInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type { VNode } from 'vue'
import type {
  AnyRoute,
  AnyRouteMatch,
  RootRouteOptions,
} from '@tanstack/router-core'

export const Match = Vue.defineComponent({
  name: 'Match',
  props: {
    routeId: {
      type: String,
      required: true,
    },
  },
  setup(props) {
    const router = useRouter()

    const routeId = props.routeId

    const activeMatch = useRouterStore(
      router,
      router.stores.published,
      (matches) => matches.find((match) => match.routeId === routeId),
    )
    // Provide routeId context (stable string) for children.
    // Outlet and useMatch consume this.
    Vue.provide(routeIdContext, routeId)
    // This match's links hold their location while a navigation leaves it.
    // Server links read the live location.
    if (!(isServer ?? router.isServer)) {
      provideLinkLocation(router, routeId)
    }

    return (): VNode | null => {
      const match = activeMatch.value
      if (!match) {
        return null
      }
      const route: AnyRoute = router.routesById[routeId]
      const PendingComponent =
        route.options.pendingComponent ?? router.options.defaultPendingComponent
      const pendingElement = PendingComponent
        ? process.env.NODE_ENV !== 'production'
          ? renderInNonRouteComponentContext(
              PendingComponent,
              undefined,
              'pendingComponent',
            )
          : Vue.h(PendingComponent)
        : undefined
      const routeErrorComponent =
        route.options.errorComponent ?? router.options.defaultErrorComponent
      const routeOnCatch =
        route.options.onCatch ?? router.options.defaultOnCatch
      const routeNotFoundComponent =
        route.options.notFoundComponent ??
        (route.isRoot && router.options.notFoundRoute?.options.component)
      const ShellComponent = route.isRoot
        ? ((route.options as RootRouteOptions).shellComponent as any)
        : undefined
      const resolvedNoSsr = match.ssr === false || match.ssr === 'data-only'

      const renderMatchContent = (): VNode => {
        const matchInner = Vue.h(MatchInner, { match })

        let content: VNode = resolvedNoSsr
          ? Vue.h(
              ClientOnly,
              {
                fallback: pendingElement,
              },
              {
                default: () => matchInner,
              },
            )
          : matchInner

        // Wrap in NotFound boundary if needed
        if (routeNotFoundComponent) {
          content = Vue.h(CatchNotFound, {
            fallback: (error: any) => {
              error.routeId ??= routeId

              if (error.routeId !== routeId) {
                throw error
              }

              return process.env.NODE_ENV !== 'production'
                ? renderInNonRouteComponentContext(
                    routeNotFoundComponent,
                    error,
                    'notFoundComponent',
                  )
                : Vue.h(routeNotFoundComponent, error)
            },
            children: content,
          })
        }

        // Wrap in error boundary if needed
        if (routeErrorComponent) {
          content = CatchBoundary({
            getResetKey: () => match,
            errorComponent: routeErrorComponent,
            onCatch: (error: unknown) => {
              // Forward not found errors (we don't want to show the error component for these)
              if (isNotFound(error)) {
                error.routeId ??= routeId
                throw error
              }
              if (process.env.NODE_ENV !== 'production') {
                console.warn(`Warning: Error in route match: ${match.id}`)
              }
              routeOnCatch?.(error)
            },
            children: content,
          })
        }

        if (route.parentRoute?.id !== rootRouteId) {
          return content
        }

        return Vue.h(Vue.Fragment, null, [
          content,
          (isServer ?? router.isServer) && router.options.scrollRestoration
            ? Vue.h(ScrollRestoration)
            : null,
        ])
      }

      if (!ShellComponent) {
        return renderMatchContent()
      }

      return Vue.h(ShellComponent, null, {
        // Important: return a fresh VNode on each slot invocation so that shell
        // components can re-render without reusing a cached VNode instance.
        default: () => renderMatchContent(),
      })
    }
  },
})

function MatchInner({ match }: { match: AnyRouteMatch }): VNode | null {
  const router = useRouter()
  const route: AnyRoute = router.routesById[match.routeId]
  const remountFn =
    route.options.remountDeps ?? router.options.defaultRemountDeps

  const remountKey = remountFn
    ? JSON.stringify(
        remountFn({
          routeId: match.routeId,
          loaderDeps: match.loaderDeps,
          params: match._strictParams,
          search: match._strictSearch,
        }),
      )
    : undefined

  if (match.status === 'notFound') {
    return renderRouteNotFound(router, route, match.error)
  }

  if (match.status === 'error') {
    // Check if this route or any parent has an error component
    const RouteErrorComponent =
      route.options.errorComponent ?? router.options.defaultErrorComponent

    // If this route has an error component, render it directly
    // This is more reliable than relying on Vue's error boundary
    if (RouteErrorComponent) {
      const errorProps = {
        error: match.error,
        reset: () => {
          router.invalidate()
        },
        info: {
          componentStack: '',
        },
      }
      return process.env.NODE_ENV !== 'production'
        ? renderInNonRouteComponentContext(
            RouteErrorComponent,
            errorProps,
            'errorComponent',
          )
        : Vue.h(RouteErrorComponent, errorProps)
    }

    // If there's no error component for this route, throw the error
    // so it can bubble up to the nearest parent with an error component
    throw match.error
  }

  if (match.status === 'pending') {
    // In Vue, we render the pending component directly instead of throwing a promise
    // because Vue's Suspense doesn't catch thrown promises like React does
    const PendingComponent =
      route.options.pendingComponent ?? router.options.defaultPendingComponent

    if (PendingComponent) {
      return process.env.NODE_ENV !== 'production'
        ? renderInNonRouteComponentContext(
            PendingComponent,
            undefined,
            'pendingComponent',
          )
        : Vue.h(PendingComponent)
    }

    // If no pending component, return null while loading
    return null
  }

  const Comp = route.options.component ?? router.options.defaultComponent
  return Vue.h(
    Comp ?? Outlet,
    remountKey !== undefined ? { key: remountKey } : undefined,
  )
}

export const Outlet = Vue.defineComponent({
  name: 'Outlet',
  setup() {
    if (process.env.NODE_ENV !== 'production') {
      const nonRouteComponent = Vue.inject(nonRouteComponentContext!, undefined)
      if (nonRouteComponent) {
        Vue.watch(
          nonRouteComponent,
          (component) => {
            console.warn(
              `Warning: An <Outlet /> was rendered inside a ${component}. <Outlet /> should only be rendered inside a route component.`,
            )
          },
          { immediate: true },
        )
      }
    }

    const router = useRouter()
    const parentRouteId = Vue.inject(routeIdContext)!

    const outlet = useRouterStore(
      router,
      router.stores.published,
      (matches) => {
        const parent = matches.find((match) => match.routeId === parentRouteId)
        return (
          parent &&
          (parent._notFound ? parent : matches[parent.index + 1]?.routeId)
        )
      },
    )

    return (): VNode | null => {
      const child = outlet.value
      if (typeof child === 'object') {
        return renderRouteNotFound(
          router,
          router.routesById[parentRouteId],
          child.error,
        )
      }
      if (!child) {
        return null
      }

      const nextMatch = Vue.h(Match, {
        routeId: child,
        key: child,
      })

      // Note: We intentionally do NOT wrap in Suspense here.
      // The top-level Suspense in Matches already covers the root.
      // The old code compared matchId (e.g. "__root__/") with rootRouteId ("__root__")
      // which never matched, so this Suspense was effectively dead code.
      // With routeId-based lookup, parentRouteId === rootRouteId would match,
      // causing a double-Suspense that corrupts Vue's DOM during updates.
      return nextMatch
    }
  },
})
