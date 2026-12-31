'use client'

import * as React from 'react'
import {
  _getLinkState,
  deepEqual,
  functionalUpdate,
  hasOwn,
  preloadWarning,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { createLinkScope, matchContext } from './matchContext'

import type { LinkScope } from './matchContext'
import type {
  AnyRouter,
  Constrain,
  LinkOptions,
  ParsedLocation,
  RegisteredRouter,
  RoutePaths,
  _LinkState,
} from '@tanstack/router-core'
import type { ReactNode } from 'react'
import type {
  ValidateLinkOptions,
  ValidateLinkOptionsArray,
} from './typePrimitives'

// What a link shows, for as long as the options that decide it stay equal:
// [scope, dest, getState, getHydrationState].
type LinkView = readonly [
  scope: LinkScope,
  destination: any,
  getState: () => _LinkState,
  getHydrationState?: false | (() => _LinkState),
]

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

  const {
    preload: userPreload,
    preloadDelay: userPreloadDelay,
    disabled,
    target,
    onClick,
  } = options

  // The links of a route share its location source. Links outside every
  // match share one that never departs.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const routeId = React.useContext(matchContext)
  const scope = ((router.stores._linkScopes ??= {})[routeId!] ??=
    createLinkScope(router, routeId))

  // Everything the link keeps between renders: the element for the viewport
  // observer, a pending intent timer and the view of its options.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const link: LinkRef = React.useRef<Element>(null)
  let view = link.v
  const shown = view?.[1 /* destination */]
  if (
    view?.[0 /* scope */] !== scope ||
    // History state can contain anything, even itself: compare the reference.
    shown.state !== options.state ||
    shown.mask !== options.mask ||
    // Links routinely pass inline `params` and `search` objects, so compare
    // contents. An object mutated in place is not read again. An explicit
    // `undefined` counts: it clears an inherited param or search key.
    VIEW_KEYS.some(
      (key) => !deepEqual(shown[key], (options as any)[key], false, true),
    )
  ) {
    link.v = view = createLinkView(router, scope, options)
  }
  const [, dest, getState, getHydrationState] = view

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [href, isActive, destination] = React.useSyncExternalStore(
    scope[1 /* subscribe */],
    getState,
    getHydrationState || getState,
  )
  const externalLink = isActive === undefined && href
  const linkDisabled = disabled || href === undefined

  const preload =
    options.reloadDocument || externalLink || linkDisabled
      ? false
      : (userPreload ?? router.options.defaultPreload)
  const preloadDelay =
    userPreloadDelay ?? router.options.defaultPreloadDelay ?? 0

  // A preload that waited takes the latest `state`, too.
  const runPreload = () => {
    router.preloadRoute(link.v![1 /* destination */]).catch((err) => {
      console.warn(err)
      if (process.env.NODE_ENV !== 'production') {
        console.warn(preloadWarning)
      }
    })
  }
  const cancel = () => {
    clearTimeout(link.t)
    link.t = undefined
  }
  // A delayed preload belongs to the destination it started for. The effect
  // below cancels it when that changes, a fresh state object alone does not.
  const enter = preloadDelay
    ? () => {
        link.t ??= setTimeout(() => {
          link.t = undefined
          runPreload()
        }, preloadDelay)
      }
    : runPreload

  // Preload side effects: `render` preloads once per link, `viewport` watches
  // the element. The cleanup also cancels a pending intent timer.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  React.useEffect(() => {
    if (preload === 'render' && !link.r) {
      link.r = true
      runPreload()
      return
    }
    if (
      preload === 'viewport' &&
      link.current &&
      typeof IntersectionObserver === 'function'
    ) {
      let active = true
      const observer = new IntersectionObserver(
        (entries) => {
          // A queued observer notification can arrive after disconnect().
          if (active) {
            if (entries.pop()?.isIntersecting) {
              enter()
            } else {
              cancel()
            }
          }
        },
        { rootMargin: '100px' },
      )
      observer.observe(link.current)
      return () => {
        active = false
        observer.disconnect()
        cancel()
      }
    }
    return preload === 'intent' && preloadDelay ? cancel : undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, href, destination, preload, preloadDelay])

  const props = collectElementProps(options, host)
  props.ref = forwardedRef ? mergeRefs(link, forwardedRef) : link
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
  bind('onFocus', enter)
  bind('onMouseEnter', enter)
  bind('onTouchStart', runPreload)
  return applyLinkState(props, options, isActive, href, linkDisabled, host)
}

// `dest` is the link's own copy of the options from the render that last
// changed the link: one stable object per link lets the router reuse
// location-independent results. It also carries the location the link
// displays, so clicks and preloads go where its href points.
// The state depends only on the scope's location: it derives once per
// location so React can bail out on an unchanged state, and derives eagerly
// inside the scope's notification.
function createLinkView(
  router: AnyRouter,
  scope: LinkScope,
  options: any,
): LinkView {
  const dest = { ...options }
  let source: ParsedLocation | undefined
  let state: _LinkState | undefined
  let hydrationState: _LinkState | undefined

  const getState = (): _LinkState => {
    // Read the location once and record it only after deriving: a
    // derivation that throws is retried instead of caching its state.
    const location = scope[0 /* getSource */]()
    if (location !== source) {
      dest._fromLocation = location
      state = _getLinkState(router, dest, dest, location, state)
      source = location
    }
    return state!
  }

  return [
    scope,
    dest,
    getState,
    // Hydration renders the server's markup, which has no hash, so an active
    // hash-sensitive link hydrates inactive and React rerenders it after.
    dest.activeOptions?.includeHash &&
      (() => {
        const state = getState()
        return state[1 /* isActive */]
          ? (hydrationState ??= [
              state[0 /* href */],
              false,
              state[2 /* destination */],
            ])
          : state
      }),
  ]
}

// Fills a forwarded ref next to the link's own one. The callback is kept while
// the forwarded ref is the same, so React attaches it again (and notifies the
// consumer) only when their ref changes. A cleanup returned by a consumer
// callback is passed through to React.
function mergeRefs(link: LinkRef, forwardedRef: React.ForwardedRef<Element>) {
  if (link.f !== forwardedRef) {
    link.f = forwardedRef
    link.m = (element) => {
      link.current = element
      if (typeof forwardedRef === 'function') {
        return forwardedRef(element)
      }
      forwardedRef!.current = element
      return undefined
    }
  }
  return link.m
}

const noop = () => {}
const STATIC_ACTIVE_OBJECT = { className: 'active' }
// The options that decide where a link goes and whether it is active, next to
// `state` and `mask`.
const VIEW_KEYS = [
  'to',
  'params',
  'search',
  'hash',
  'from',
  'unsafeRelative',
  'activeOptions',
  'href',
  'disabled',
]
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
    props.role ??= 'link'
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
  const [href, isActive] = _getLinkState(
    router,
    options,
    options,
    router.stores.location.get(),
    undefined,
    // The server does not know it.
    null,
  )
  const props = collectElementProps(options, host)
  props.ref = forwardedRef
  if (isActive === undefined && href) {
    props.href = href
    return props
  }
  return applyLinkState(
    props,
    options,
    isActive,
    href,
    options.disabled || !href,
    host,
  )
}

// A Link's own ref also holds its pending intent preload timer, its
// render-preload flag, its view and the callback that fills a forwarded ref.
type LinkRef = React.RefObject<Element | null> & {
  t?: ReturnType<typeof setTimeout>
  r?: boolean
  v?: LinkView
  f?: React.ForwardedRef<Element>
  m?: React.RefCallback<Element>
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
