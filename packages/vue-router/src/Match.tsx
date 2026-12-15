import * as Vue from 'vue'
import {
  _getServerErrorBoundary,
  isNotFound,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { useSelector } from '@tanstack/vue-store'
import { CatchBoundary } from './CatchBoundary'
import { ClientOnly } from './ClientOnly'
import { useRouter } from './useRouter'
import { CatchNotFound } from './not-found'
import { provideLinkLocation, routeIdContext } from './matchContext'
import { renderRouteNotFound } from './renderRouteNotFound'
import { ScriptOnce } from './ScriptOnce'
import {
  nonRouteComponentContext,
  renderInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type { VNode } from 'vue'
import type {
  AnyRoute,
  AnyRouter,
  RootRouteOptions,
} from '@tanstack/router-core'

function renderPending(router: AnyRouter, route: AnyRoute | undefined) {
  const PendingComponent =
    route?.options.pendingComponent ?? router.options.defaultPendingComponent
  if (!PendingComponent) {
    return null
  }
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(
        PendingComponent,
        undefined,
        'pendingComponent',
      )
    : Vue.h(PendingComponent)
}

function wrapNotFound(
  router: AnyRouter,
  route: AnyRoute | undefined,
  renderChildren: () => VNode,
  isOutlet?: boolean,
): () => VNode {
  const NotFound = route?.isRoot
    ? (route.options.notFoundComponent ??
      router.options.notFoundRoute?.options.component)
    : route?.options.notFoundComponent
  if (!NotFound) {
    return renderChildren
  }
  return () =>
    Vue.h(
      CatchNotFound,
      {
        onCatch: (error: any) => {
          let ids
          if (
            error.routeId &&
            (isOutlet
              ? !route!.isRoot &&
                (ids = router.stores.ids.get()).indexOf(error.routeId) <=
                  ids.indexOf(route!.id)
              : error.routeId !== route!.id)
          ) {
            throw error
          }
        },
        fallback: (error: any) => {
          const props = { ...error, routeId: route!.id }
          return process.env.NODE_ENV !== 'production'
            ? renderInNonRouteComponentContext(
                NotFound,
                props,
                'notFoundComponent',
              )
            : Vue.h(NotFound, props)
        },
      },
      { default: renderChildren },
    )
}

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

    const matchStore = router.stores.getMatchStore(routeId)
    const activeMatch =
      (isServer ?? router.isServer)
        ? { value: matchStore.get() }
        : useSelector(matchStore)
    // Provide routeId context (stable string) for children.
    // MatchInner, Outlet, and useMatch all consume this.
    Vue.provide(routeIdContext, routeId)
    // This match's links hold their location while a navigation leaves it.
    // Server links read the live location.
    if (!(isServer ?? router.isServer)) {
      provideLinkLocation(router, routeId)
    }

    return (): VNode => {
      const match = activeMatch.value
      const route = match ? (router.routesById[routeId] as AnyRoute) : undefined
      const pendingElement = renderPending(router, route) ?? undefined
      const routeErrorComponent =
        route?.options.errorComponent ?? router.options.defaultErrorComponent
      const routeOnCatch =
        route?.options.onCatch ?? router.options.defaultOnCatch
      const ShellComponent = route?.isRoot
        ? ((route.options as RootRouteOptions).shellComponent as any)
        : undefined
      const resolvedNoSsr = match?.ssr === false || match?.ssr === 'data-only'

      const renderMatchContent = (): VNode => {
        let renderContent = wrapNotFound(
          router,
          route,
          (): VNode =>
            resolvedNoSsr
              ? Vue.h(
                  ClientOnly,
                  {
                    fallback: pendingElement,
                  },
                  {
                    default: () => Vue.h(MatchInner),
                  },
                )
              : Vue.h(MatchInner),
        )

        // Wrap in error boundary if needed
        if (routeErrorComponent) {
          const inner = renderContent
          renderContent = () =>
            Vue.h(
              CatchBoundary,
              {
                getResetKey: () => activeMatch.value,
                errorComponent: routeErrorComponent,
                onCatch: (error: unknown) => {
                  // Forward not found errors (we don't want to show the error component for these)
                  if (isNotFound(error)) {
                    throw error
                  }
                  if (process.env.NODE_ENV !== 'production') {
                    console.warn(`Warning: Error in route match: ${match?.id}`)
                  }
                  routeOnCatch?.(error)
                },
              },
              { default: inner },
            )
        }

        const content = renderContent()

        if (route?.parentRoute?.id !== rootRouteId) {
          return content
        }

        const script =
          (isServer ?? router.isServer) && router.options.scrollRestoration
            ? getScrollRestorationScriptForRouter(router)
            : null

        return Vue.h(
          Vue.Fragment,
          null,
          script
            ? [content, Vue.h(ScriptOnce, { children: script })]
            : [content],
        )
      }

      return ShellComponent
        ? Vue.h(ShellComponent, null, {
            // Important: return a fresh VNode on each slot invocation so that shell
            // components can re-render without reusing a cached VNode instance.
            default: renderMatchContent,
          })
        : renderMatchContent()
    }
  },
})

export const MatchInner = Vue.defineComponent({
  name: 'MatchInner',
  setup() {
    const router = useRouter()

    // Use routeId from context (provided by parent Match) — stable string.
    const routeId = Vue.inject(routeIdContext)!
    const matchStore = router.stores.getMatchStore(routeId)
    const activeMatch =
      (isServer ?? router.isServer)
        ? { value: matchStore.get() }
        : useSelector(matchStore)
    // Match mounts a CatchBoundary around this subtree when a lazy route
    // gains an error component. Only those subtrees need a lane subscription.
    const errorBoundaryMatch =
      (isServer ?? router.isServer) ||
      !(
        router.routesById[routeId]?.options.errorComponent ??
        router.options.defaultErrorComponent
      )
        ? undefined
        : useSelector(router.stores.matches, (matches) => {
            const match = matchStore.get()
            return match && _getServerErrorBoundary(router, match, matches)
          })

    if (errorBoundaryMatch) {
      Vue.watch(
        errorBoundaryMatch,
        (errMatch) => {
          if (errMatch && errMatch.routeId !== routeId) {
            if (process.env.NODE_ENV !== 'production') {
              console.warn(
                `Warning: Error in route match: ${activeMatch.value?.id}`,
              )
            }
            const route = router.routesById[routeId] as AnyRoute | undefined
            ;(route?.options.onCatch ?? router.options.defaultOnCatch)?.(
              errMatch.error,
            )
          }
        },
        { immediate: true },
      )
    }

    return (): VNode | null => {
      const match = activeMatch.value
      if (!match) {
        // Route no longer exists - truly navigating away
        return null
      }
      const route = router.routesById[match.routeId]!

      if (match.status === 'notFound') {
        return renderRouteNotFound(router, route, match.error)
      }

      const Comp =
        route.options.errorComponent ?? router.options.defaultErrorComponent
      const boundaryErrorMatch =
        match.status === 'error'
          ? match
          : (isServer ?? router.isServer)
            ? Comp && _getServerErrorBoundary(router, match)
            : errorBoundaryMatch?.value
      if (boundaryErrorMatch) {
        // Render the catching error component directly so SSR and Vue's eager
        // hydration produce identical DOM without a mismatch patch.
        if (Comp) {
          const errorProps = {
            error: boundaryErrorMatch.error,
            reset: () => {
              router.invalidate()
            },
            info: {
              componentStack: '',
            },
          }
          return process.env.NODE_ENV !== 'production'
            ? renderInNonRouteComponentContext(
                Comp,
                errorProps,
                'errorComponent',
              )
            : Vue.h(Comp, errorProps)
        }

        // If there's no error component for this route, throw the error
        // so it can bubble up to the nearest parent or global error boundary.
        throw boundaryErrorMatch.error
      }

      if (match.status === 'pending') {
        // In Vue, we render the pending component directly instead of throwing a promise
        // because Vue's Suspense doesn't catch thrown promises like React does
        return renderPending(router, route)
      }

      const remount =
        route.options.remountDeps ?? router.options.defaultRemountDeps
      const remountKey = remount
        ? JSON.stringify(
            remount({
              routeId,
              loaderDeps: match.loaderDeps,
              params: match._strictParams,
              search: match._strictSearch,
            }),
          )
        : undefined
      return Vue.h(
        (route.options.component ?? router.options.defaultComponent) || Outlet,
        remountKey !== undefined ? { key: remountKey } : undefined,
      )
    }
  },
})

export const Outlet = Vue.defineComponent({
  name: 'Outlet',
  setup() {
    const router = useRouter()
    const parentRouteId = Vue.inject(routeIdContext)!
    const route = router.routesById[parentRouteId]!

    if (process.env.NODE_ENV !== 'production') {
      const context = Vue.inject(nonRouteComponentContext!, undefined)
      if (context) {
        const warn = () => {
          console.warn(
            `Warning: An <Outlet /> was rendered inside a ${context.value}. <Outlet /> should only be rendered inside a route component.`,
          )
        }
        if (isServer ?? router.isServer) {
          warn()
        } else {
          Vue.watch(context, warn, { immediate: true })
        }
      }
    }

    if (isServer ?? router.isServer) {
      const parent = router.stores.byRoute.get(parentRouteId)!.get()!
      if (parent._notFound) {
        return () => renderRouteNotFound(router, route, parent.error)
      }
      const child = router.stores.ids.get()[parent.index + 1]
      return child
        ? wrapNotFound(
            router,
            route,
            () => Vue.h(Match, { routeId: child }),
            true,
          )
        : () => null
    }

    const parentMatch = useSelector(router.stores.getMatchStore(parentRouteId))

    const childRouteId = useSelector(
      router.stores.ids,
      (ids) => ids[ids.indexOf(parentRouteId) + 1],
    )

    return (): VNode | null => {
      if (parentMatch.value?._notFound) {
        return renderRouteNotFound(router, route, parentMatch.value.error)
      }

      const child = childRouteId.value
      if (!child) {
        return null
      }

      // Note: We intentionally do NOT wrap in Suspense here.
      // The top-level Suspense in Matches already covers the root.
      // The old code compared matchId (e.g. "__root__/") with rootRouteId ("__root__")
      // which never matched, so this Suspense was effectively dead code.
      // With routeId-based lookup, parentRouteId === rootRouteId would match,
      // causing a double-Suspense that corrupts Vue's DOM during updates.
      return wrapNotFound(
        router,
        route,
        () =>
          Vue.h(Match, {
            routeId: child,
            key: child,
          }),
        true,
      )()
    }
  },
})
