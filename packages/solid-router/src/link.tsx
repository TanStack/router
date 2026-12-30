import * as Solid from 'solid-js'

import {
  _isRouteDeparting,
  deepEqual,
  functionalUpdate,
  getUrlScheme,
  hasKeys,
  isDangerousProtocol,
  preloadWarning,
  removeTrailingSlash,
} from '@tanstack/router-core'

import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from '@solidjs/web'
import { useRouter } from './useRouter'
import { nearestMatchContext } from './matchContext'

import { useIntersectionObserver } from './utils'

import { useHydrated } from './ClientOnly'
import type {
  AnyRouter,
  Constrain,
  LinkOptions,
  ParsedLocation,
  RegisteredRouter,
  RoutePaths,
} from '@tanstack/router-core'
import type {
  ValidateLinkOptions,
  ValidateLinkOptionsArray,
} from './typePrimitives'
import type { ComponentProps, JSX, ValidComponent } from '@solidjs/web'

function mergeRefs<T>(...refs: Array<unknown>): (el: T) => void {
  const setRef = (ref: unknown, el: T) => {
    if (typeof ref === 'function') {
      ref(el)
    } else if (Array.isArray(ref)) {
      for (const nestedRef of ref) {
        setRef(nestedRef, el)
      }
    }
  }

  return (el: T) => {
    for (const ref of refs) {
      setRef(ref, el)
    }
  }
}

export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string = '',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): ComponentProps<'a'> {
  return createLinkProps(options, LINK_OPTION_KEYS, false)
}

function createLinkProps<
  TRouter extends AnyRouter,
  TFrom extends string,
  TTo extends string,
  TMaskFrom extends string,
  TMaskTo extends string,
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  omitKeys: Array<string>,
  nativeAnchor: boolean,
): ComponentProps<'a'> {
  const router = useRouter()
  const shouldHydrateHash = !isServer && !!router.options.ssr
  const hasHydrated = useHydrated()

  let hasRenderFetched = false

  const local = options

  const propsSafeToSpread: Record<string, any> = Solid.omit(
    options as Record<string, any>,
    ...omitKeys,
  )

  // A live match never changes route, so read it once without tracking.
  const routeId = Solid.untrack(Solid.useContext(nearestMatchContext)[0])

  // While a publishing navigation leaves the Link's route, keep the location
  // the route still presents so the Link does no work. The route unmounts
  // when that navigation commits, and any other outcome publishes a newer
  // location. Compare by identity: a same-href navigation can change state.
  let holding = false
  const currentLocation = Solid.createMemo(
    (prev?: ParsedLocation) => {
      const location = router.stores.location.get()
      holding = !!prev && !!_isRouteDeparting(router, routeId, location)
      return holding ? prev! : location
    },
    { sync: true },
  )

  // The Link's own destination options, replaced only when a destination prop
  // changes: the router reuses a location built from the same object without
  // reading the current location. A Solid store changes in place, so a store
  // prop value (checked one level deep, not nested) gets a fresh object per
  // location instead, re-reading the store at each navigation as before. A
  // mask holds destination options of its own, so its values are checked too.
  const dest = Solid.createMemo(
    () => {
      const dest: any = {}
      for (const key of NAVIGATION_KEYS) {
        const value = (dest[key] = (options as any)[key])
        if (
          isStore(value) ||
          (key === 'mask' && value && Object.values(value).some(isStore))
        ) {
          currentLocation()
        }
      }
      return dest
    },
    { lazy: true, sync: true },
  )

  // Everything the Link derives from its destination and the location, in
  // one computation: [element href, external href (null when blocked),
  // active]. An unchanged result keeps its identity, so a navigation that
  // leaves the Link as it was notifies nothing downstream.
  const linkState = Solid.createMemo(
    (prev?: LinkState): LinkState => {
      const location = currentLocation()
      const to = local.to
      const disabled = local.disabled
      const scheme = typeof to === 'string' && getUrlScheme(to)
      let href: string | undefined
      let external: string | null | undefined
      let active = false
      if (scheme) {
        if (router.protocolAllowlist.has(scheme)) {
          external = to
        } else {
          if (process.env.NODE_ENV !== 'production') {
            console.warn(`Blocked Link with dangerous protocol: ${to}`)
          }
          external = null
        }
      } else {
        const options_ = dest()
        // Clicks and preloads go where the href points.
        options_._fromLocation = location
        // untrack because router-core will also access stores, which are signals in solid
        const next = Solid.untrack(() => router.buildLocation(options_))
        if (!disabled) {
          // Use publicHref - it contains the correct href for display
          // When a rewrite changes the origin, publicHref is the full URL
          // Otherwise it's the origin-stripped path
          // This avoids constructing URL objects in the hot path
          const shown = next.maskedLocation ?? next
          const publicHref = shown.publicHref
          const shownHref = shown.external
            ? publicHref
            : router.history.createHref(publicHref) || '/'
          if (
            (shown.external || shownHref !== publicHref) &&
            isDangerousProtocol(shownHref, router.protocolAllowlist)
          ) {
            if (process.env.NODE_ENV !== 'production') {
              console.warn(`Blocked Link with dangerous protocol: ${shownHref}`)
            }
          } else {
            href = shownHref
          }
        }
        external =
          !href && !disabled
            ? null
            : href && getUrlScheme(href)
              ? href
              : undefined
        if (external === undefined) {
          const activeOptions = local.activeOptions
          const currentPath = removeTrailingSlash(
            location.pathname,
            router.basepath,
          )
          const nextPath = removeTrailingSlash(next.pathname, router.basepath)
          // Both modes compare normalized paths; fuzzy matches need a segment boundary.
          active =
            (activeOptions?.exact
              ? currentPath === nextPath
              : currentPath.startsWith(nextPath) &&
                (currentPath.length === nextPath.length ||
                  currentPath[nextPath.length] === '/')) &&
            (!(activeOptions?.includeSearch ?? true) ||
              deepEqual(
                location.search,
                next.search,
                !activeOptions?.exact,
                activeOptions?.explicitUndefined,
              )) &&
            (!activeOptions?.includeHash ||
              (shouldHydrateHash && !hasHydrated() ? '' : location.hash) ===
                next.hash)
        }
      }
      href = external === null ? undefined : external || href
      return prev &&
        prev[0 /* href */] === href &&
        prev[1 /* external */] === external &&
        prev[2 /* active */] === active
        ? prev
        : [href, external, active]
    },
    { lazy: true, sync: true },
  )

  const preload = Solid.createMemo(
    () => {
      if (
        local.reloadDocument ||
        linkState()[1 /* external */] !== undefined ||
        local.disabled
      ) {
        return false
      }
      return local.preload ?? router.options.defaultPreload
    },
    { lazy: true, sync: true },
  )
  const preloadDelay = () =>
    local.preloadDelay ?? router.options.defaultPreloadDelay ?? 0

  // A Link holding its departing route's location goes where its href points.
  // Otherwise a held Solid 2 transition can leave it on a stale location, so
  // build from the router's.
  const navigationOptions = () => {
    const options_ = Solid.untrack(dest)
    return holding ? options_ : { ...options_, _fromLocation: undefined }
  }

  const doPreload = () =>
    router.preloadRoute(navigationOptions()).catch((err: any) => {
      console.warn(err)
      console.warn(preloadWarning)
    })

  const [ref, setRefSignal] = Solid.createSignal<Element | null>(null)

  const setRef = (el: Element | null) => {
    Solid.runWithOwner(null, () => {
      setRefSignal(el)
    })
  }

  let preloadTimeout: ReturnType<typeof setTimeout> | undefined
  const cancelPreload = () => {
    clearTimeout(preloadTimeout)
    preloadTimeout = undefined
  }

  const enqueuePreload = (
    e?: MouseEvent | FocusEvent | IntersectionObserverEntry,
  ) => {
    if (!e) {
      cancelPreload()
      return
    }

    if (
      !(
        (e as IntersectionObserverEntry).isIntersecting ??
        preload() === 'intent'
      )
    ) {
      if ((e as IntersectionObserverEntry).isIntersecting === false) {
        cancelPreload()
      }
      return
    }

    if (!preloadDelay()) {
      doPreload()
      return
    }

    preloadTimeout ??= setTimeout(() => {
      preloadTimeout = undefined
      doPreload()
    }, preloadDelay())
  }

  useIntersectionObserver(ref, enqueuePreload, preload)

  Solid.createEffect(preload, (preloadValue) => {
    if (hasRenderFetched) {
      return
    }
    if (preloadValue === 'render') {
      Solid.untrack(() => doPreload())
      hasRenderFetched = true
    }
  })

  // The click handler
  const handleClick = (e: MouseEvent) => {
    // Check actual element's target attribute as fallback
    const elementTarget = (
      e.currentTarget as HTMLAnchorElement | SVGAElement
    ).getAttribute('target')
    const effectiveTarget =
      local.target !== undefined ? local.target : elementTarget

    if (
      !local.disabled &&
      linkState()[1 /* external */] === undefined &&
      !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) &&
      !e.defaultPrevented &&
      (!effectiveTarget || effectiveTarget === '_self') &&
      e.button === 0
    ) {
      e.preventDefault()
      cancelPreload()

      // All is well? Navigate!
      // N.B. we don't call `router.commitLocation(next) here because we want to run `validateSearch` before committing
      router.navigate(navigationOptions())
    }
  }

  const handleTouchStart = () => {
    if (preload() !== 'intent') return
    doPreload()
  }

  const handleLeave = () => {
    if (preload() === 'intent') {
      cancelPreload()
    }
  }

  // Native SSR anchors never serialize handlers. Custom components and
  // callers of useLinkProps can inspect them even on the server.
  const handlers =
    (isServer ?? router.isServer) && nativeAnchor
      ? null
      : {
          onClick: createComposedHandler(() => local.onClick, handleClick),
          onBlur: createComposedHandler(() => local.onBlur, handleLeave),
          onFocus: createComposedHandler(() => local.onFocus, enqueuePreload),
          onMouseEnter: createComposedHandler(
            () => local.onMouseEnter,
            enqueuePreload,
          ),
          onMouseOver: createComposedHandler(
            () => local.onMouseOver,
            enqueuePreload,
          ),
          onMouseLeave: createComposedHandler(
            () => local.onMouseLeave,
            handleLeave,
          ),
          onMouseOut: createComposedHandler(
            () => local.onMouseOut,
            handleLeave,
          ),
          onTouchStart: createComposedHandler(
            () => local.onTouchStart,
            handleTouchStart,
          ),
        }

  type ResolvedLinkStateProps = Omit<ComponentProps<'a'>, 'style'> & {
    style?: JSX.CSSProperties
  }

  const resolveLinkStateProps = (): ResolvedLinkStateProps => {
    const [href, external, active] = linkState()
    const disabled = !!local.disabled || external === null
    // Solid does not delegate mouseenter/mouseleave/focus/blur, so composed
    // intent handlers would install real listeners on every anchor. Without
    // intent preloading they only forward, so the user's handler goes as is.
    const events = handlers && preload() === 'intent' ? handlers : local
    const base: Record<string, any> = handlers
      ? {
          onClick: handlers.onClick,
          onBlur: events.onBlur,
          onFocus: events.onFocus,
          onMouseEnter: events.onMouseEnter,
          onMouseOver: events.onMouseOver,
          onMouseLeave: events.onMouseLeave,
          onMouseOut: events.onMouseOut,
          onTouchStart: events.onTouchStart,
          href,
          disabled,
          target: local.target,
        }
      : { href, disabled, target: local.target }
    if (disabled) {
      Object.assign(base, STATIC_DISABLED_PROPS)
    }

    if (
      local.activeProps === undefined &&
      local.inactiveProps === undefined &&
      local.class === undefined &&
      local.style === undefined
    ) {
      return (
        active ? Object.assign(base, STATIC_DEFAULT_ACTIVE_ATTRIBUTES) : base
      ) as ResolvedLinkStateProps
    }

    const stateProps: ResolvedLinkStateProps =
      functionalUpdate(
        ((active ? local.activeProps : local.inactiveProps) ??
          (active ? STATIC_ACTIVE_PROPS : EMPTY_OBJECT)) as any,
        {},
      ) ?? EMPTY_OBJECT
    const baseStyle = local.style
    const stateStyle = stateProps.style
    // Snapshot reactive style properties so in-place updates remain observable.
    const style =
      baseStyle || stateStyle ? { ...baseStyle, ...stateStyle } : undefined
    const baseClass = local.class
    const stateClass = stateProps.class
    const hasBaseClass = Boolean(baseClass) || baseClass === 0
    const hasStateClass = Boolean(stateClass) || stateClass === 0
    const className = hasBaseClass
      ? hasStateClass
        ? typeof baseClass === 'string' && typeof stateClass === 'string'
          ? `${baseClass} ${stateClass}`
          : [baseClass, stateClass]
        : baseClass
      : stateClass

    return {
      ...base,
      ...stateProps,
      // State props can override element props, but not routing options.
      href,
      disabled,
      target: base.target,
      ...(style && hasKeys(style) && { style }),
      ...((hasBaseClass || hasStateClass) && { class: className }),
      ...(active && STATIC_ACTIVE_ATTRIBUTES),
    } as ResolvedLinkStateProps
  }

  // `merge` memoizes this itself; the ref reads its latest result.
  let resolved: ResolvedLinkStateProps | undefined
  const resolvedProps = () => (resolved = resolveLinkStateProps())

  // One ref callback per element. The selected state props' ref, else the
  // Link's own, receives the element once; a state change does not re-call it.
  const linkRef = mergeRefs(setRef, (el: Element) => {
    mergeRefs(Solid.untrack(() => resolved?.ref ?? local.ref))(el)
  })

  return Solid.merge(propsSafeToSpread, resolvedProps, {
    ref: linkRef,
  }) as any
}

// [element href, external href (null when blocked), active]
type LinkState = [
  href: string | undefined,
  external: string | null | undefined,
  active: boolean,
]

const isStore = (value: any): boolean => !!value?.[Solid.$PROXY]

// Props that decide where and how a Link navigates.
const NAVIGATION_KEYS = [
  'to',
  'reloadDocument',
  'replace',
  'resetScroll',
  'hashScrollIntoView',
  'startTransition',
  'viewTransition',
  'ignoreBlocker',
  'params',
  'search',
  'hash',
  'state',
  'mask',
  'unsafeRelative',
  'from',
  'href',
] as const
// Options the Link consumes; every other option is an element prop.
const LINK_OPTION_KEYS = [
  ...NAVIGATION_KEYS,
  'activeProps',
  'inactiveProps',
  'activeOptions',
  'preload',
  'preloadDelay',
  'preloadIntentProximity',
  'target',
  'disabled',
  'style',
  'class',
  'onClick',
  'onBlur',
  'onFocus',
  'onMouseEnter',
  'onMouseLeave',
  'onMouseOver',
  'onMouseOut',
  'onTouchStart',
]
const LINK_PROP_KEYS = [...LINK_OPTION_KEYS, '_asChild', 'children']

const STATIC_ACTIVE_PROPS = { class: 'active' }
const EMPTY_OBJECT = {}
const STATIC_DEFAULT_ACTIVE_ATTRIBUTES = {
  class: 'active',
  'data-status': 'active',
  'aria-current': 'page',
}
const STATIC_DISABLED_PROPS = {
  role: 'link' as const,
  'aria-disabled': 'true',
}
const STATIC_ACTIVE_ATTRIBUTES = {
  'data-status': 'active',
  'aria-current': 'page',
}

/** Call a JSX.EventHandlerUnion with the event. */
function callHandler<T, TEvent extends Event>(
  event: TEvent & { currentTarget: T; target: Element },
  handler: JSX.EventHandlerUnion<T, TEvent>,
) {
  if (typeof handler === 'function') {
    handler(event)
  } else {
    handler[0](handler[1], event)
  }
  return event.defaultPrevented
}

function createComposedHandler<T, TEvent extends Event>(
  getHandler: () => JSX.EventHandlerUnion<T, TEvent> | undefined,
  fallback: (event: TEvent) => void,
) {
  return (event: TEvent & { currentTarget: T; target: Element }) => {
    const handler = getHandler()
    if (!handler || !callHandler(event, handler)) fallback(event)
  }
}

export type UseLinkPropsOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '.',
> = ActiveLinkOptions<'a', TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  Omit<ComponentProps<'a'>, 'style'> & { style?: JSX.CSSProperties }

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
  LinkComponentSolidProps<TComp> & {
    [key: `data-${string}`]: unknown
  }
>

export interface ActiveLinkOptionProps<TComp = 'a'> {
  /**
   * A function that returns additional props for the `active` state of this link.
   * These props override other props passed to the link (`style`'s are merged, `class`'s are concatenated)
   */
  activeProps?: ActiveLinkProps<TComp> | (() => ActiveLinkProps<TComp>)
  /**
   * A function that returns additional props for the `inactive` state of this link.
   * These props override other props passed to the link (`style`'s are merged, `class`'s are concatenated)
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
  children?: JSX.Element | ((state: { isActive: boolean }) => JSX.Element)
}

type LinkComponentSolidProps<TComp> = TComp extends ValidComponent
  ? Omit<ComponentProps<TComp>, keyof CreateLinkProps>
  : never

export type LinkComponentProps<
  TComp = 'a',
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = LinkComponentSolidProps<TComp> &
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
) => JSX.Element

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
  ): JSX.Element
}

export function createLink<const TComp>(
  Comp: Constrain<TComp, any, (props: CreateLinkProps) => JSX.Element>,
): LinkComponent<TComp> {
  return (props) => <Link {...props} _asChild={Comp} />
}

export const Link: LinkComponent<'a'> = (props) => {
  const asChild = Solid.untrack(() => (props as any)._asChild)
  // Read navigation options directly; only the element spread needs a filtered view.
  const linkProps = Solid.omit(
    createLinkProps(props as any, LINK_PROP_KEYS, !asChild),
    'type',
  )

  // Resolve children once using Solid.children to avoid
  // re-accessing the children getter (which in Solid 2.0 would
  // re-invoke createComponent each time for JSX children).
  const resolvedChildren = Solid.children(() => props.children as JSX.Element)
  const children = () => {
    const ch = resolvedChildren()
    if (typeof ch === 'function') {
      return (ch as Function)({
        get isActive() {
          return (linkProps as any)['data-status'] === 'active'
        },
      })
    }

    return ch
  }

  if (asChild === 'svg') {
    const svgLinkProps = Solid.omit(linkProps, 'class')
    return (
      <svg>
        <a {...svgLinkProps}>{children()}</a>
      </svg>
    )
  }

  if (!asChild) {
    return <a {...linkProps}>{children()}</a>
  }

  return (
    <Dynamic component={asChild as ValidComponent} {...linkProps}>
      {children()}
    </Dynamic>
  )
}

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

export const linkOptions: LinkOptionsFn<'a'> = (options) => {
  return options as any
}
