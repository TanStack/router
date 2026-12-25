'use client'

import * as React from 'react'
import {
  deepEqual,
  functionalUpdate,
  getUrlScheme,
  hasOwn,
  isDangerousProtocol,
  preloadWarning,
  removeTrailingSlash,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { createLinkScope, matchContext } from './matchContext'

import type {
  ActiveOptions,
  AnyRouter,
  Constrain,
  LinkOptions,
  ParsedLocation,
  RegisteredRouter,
  RoutePaths,
} from '@tanstack/router-core'
import type { ReactNode } from 'react'
import type { ViewportWatcher } from './matchContext'
import type {
  ValidateLinkOptions,
  ValidateLinkOptionsArray,
} from './typePrimitives'

// Undefined active state marks an external or blocked link.
// Keep that classification with the href instead of parsing it again on render.
type LinkState = [
  href: string | undefined,
  isActive?: boolean,
  destination?: string,
]

// Keep referentially stable values while their contents are equal. Links
// routinely pass inline `params` / `search` object literals, which would
// otherwise change `dest` identity on every parent render, rebuild the
// link state snapshot, and discard its memoized state. One ref holds all of
// them; each entry is replaced only when its own contents change.
//
// The router reuses a built location for as long as it sees the same options
// object, so the references returned here are its invalidation signal: pass a
// new object to change a destination. Like every other React prop, an object
// mutated in place is not re-read. `deepEqual` short-circuits on reference
// equality, so an unchanged reference costs nothing.
//
// `explicitUndefined` is required: an explicit `undefined` clears an
// inherited param or search key, so `{}` and `{ category: undefined }` build
// different locations and must not be treated as equal here.
function useStableValues<T extends Array<unknown>>(...values: T): T {
  const stable = React.useRef(values).current
  values.forEach((value, index) => {
    if (!deepEqual(stable[index], value, false, true)) {
      stable[index] = value
    }
  })
  return stable
}

function resolveExternalLink(
  to: string | undefined,
  protocolAllowlist: AnyRouter['protocolAllowlist'],
): string | null | undefined {
  const scheme = typeof to === 'string' && getUrlScheme(to)
  if (!scheme) {
    return undefined
  }
  if (!protocolAllowlist.has(scheme)) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`Blocked Link with dangerous protocol: ${to}`)
    }
    return null
  }
  return to
}

function resolveIsActive(
  location: ParsedLocation,
  next: ParsedLocation,
  activeOptions: ActiveOptions | undefined,
  basepath: string,
): boolean {
  const currentPath = removeTrailingSlash(location.pathname, basepath)
  const nextPath = removeTrailingSlash(next.pathname, basepath)

  // Both modes compare normalized paths; fuzzy matches need a segment boundary.
  if (
    activeOptions?.exact
      ? currentPath !== nextPath
      : !(
          currentPath.startsWith(nextPath) &&
          (currentPath.length === nextPath.length ||
            currentPath[nextPath.length] === '/')
        )
  ) {
    return false
  }

  if (activeOptions?.includeHash && location.hash !== next.hash) {
    return false
  }

  return (
    !(activeOptions?.includeSearch ?? true) ||
    deepEqual(
      location.search,
      next.search,
      !activeOptions?.exact,
      activeOptions?.explicitUndefined,
    )
  )
}

/**
 * Build anchor-like props for declarative navigation and preloading.
 *
 * Returns stable `href`, event handlers and accessibility props derived from
 * router options and active state. Used internally by `Link` and custom links.
 *
 * Options cover `to`, `params`, `search`, `hash`, `state`, `preload`,
 * `activeProps`, `inactiveProps`, and more.
 *
 * @returns React anchor props suitable for `<a>` or custom components.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/useLinkPropsHook
 */
export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  forwardedRef?: React.ForwardedRef<Element>,
): React.ComponentPropsWithRef<'a'>
/**
 * `host` is what the props are rendered on: `'a'` for `Link` or the component
 * given to `createLink`. `Link` never renders `type` and an anchor never
 * receives `disabled`, so those are left out here rather than copied away
 * from the result in the component. Stripped from the public declarations.
 *
 * @internal
 */
export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  forwardedRef: React.ForwardedRef<Element> | undefined,
  host: 'a' | React.ElementType,
): React.ComponentPropsWithRef<'a'>
export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  forwardedRef?: React.ForwardedRef<Element>,
  host?: 'a' | React.ElementType,
): React.ComponentPropsWithRef<'a'> {
  const router = useRouter()

  // ==========================================================================
  // SERVER EARLY RETURN
  // On the server, we return static props without any event handlers,
  // effects, or client-side interactivity.
  //
  // For SSR parity (to avoid hydration errors), we still compute the link's
  // active status on the server, but we avoid creating any router-state
  // subscriptions by reading from the location store directly.
  //
  // Note: `location.hash` is not available on the server.
  // ==========================================================================
  // The expression must stay inlined in the `if` so bundlers fold the
  // browser-build constant `isServer = false` and drop this server block,
  // together with `getServerLinkProps` and the key sets only it references.
  if (isServer ?? router.isServer) {
    return getServerLinkProps(router, options, forwardedRef, host)
  }

  // ==========================================================================
  // CLIENT-ONLY CODE
  // Everything below this point only runs on the client. The `isServer` check
  // above is a compile-time constant that bundlers use for dead code elimination,
  // so this entire section is removed from server bundles.
  //
  // We disable the rules-of-hooks lint rule because these hooks appear after
  // an early return. This is safe because:
  // 1. `isServer` is a compile-time constant from conditional exports
  // 2. In server bundles, this code is completely eliminated by the bundler
  // 3. In client bundles, `isServer` is `false`, so the early return never executes
  // ==========================================================================

  // The link's own ref: the element for the viewport observer and the holder
  // of a pending intent timer. A forwarded ref is filled alongside it by one
  // callback, memoized on the forwarded ref so React re-attaches it (and
  // notifies the consumer) only when their ref changes, not on every render.
  // A cleanup returned by a consumer callback is passed through to React.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const innerRef: LinkRef = React.useRef<Element>(null)
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const mergedRef = React.useCallback(
    (element: Element | null) => {
      innerRef.current = element
      if (typeof forwardedRef === 'function') {
        return forwardedRef(element)
      }
      if (forwardedRef) {
        forwardedRef.current = element
      }
      return undefined
    },
    [forwardedRef],
  )

  const {
    activeOptions,
    to,
    preload: userPreload,
    preloadDelay: userPreloadDelay,
    disabled,
    target,
    onClick,
  } = options as typeof options & { to?: string }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [stableSearch, stableParams, stableActiveOptions] = useStableValues(
    options.search,
    options.params,
    activeOptions,
  )
  // The links of a route share its location source. Links outside every
  // match share one that never departs.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const routeId = React.useContext(matchContext)
  const scope = ((router.stores._linkScopes ??= {})[routeId!] ??=
    createLinkScope(router, routeId))

  // `dest` is the link's own copy of the options from the render that last
  // changed the link: one stable object per link lets the router reuse
  // location-independent results. It also carries the location the link
  // displays, so clicks and preloads go where its href points.
  // The snapshot depends only on the scope's location: it derives once per
  // location so React can bail out on an unchanged state, and derives eagerly
  // inside the scope's notification.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [dest, getLinkState, getHydrationState] = React.useMemo(() => {
    // Direct destinations and the router's allowlist are stable for this snapshot.
    const directExternalLink = resolveExternalLink(to, router.protocolAllowlist)
    if (directExternalLink !== undefined) {
      const state: LinkState = [directExternalLink ?? undefined]
      return [options, () => state] as const
    }

    const dest = { ...options } as any
    let source: ParsedLocation | undefined
    let state: LinkState
    let hydrationState: LinkState | undefined

    const getLinkState = (): LinkState => {
      // Read the location once and record it only after deriving: a
      // derivation that throws is retried instead of caching its state.
      const location = scope[0 /* getSource */]()
      if (location !== source) {
        dest._fromLocation = location
        const next = router.buildLocation(dest)

        // History formatters can depend on the current browser URL (hash history).
        const href = getHrefOption(next, router, disabled)
        // Internal and disabled links can be active; external and blocked
        // links have no active state.
        const isActive =
          disabled || (href && !getUrlScheme(href))
            ? resolveIsActive(
                location,
                next,
                stableActiveOptions,
                router.basepath,
              )
            : undefined
        // Keep the state while it is equal so React can bail out.
        if (
          !state ||
          state[0 /* href */] !== href ||
          state[1 /* isActive */] !== isActive ||
          state[2 /* destination */] !== next.href
        ) {
          state = [href, isActive, next.href]
        }
        source = location
      }
      return state
    }

    return [
      dest,
      getLinkState,
      // Hydration renders the server's markup, which has no hash, so an active
      // hash-sensitive link hydrates inactive and React rerenders it after.
      stableActiveOptions?.includeHash &&
        ((): LinkState => {
          const state = getLinkState()
          return state[1 /* isActive */]
            ? (hydrationState ??= [
                state[0 /* href */],
                false,
                state[2 /* destination */],
              ])
            : state
        }),
    ] as const
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    router,
    scope,
    options.from,
    options.hash,
    options.href,
    to,
    stableSearch,
    stableParams,
    options.state,
    options.mask,
    options.unsafeRelative,
    stableActiveOptions,
    disabled,
  ])

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [href, isActive, destination] = React.useSyncExternalStore(
    scope[1 /* subscribe */],
    getLinkState,
    getHydrationState || getLinkState,
  )
  const externalLink = isActive === undefined && href
  const linkDisabled = disabled || href === undefined

  const preload =
    options.reloadDocument || externalLink || linkDisabled
      ? false
      : (userPreload ?? router.options.defaultPreload)
  const preloadDelay =
    userPreloadDelay ?? router.options.defaultPreloadDelay ?? 0

  const runPreload = () => {
    router.preloadRoute(dest).catch((err) => {
      console.warn(err)
      if (process.env.NODE_ENV !== 'production') {
        console.warn(preloadWarning)
      }
    })
  }
  // Passive cleanup cancels the old URL's timer before this callback changes.
  // A fresh state object alone doesn't end a hover.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  React.useEffect(() => {
    innerRef.preload = runPreload
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback only uses these inputs
  }, [router, dest])
  const cancel = () => {
    clearTimeout(innerRef.t)
    innerRef.t = undefined
  }
  const startPreload = () => {
    innerRef.t ??= setTimeout(() => {
      innerRef.t = undefined
      innerRef.preload!()
    }, preloadDelay)
  }

  // Preload side effects: `render` preloads once per link, `viewport` watches
  // the element. The cleanup also cancels a pending intent timer.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  React.useEffect(() => {
    if (preload === 'render' && !innerRef.r) {
      innerRef.r = true
      runPreload()
      return
    }
    if (
      preload === 'viewport' &&
      innerRef.current &&
      typeof IntersectionObserver === 'function'
    ) {
      const unwatch = (router.stores._watchViewport ??=
        createViewportWatcher())(innerRef.current, (isIntersecting) => {
        if (!isIntersecting) {
          cancel()
        } else if (preloadDelay) {
          startPreload()
        } else {
          innerRef.preload!()
        }
      })
      return () => {
        unwatch()
        cancel()
      }
    }
    return preload === 'intent' && preloadDelay ? cancel : undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, href, destination, preload, preloadDelay])

  const props = collectElementProps(options, host)
  props.ref = forwardedRef ? mergedRef : innerRef
  // External links get no router behavior: element props pass through as given.
  if (externalLink) {
    props.href = externalLink
    return props
  }

  // The click handler
  const handleClick = (e: React.MouseEvent) => {
    // The element's own target attribute is the fallback.
    const effectiveTarget =
      target ??
      (e.currentTarget as HTMLAnchorElement | SVGAElement).getAttribute(
        'target',
      )

    if (
      !linkDisabled &&
      !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) &&
      !e.defaultPrevented &&
      (!effectiveTarget || effectiveTarget === '_self') &&
      e.button === 0
    ) {
      e.preventDefault()
      cancel()

      // The current options carry the navigation controls; `dest` only
      // contributes the location the link displays. Navigation builds again
      // to run `validateSearch` before committing.
      router.navigate({ ...options, _fromLocation: dest._fromLocation })
    }
  }

  props.onClick = composeHandlers(onClick, handleClick)
  const intent = preload === 'intent'
  // Supplied handlers must still respect a cancelled event without preloading.
  function bind(
    name:
      | 'onFocus'
      | 'onBlur'
      | 'onMouseEnter'
      | 'onMouseLeave'
      | 'onTouchStart',
    preloadHandler: () => void,
  ) {
    const handler = options[name]
    if (intent || handler) {
      props[name] = composeHandlers(handler, intent ? preloadHandler : noop)
    }
  }
  bind('onBlur', cancel)
  bind('onMouseLeave', cancel)
  const enter = preloadDelay ? startPreload : runPreload
  bind('onFocus', enter)
  bind('onMouseEnter', enter)
  bind('onTouchStart', runPreload)
  return applyLinkState(props, options, isActive, href, linkDisabled, host)
}

const noop = () => {}
const STATIC_ACTIVE_OBJECT = { className: 'active' }
// Options the router consumes; they never reach the element. Every other
// option is an element prop and passes through.
const ROUTER_OPTION_KEYS = /* @__PURE__ */ new Set([
  'to',
  'params',
  'search',
  'hash',
  'state',
  'mask',
  'from',
  'unsafeRelative',
  'reloadDocument',
  'preload',
  'preloadDelay',
  'hashScrollIntoView',
  'replace',
  'startTransition',
  'resetScroll',
  'viewTransition',
  'ignoreBlocker',
  'activeProps',
  'inactiveProps',
  'activeOptions',
])

// Copies the element props. An object rest would test every key against the
// whole exclusion list; the key set is much cheaper. `Link` hosts never render
// `type`, and an anchor has no `disabled` attribute.
function collectElementProps(
  options: object,
  host: 'a' | React.ElementType | undefined,
): Record<string, unknown> {
  const props: Record<string, unknown> = {}
  for (const key in options) {
    if (
      ROUTER_OPTION_KEYS.has(key) ||
      (key === 'type' && host !== undefined) ||
      (key === 'disabled' && host === 'a')
    ) {
      continue
    }
    props[key] = (options as Record<string, unknown>)[key]
  }
  return props
}

// Finishes a router-controlled link: the selected state props, then the
// routing attributes. This is the one place that defines precedence: state
// props override element props, `ref` and handlers; `href`, `disabled`,
// `target` and the merged class and style always win.
function applyLinkState(
  props: Record<string, unknown>,
  options: {
    activeProps?: unknown
    inactiveProps?: unknown
    className?: string
    style?: React.CSSProperties
    target?: string
  },
  isActive: boolean | undefined,
  href: string | undefined,
  linkDisabled: boolean,
  host: 'a' | React.ElementType | undefined,
): React.ComponentPropsWithRef<'a'> {
  const { activeProps, inactiveProps, className, style, target } = options
  const stateProps: React.HTMLAttributes<HTMLAnchorElement> | undefined =
    functionalUpdate((isActive ? activeProps : inactiveProps) as any, {}) ??
    (isActive ? STATIC_ACTIVE_OBJECT : undefined)
  if (stateProps) {
    Object.assign(props, stateProps)
    // The state alone is already copied. Only merge a supplied base value.
    if (style) {
      props.style = stateProps.style ? { ...style, ...stateProps.style } : style
    }
    if (className) {
      props.className = stateProps.className
        ? `${className} ${stateProps.className}`
        : className
    }
  }
  props.href = href
  if (host !== 'a') {
    props.disabled = linkDisabled
  }
  props.target = target
  if (linkDisabled) {
    props.role = 'link'
    props['aria-disabled'] = true
  }
  if (isActive) {
    props['data-status'] = 'active'
    props['aria-current'] = 'page'
  }
  return props
}

// Server render of a Link: static props only, no hooks. Only server bundles
// keep this function; the `isServer` check that calls it folds away on the client.
function getServerLinkProps(
  router: AnyRouter,
  options: any,
  forwardedRef: React.ForwardedRef<Element> | undefined,
  host: 'a' | React.ElementType | undefined,
): React.ComponentPropsWithRef<'a'> {
  const { to, disabled, activeOptions } = options as {
    to: string | undefined
    disabled: boolean | undefined
    activeOptions: ActiveOptions | undefined
  }

  const directExternalLink = resolveExternalLink(to, router.protocolAllowlist)

  // Direct-scheme links need no route resolution. Blocked links still use
  // the shared inactive-prop merge so their server and client markup agree.
  const next =
    directExternalLink === undefined ? router.buildLocation(options) : undefined

  const hrefOption = next
    ? getHrefOption(next, router, disabled)
    : (directExternalLink ?? undefined)
  const linkDisabled = disabled || !hrefOption

  const externalLink =
    directExternalLink ??
    (hrefOption && getUrlScheme(hrefOption) ? hrefOption : undefined)

  const props = collectElementProps(options, host)
  props.ref = forwardedRef
  if (externalLink) {
    props.href = externalLink
    return props
  }

  const blockedLink = !disabled && !hrefOption
  // Hash is not available on the server: hash-sensitive links are inactive.
  const isActive =
    !!next &&
    !blockedLink &&
    !activeOptions?.includeHash &&
    resolveIsActive(
      router.stores.location.get(),
      next,
      activeOptions,
      router.basepath,
    )
  return applyLinkState(
    props,
    options,
    isActive,
    hrefOption,
    linkDisabled,
    host,
  )
}

// A Link's own ref also holds its pending intent preload timer and render-preload flag.
type LinkRef = React.RefObject<Element | null> & {
  preload?: () => void
  t?: ReturnType<typeof setTimeout>
  r?: boolean
}
// A viewport handler and the final entry of a batch awaiting delivery to it.
type ViewportRegistration = [
  onChange: (isIntersecting: boolean) => void,
  entry?: IntersectionObserverEntry,
]
// An observer, the registration of each element it has watched, and how many
// elements it observes.
type ViewportObserver = [
  IntersectionObserver,
  WeakMap<Element, ViewportRegistration | undefined>,
  number,
]

// Like one observer per link, a link sees only its final entry of a batch.
// Created outside a watch so the callback can't retain a watched element.
function createViewportObserver(): ViewportObserver {
  const registrations: ViewportObserver[1] = new WeakMap()
  return [
    new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const registration = registrations.get(entry.target)
          if (registration) {
            registration[1] = entry
          }
        })
        entries.forEach((entry) => {
          const registration = registrations.get(entry.target)
          const final = registration?.[1]
          if (final) {
            registration[1] = undefined
            registration[0](final.isIntersecting)
          }
        })
      },
      { rootMargin: '100px' },
    ),
    registrations,
    0,
  ]
}

// The viewport links of a router share observers. `unobserve` keeps entries
// already queued for an element, so each watch uses an observer that has never
// watched its element: a link watched again, or a second link on the same
// element, gets its own initial report and none of the earlier entries.
function createViewportWatcher(): ViewportWatcher {
  let current: ViewportObserver | undefined
  return (element, onChange) => {
    if (!current || current[1].has(element)) {
      current = createViewportObserver()
    }
    const owner = current
    const registration: ViewportRegistration = [onChange]
    owner[1].set(element, registration)
    owner[2]++
    owner[0].observe(element)
    return () => {
      // The key stays, marking the element as watched by this observer.
      owner[1].set(element, undefined)
      registration[1] = undefined
      owner[0].unobserve(element)
      // An observer without elements can still hold queued entries, and with
      // them removed elements; new watches use a fresh one instead.
      if (!--owner[2] && owner === current) {
        current = undefined
      }
    }
  }
}

export const composeHandlers = (
  first: React.EventHandler<any> | undefined,
  second: React.EventHandler<any>,
) => {
  if (!first) {
    return second
  }

  // The first guard skips user handlers for already-prevented events; the second
  // lets user handlers prevent the internal handler from running.
  return (event: React.SyntheticEvent) =>
    event.defaultPrevented ||
    (first(event), event.defaultPrevented || second(event))
}

function getHrefOption(
  next: ParsedLocation,
  router: AnyRouter,
  disabled: boolean | undefined,
) {
  if (disabled) {
    return undefined
  }
  const location = next.maskedLocation ?? next
  // A rewritten external URL must bypass history's relative-path formatting.
  const href = location.external
    ? location.publicHref
    : router.history.createHref(location.publicHref) || '/'
  if (
    (location.external || href !== location.publicHref) &&
    isDangerousProtocol(href, router.protocolAllowlist)
  ) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`Blocked Link with dangerous protocol: ${href}`)
    }
    return undefined
  }
  return href
}

type UseLinkReactProps<TComp> = TComp extends keyof React.JSX.IntrinsicElements
  ? React.JSX.IntrinsicElements[TComp]
  : TComp extends React.ComponentType<any>
    ? React.ComponentPropsWithoutRef<TComp> &
        React.RefAttributes<React.ComponentRef<TComp>>
    : never

export type UseLinkPropsOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '.',
> = ActiveLinkOptions<'a', TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  UseLinkReactProps<'a'>

export type ActiveLinkOptions<
  TComp = 'a',
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = LinkOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  ActiveLinkOptionProps<TComp>

type ActiveLinkProps<TComp> = Partial<
  LinkComponentReactProps<TComp> & {
    [key: `data-${string}`]: unknown
  }
>

export interface ActiveLinkOptionProps<TComp = 'a'> {
  /**
   * A function that returns additional props for the `active` state of this link.
   * These props override other props passed to the link (`style`'s are merged, `className`'s are concatenated)
   */
  activeProps?: ActiveLinkProps<TComp> | (() => ActiveLinkProps<TComp>)
  /**
   * A function that returns additional props for the `inactive` state of this link.
   * These props override other props passed to the link (`style`'s are merged, `className`'s are concatenated)
   */
  inactiveProps?: ActiveLinkProps<TComp> | (() => ActiveLinkProps<TComp>)
}

export type LinkProps<
  TComp = 'a',
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = ActiveLinkOptions<TComp, TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  LinkPropsChildren

export interface LinkPropsChildren {
  // If a function is passed as a child, it will be given the `isActive` boolean to aid in further styling on the element it returns
  children?:
    | React.ReactNode
    | ((state: { isActive: boolean }) => React.ReactNode)
}

type LinkComponentReactProps<TComp> = Omit<
  UseLinkReactProps<TComp>,
  keyof CreateLinkProps
>

export type LinkComponentProps<
  TComp = 'a',
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = LinkComponentReactProps<TComp> &
  LinkProps<TComp, TRouter, TFrom, TTo, TMaskFrom, TMaskTo>

export type CreateLinkProps = LinkProps<
  any,
  any,
  string,
  string,
  string,
  string
>

export type LinkComponent<
  in out TComp,
  in out TDefaultFrom extends string = string,
> = <
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = TDefaultFrom,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  props: LinkComponentProps<TComp, TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
) => React.ReactElement

export interface LinkComponentRoute<
  in out TDefaultFrom extends string = string,
> {
  defaultFrom: TDefaultFrom;
  <
    TRouter extends AnyRouter = RegisteredRouter,
    const TTo extends string | undefined = undefined,
    const TMaskTo extends string = '',
  >(
    props: LinkComponentProps<
      'a',
      TRouter,
      this['defaultFrom'],
      TTo,
      this['defaultFrom'],
      TMaskTo
    >,
  ): React.ReactElement
}

// A Link's output depends only on its props, the router context and its
// route's location source, which React tracks for memoized components, so a parent
// re-render with equal props can skip it. Router options are compared by
// value: destinations are usually inline object literals. History state
// (including a mask's state) can be cyclic, so keep it opaque. Element props
// (`children`, handlers, `style`, ...) are compared by reference only, since
// they may hold arbitrary (even cyclic) data. Every next prop must already be
// an own prop: an explicit `undefined` or an inherited name differs from an
// absent prop, which the key count alone misses when one prop replaces another.
function areLinkPropsEqual(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): boolean {
  let extraKeys = 0
  for (const key in next) {
    extraKeys++
    if (!hasOwn.call(prev, key)) {
      return false
    }
    if (prev[key] === next[key]) {
      continue
    }
    if (
      !ROUTER_OPTION_KEYS.has(key) ||
      key === 'state' ||
      key === 'mask' ||
      !deepEqual(prev[key], next[key], false, true)
    ) {
      return false
    }
  }
  for (const _key in prev) {
    extraKeys--
  }
  return extraKeys === 0
}

/**
 * Creates a typed Link-like component that preserves TanStack Router's
 * navigation semantics and type-safety while delegating rendering to the
 * provided host component.
 *
 * Useful for integrating design system anchors/buttons while keeping
 * router-aware props (eg. `to`, `params`, `search`, `preload`).
 *
 * @param Comp The host component to render (eg. a design-system Link/Button)
 * @returns A router-aware component with the same API as `Link`.
 * @link https://tanstack.com/router/latest/docs/framework/react/guide/custom-link
 */
export const createLink = <const TComp,>(
  Comp: Constrain<TComp, any, (props: CreateLinkProps) => ReactNode>,
): LinkComponent<TComp> =>
  // `Link` is `createLink('a')`, so a custom Link renders its host directly
  // instead of wrapping `Link` in another component.
  React.memo(
    React.forwardRef<Element, any>((props, ref) => {
      const linkProps = useLinkProps(props as any, ref, Comp as any)

      const children =
        typeof props.children === 'function'
          ? props.children({
              isActive: (linkProps as any)['data-status'] === 'active',
            })
          : props.children

      return React.createElement(Comp as any, linkProps, children)
    }),
    areLinkPropsEqual,
  ) as any

/**
 * A strongly-typed anchor component for declarative navigation.
 * Handles path, search, hash and state updates with optional route preloading
 * and active-state styling.
 *
 * Props:
 * - `preload`: Controls route preloading (eg. 'intent', 'render', 'viewport', true/false)
 * - `preloadDelay`: Delay in ms before preloading on focus, hover, or viewport entry
 * - `activeProps`/`inactiveProps`: Additional props merged when link is active/inactive
 * - `resetScroll`/`hashScrollIntoView`: Control scroll behavior on navigation
 * - `viewTransition`/`startTransition`: Use View Transitions/React transitions for navigation
 * - `ignoreBlocker`: Bypass registered blockers
 *
 * @returns An anchor-like element that navigates without full page reloads.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/linkComponent
 */
export const Link: LinkComponent<'a'> = /* @__PURE__ */ createLink('a' as any)

export type LinkOptionsFnOptions<
  TOptions,
  TComp,
  TRouter extends AnyRouter = RegisteredRouter,
> =
  TOptions extends ReadonlyArray<any>
    ? ValidateLinkOptionsArray<TRouter, TOptions, string, TComp>
    : ValidateLinkOptions<TRouter, TOptions, string, TComp>

export type LinkOptionsFn<TComp> = <
  const TOptions,
  TRouter extends AnyRouter = RegisteredRouter,
>(
  options: LinkOptionsFnOptions<TOptions, TComp, TRouter>,
) => TOptions

/**
 * Validate and reuse navigation options for `Link`, `navigate` or `redirect`.
 * Accepts a literal options object and returns it typed for later spreading.
 * @example
 * const opts = linkOptions({ to: '/dashboard', search: { tab: 'home' } })
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/linkOptions
 */
export const linkOptions: LinkOptionsFn<'a'> = (options) => {
  return options as any
}

/**
 * Type-check a literal object for use with `Link`, `navigate` or `redirect`.
 * Use to validate and reuse navigation options across your app.
 * @example
 * const opts = linkOptions({ to: '/dashboard', search: { tab: 'home' } })
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/linkOptions
 */
