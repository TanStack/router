import * as Vue from 'vue'
import {
  _findFirstRouteMatch,
  _getLoadFallback,
  _getTerminalKind,
  isNotFound,
  rootRouteId,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { useRouterStore } from './routerStores'
import { ErrorComponent, renderBoundary, renderError } from './CatchBoundary'
import { ClientOnly } from './ClientOnly'
import { useRouter } from './useRouter'
import {
  matchContext,
  provideLinkLocation,
  rootScrollScript,
} from './matchContext'
import { renderRouteNotFound } from './renderRouteNotFound'
import { ScriptOnce } from './ScriptOnce'
import {
  nonRouteComponentContext,
  renderInNonRouteComponentContext,
} from './nonRouteComponentContext'
import type { VNode } from 'vue'
import type {
  AnyRoute,
  AnyRouteMatch,
  AnyRouter,
  DefaultRemountDepsFn,
  ErrorComponentProps,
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
          : _findFirstRouteMatch(matches, routeId),
    )
    Vue.provide(matchContext, [routeId, activeMatch])
    // This match's links hold their location while a navigation leaves it.
    // Server links read the live location.
    if (!(isServer ?? router.isServer)) {
      provideLinkLocation(router, routeId)
    }

    let script: string | null = null
    if ((isServer ?? router.isServer) && router.options.scrollRestoration) {
      const route: AnyRoute = router.routesById[routeId]
      const initial = activeMatch.value
      if (
        route.parentRoute?.id === rootRouteId ||
        (route.isRoot && (initial?._fallback || initial?.status === 'error'))
      ) {
        script = getScrollRestorationScriptForRouter(router)
        // A document fallback cannot put a sibling script outside <html>.
        if (
          script &&
          route.isRoot &&
          !(route.options as RootRouteOptions).shellComponent
        ) {
          Vue.provide(rootScrollScript, script)
          script = null
        }
      }
    }

    return () => {
      const match = Vue.toRaw(activeMatch.value)
      if (!match) {
        return null
      }
      const route: AnyRoute = router.routesById[routeId]
      const options = route.options
      const defaults = router.options
      const { status, ssr } = match
      const errorComponent =
        options.errorComponent ?? defaults.defaultErrorComponent
      const Shell = route.isRoot && (options as RootRouteOptions).shellComponent
      const resolvedNoSsr = ssr === false || ssr === 'data-only'
      const rootChild = route.parentRoute?.id === rootRouteId
      const render = (clientOnlyFallback?: boolean) => {
        if (clientOnlyFallback || status === 'pending') {
          const Pending =
            options.pendingComponent ?? defaults.defaultPendingComponent
          if (!Pending) {
            return undefined
          }
          // ClientOnly's fallback and hydrated slot need distinct VNodes.
          const pending =
            process.env.NODE_ENV !== 'production'
              ? renderInNonRouteComponentContext(
                  Pending,
                  undefined,
                  'pendingComponent',
                )
              : Vue.h(Pending)
          // Break Vue's unresolved async root chain, but preserve directive
          // fallthrough from nested outlets to their pending components.
          return !clientOnlyFallback && route.isRoot
            ? Vue.h(Vue.Fragment, [pending])
            : pending
        }
        if (status !== 'success') {
          return renderLoadFallback(router, route, match)
        }
        const component =
          options.component ?? defaults.defaultComponent ?? Outlet
        const remount = options.remountDeps ?? defaults.defaultRemountDeps
        return remount
          ? Vue.h(Remount, { match, component, remount })
          : Vue.h(component)
      }

      const renderMatchContent = () => {
        let content: VNode | undefined
        if (resolvedNoSsr) {
          const fallback = render(true)
          content =
            (isServer ?? router.isServer)
              ? fallback
              : Vue.h(ClientOnly, { fallback }, render)
        } else {
          content = render()
        }

        const notFound =
          options.notFoundComponent ??
          (route.isRoot && defaults.notFoundRoute?.options.component)
        if (notFound) {
          content = renderBoundary(
            content,
            match,
            ({ error }: ErrorComponentProps) =>
              renderRouteNotFound(route, error, notFound),
            (error) =>
              isNotFound(error) &&
              _getTerminalKind(match) !== 404 &&
              (!error.routeId || error.routeId === routeId),
          )
        }
        // An ancestor fallback must not catch its own render errors.
        if (errorComponent) {
          content = renderBoundary(content, match, errorComponent, (error) => {
            if (isNotFound(error) || _getTerminalKind(match) === 500) {
              return false
            }
            if (process.env.NODE_ENV !== 'production') {
              console.warn(`Warning: Error in route match: ${match.id}`)
            }
            const onCatch = options.onCatch ?? defaults.defaultOnCatch
            onCatch?.(error)
            return true
          })
        }
        // ScriptOnce removes itself before hydration, leaving no placeholder.
        if ((isServer ?? router.isServer) && script) {
          const children = [content, Vue.h(ScriptOnce, { children: script })]
          return rootChild ? Vue.h(Vue.Fragment, children) : children
        }
        return rootChild ? Vue.h(Vue.Fragment, [content]) : content
      }

      return Shell
        ? Vue.h(Shell as Vue.Component, renderMatchContent)
        : renderMatchContent()
    }
  },
})

function renderLoadFallback(
  router: AnyRouter,
  route: AnyRoute,
  match: AnyRouteMatch,
) {
  if (_getTerminalKind(match) === 404) {
    return renderRouteNotFound(
      route,
      match.error,
      _getLoadFallback(route, true, match, router),
    )
  }
  const component = _getLoadFallback(route, false, match, router)
  if (
    !component &&
    router.options.disableGlobalCatchBoundary &&
    !(isServer ?? router.isServer)
  ) {
    return Vue.h(() => {
      throw match.error
    })
  }
  return renderError(component || ErrorComponent, {
    error: match.error,
    // A recorded load failure has no render boundary to reset.
    reset: () => {},
  })
}

// Evaluate user code below this route's own capture hooks.
function Remount({
  match,
  component,
  remount,
}: {
  match: AnyRouteMatch
  component: Vue.Component
  remount: DefaultRemountDepsFn<AnyRoute>
}) {
  return Vue.h(component, {
    key: JSON.stringify(
      remount({
        routeId: match.routeId,
        loaderDeps: match.loaderDeps,
        params: match._strictParams,
        search: match._strictSearch,
      }),
    ),
  })
}

export const Outlet = Vue.defineComponent({
  name: 'Outlet',
  setup() {
    const router = useRouter()
    if (process.env.NODE_ENV !== 'production') {
      const nonRouteComponent = Vue.inject(nonRouteComponentContext!, undefined)
      if (nonRouteComponent) {
        const warn = () => {
          console.warn(
            `Warning: An <Outlet /> was rendered inside a ${nonRouteComponent.value}. <Outlet /> should only be rendered inside a route component.`,
          )
        }
        if (isServer ?? router.isServer) {
          warn()
        } else {
          Vue.watch(() => nonRouteComponent.value, warn, { immediate: true })
        }
      }
    }

    const nearest = Vue.inject(matchContext, undefined)
    if (!nearest) {
      return () => null
    }
    const [parentRouteId] = nearest

    const outlet = useRouterStore(
      router,
      router.stores.published,
      (matches) => {
        const parent =
          (isServer ?? router.isServer) &&
          parentRouteId !== router.options.notFoundRoute?.id
            ? router.stores.byRoute.get(parentRouteId)?.get()
            : _findFirstRouteMatch(matches, parentRouteId)
        return (
          parent?.status === 'success' &&
          (parent._notFound || parent._fallback
            ? parent
            : matches[parent.index + 1]?.routeId)
        )
      },
    )

    return (): VNode | null => {
      const child = outlet.value
      if (typeof child === 'object') {
        return renderLoadFallback(
          router,
          router.routesById[parentRouteId],
          child,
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
