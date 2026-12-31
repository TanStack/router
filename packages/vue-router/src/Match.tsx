import * as Vue from 'vue'
import {
  _getFallbackComponent,
  isNotFound,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouterStore } from './routerStores'
import { ErrorComponent, renderCatchBoundary } from './CatchBoundary'
import { ClientOnly } from './ClientOnly'
import { useRouter } from './useRouter'
import { CatchNotFound, DefaultGlobalNotFound } from './not-found'
import { matchContext, provideLinkLocation } from './matchContext'
import { ScrollRestoration } from './scroll-restoration'
import {
  nonRouteComponentContext,
  renderInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type { VNode } from 'vue'
import type {
  AnyRoute,
  AnyRouteMatch,
  AnyRouter,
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

    // The legacy fallback can occur twice in a branch. Keep the first match.
    const activeMatch = useRouterStore(
      router,
      router.stores.published,
      (matches) =>
        (isServer ?? router.isServer) &&
        routeId !== router.options.notFoundRoute?.id
          ? router.stores.byRoute.get(routeId)?.get()
          : matches.find((match) => match.routeId === routeId),
    )
    Vue.provide(matchContext, [routeId, activeMatch])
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
      const options = route.options
      const defaults = router.options
      const routeErrorComponent =
        options.errorComponent ?? defaults.defaultErrorComponent
      const routeOnCatch = options.onCatch ?? defaults.defaultOnCatch
      const routeNotFoundComponent =
        options.notFoundComponent ??
        (route.isRoot && defaults.notFoundRoute?.options.component)
      const ShellComponent = route.isRoot
        ? ((options as RootRouteOptions).shellComponent as any)
        : undefined
      const resolvedNoSsr = match.ssr === false || match.ssr === 'data-only'

      const renderMatchContent = (): VNode => {
        const matchInner = Vue.h(MatchInner, { match })

        let content: VNode = resolvedNoSsr
          ? Vue.h(
              ClientOnly,
              {
                fallback: renderPending(router, route),
              },
              {
                default: () => matchInner,
              },
            )
          : matchInner

        // Wrap in NotFound boundary if needed
        if (routeNotFoundComponent && match.status !== 'notFound') {
          content = Vue.h(CatchNotFound, {
            fallback: (error: any) => {
              if ((error.routeId ??= routeId) !== routeId) {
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
          content = renderCatchBoundary(
            {
              getResetKey: () => match,
              errorComponent: routeErrorComponent,
              onCatch: (error: unknown) => {
                if (process.env.NODE_ENV !== 'production') {
                  console.warn(`Warning: Error in route match: ${match.id}`)
                }
                routeOnCatch?.(error)
              },
              children: content,
            },
            (error) => !isNotFound(error),
          )
        }

        if (route.parentRoute?.id !== rootRouteId) {
          return content
        }

        return Vue.h(
          Vue.Fragment,
          null,
          (isServer ?? router.isServer) && router.options.scrollRestoration
            ? [content, Vue.h(ScrollRestoration)]
            : [content],
        )
      }

      if (!ShellComponent) {
        return renderMatchContent()
      }

      return Vue.h(ShellComponent, null, {
        // Important: return a fresh VNode on each slot invocation so that shell
        // components can re-render without reusing a cached VNode instance.
        default: renderMatchContent,
      })
    }
  },
})

export function renderPending(router: AnyRouter, route?: AnyRoute) {
  const PendingComponent =
    route?.options.pendingComponent ?? router.options.defaultPendingComponent
  if (PendingComponent) {
    return process.env.NODE_ENV !== 'production'
      ? renderInNonRouteComponentContext(
          PendingComponent,
          undefined,
          'pendingComponent',
        )
      : Vue.h(PendingComponent)
  }
  return undefined
}

function MatchInner({ match }: { match: AnyRouteMatch }): VNode | null {
  const router = useRouter()
  const route: AnyRoute = router.routesById[match.routeId]
  if (match.status === 'pending') {
    return renderPending(router, route) ?? null
  }
  if (match.status !== 'success') {
    return renderFallback(router, match)
  }
  const options = route.options
  const defaults = router.options
  const remountFn = options.remountDeps ?? defaults.defaultRemountDeps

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

  const Comp = options.component ?? defaults.defaultComponent
  return Vue.h(
    Comp ?? Outlet,
    remountKey !== undefined ? { key: remountKey } : undefined,
  )
}

function renderFallback(router: AnyRouter, match: AnyRouteMatch) {
  const Component = _getFallbackComponent(router, match)
  const missing = match.status === 'notFound' || match._notFound
  if (!Component) {
    if (missing) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          `Warning: A notFoundError was encountered on the route with ID "${match.routeId}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
        )
      }
      return Vue.h(DefaultGlobalNotFound)
    }
    if (
      !(isServer ?? router.isServer) &&
      router.options.disableGlobalCatchBoundary
    ) {
      throw match.error
    }
  }
  const View = Component || ErrorComponent
  const props = missing
    ? (match.error as Record<string, unknown>)
    : { error: match.error, reset() {}, info: { componentStack: '' } }
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(
        View,
        props,
        missing ? 'notFoundComponent' : 'errorComponent',
      )
    : Vue.h(View, props)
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

    const nearest = Vue.inject(matchContext, undefined)
    if (!nearest || nearest[2 /* isFailureView */]) {
      return () => null
    }
    const [parentRouteId, parentMatch] = nearest
    // A child match provides its own context.
    Vue.provide(matchContext, [parentRouteId, parentMatch, true])
    const router = useRouter()

    const outlet = useRouterStore(
      router,
      router.stores.published,
      (matches) => {
        const parent =
          (isServer ?? router.isServer) &&
          parentRouteId !== router.options.notFoundRoute?.id
            ? router.stores.byRoute.get(parentRouteId)?.get()
            : matches.find((match) => match.routeId === parentRouteId)
        const next = parent && matches[parent.index + 1]
        return parent?._notFound || parent?._error
          ? parent
          : // A route that failed itself gives up the pages below it.
            (!parent?.error || next?.status !== 'pending') && next?.routeId
      },
    )

    return (): VNode | null => {
      const child = outlet.value
      if (typeof child === 'object') {
        const fallback = renderFallback(router, child)
        // The root's outlet restores scroll like the page it replaces. The
        // script removes itself, so the client hydrates the fallback alone.
        return Vue.h(
          Vue.Fragment,
          null,
          (isServer ?? router.isServer) &&
            parentRouteId === rootRouteId &&
            router.options.scrollRestoration
            ? [fallback, Vue.h(ScrollRestoration)]
            : [fallback],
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
