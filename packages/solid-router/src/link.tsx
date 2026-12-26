import * as Solid from 'solid-js'

import {
  _getLinkState,
  functionalUpdate,
  preloadWarning,
} from '@tanstack/router-core'

import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic, assign } from 'solid-js/web'
import { useRouter } from './useRouter'
import { nearestMatchContext } from './matchContext'

import { useHydrated } from './ClientOnly'
import type {
  AnyRouter,
  Constrain,
  LinkOptions,
  RegisteredRouter,
  RoutePaths,
  _LinkState,
} from '@tanstack/router-core'
import type {
  ValidateLinkOptions,
  ValidateLinkOptionsArray,
} from './typePrimitives'

export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string = '',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): Solid.ComponentProps<'a'> {
  return mergeLinkProps(options, LINK_OPTION_KEYS, createLinkParts(options))
}

type ElementProps = Record<string, any>

type LinkParts = [
  linkState: () => _LinkState,
  /** Adds the element props that a Link sets itself, with its class and style. */
  setLinkProps: (target: ElementProps) => ElementProps,
  /** Only in the browser. */
  ref?: (element: Element) => void,
]

function createLinkParts(options: ElementProps, from?: string): LinkParts {
  const router = useRouter()

  const getDestination = () => {
    const dest: ElementProps = {}
    for (const key of NAVIGATION_KEYS) {
      dest[key] = options[key]
    }
    dest.from ??= from
    return dest
  }

  // The server renders one location and needs no reactivity.
  if (isServer ?? router.isServer) {
    const state = _getLinkState(
      router,
      // The router copies options with an `href`. That would create the
      // children a second time.
      (from || options.href ? getDestination() : options) as any,
      options,
      router.stores.location.get(),
    )
    return [() => state, (target) => assignLinkProps(target, options, state)]
  }

  // Outside of every match, links build from the live location.
  const currentLocation =
    Solid.useContext(nearestMatchContext)[2 /* location */] ??
    router.stores.location.get

  // The Link's own destination options, replaced only when a destination prop
  // changes: the router reuses a location built from the same object without
  // reading the current location. A Solid store changes in place, so a store
  // prop value (checked one level deep, not nested) gets a fresh object per
  // location instead, re-reading the store at each navigation as before. A
  // mask holds destination options of its own, so its values are checked too.
  const dest = Solid.createMemo(() => {
    const dest: any = getDestination()
    if (
      Object.values(dest).some(isStore) ||
      Object.values(dest.mask ?? {}).some(isStore)
    ) {
      currentLocation()
    }
    return dest
  })

  // Only a hydrating client renders the server's hash-less active state first.
  const hasHydrated = Solid.sharedConfig.context ? useHydrated() : undefined

  // An unchanged result keeps its identity, so a navigation that leaves the
  // Link as it was notifies nothing downstream.
  const linkState = Solid.createMemo((prev?: _LinkState) => {
    const location = currentLocation()
    const destination = dest()
    // Clicks and preloads go where the href points.
    destination._fromLocation = location
    return _getLinkState(
      router,
      destination,
      options,
      location,
      prev,
      hasHydrated && !hasHydrated() ? '' : undefined,
    )
  })

  const preload = () => {
    const mode = options.preload ?? router.options.defaultPreload
    // A Link without a mode does not depend on its state here.
    return (
      mode &&
      !options.reloadDocument &&
      !options.disabled &&
      linkState()[1 /* isActive */] !== undefined &&
      mode
    )
  }

  const doPreload = () => {
    router.preloadRoute(dest()).catch((err: any) => {
      console.warn(err)
      if (process.env.NODE_ENV !== 'production') {
        console.warn(preloadWarning)
      }
    })
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const cancelPreload = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const enqueuePreload = () => {
    const delay = options.preloadDelay ?? router.options.defaultPreloadDelay
    if (!delay) {
      doPreload()
      return
    }
    timer ??= setTimeout(() => {
      timer = undefined
      doPreload()
    }, delay)
  }

  const [element, setElement] = Solid.createSignal<Element>()
  let hasRenderFetched = false
  Solid.createEffect(() => {
    const mode = preload()
    if (mode === 'render') {
      if (!hasRenderFetched) {
        hasRenderFetched = true
        Solid.untrack(doPreload)
      }
    } else if (mode) {
      const target = mode === 'viewport' && element()
      let observer: IntersectionObserver | undefined
      if (target && typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(
          (entries) => {
            // Queued notifications can arrive after this effect has cleaned up.
            if (observer) {
              if (entries.pop()?.isIntersecting) {
                enqueuePreload()
              } else {
                cancelPreload()
              }
            }
          },
          { rootMargin: '100px' },
        )
        observer.observe(target)
      }
      Solid.onCleanup(() => {
        observer?.disconnect()
        observer = undefined
        cancelPreload()
      })
    }
  })

  const handleClick = (e: MouseEvent) => {
    // The element's own target attribute is the fallback.
    const effectiveTarget =
      options.target ??
      (e.currentTarget as HTMLAnchorElement | SVGAElement).getAttribute(
        'target',
      )

    if (
      !options.disabled &&
      linkState()[1 /* isActive */] !== undefined &&
      !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) &&
      !e.defaultPrevented &&
      (!effectiveTarget || effectiveTarget === '_self') &&
      e.button === 0
    ) {
      e.preventDefault()
      cancelPreload()

      // All is well? Navigate!
      // N.B. we don't call `router.commitLocation(next) here because we want to run `validateSearch` before committing
      router.navigate(dest())
    }
  }

  // The consumer's handler runs before the Link's own one and can prevent it.
  const listen =
    (name: string, handler: (event: any) => void) => (event: Event) => {
      const own = options[name]
      if (own) {
        if (typeof own === 'function') {
          own(event)
        } else {
          own[0](own[1], event)
        }
        if (event.defaultPrevented) {
          return
        }
      }
      handler(event)
    }
  const clickHandler = { onClick: listen('onClick', handleClick) }
  let intentHandlers: ElementProps | undefined
  const getHandlers = () =>
    preload() === 'intent'
      ? (intentHandlers ??= {
          ...clickHandler,
          onBlur: listen('onBlur', cancelPreload),
          onFocus: listen('onFocus', enqueuePreload),
          onMouseEnter: listen('onMouseEnter', enqueuePreload),
          onMouseOver: listen('onMouseOver', enqueuePreload),
          onMouseLeave: listen('onMouseLeave', cancelPreload),
          onMouseOut: listen('onMouseOut', cancelPreload),
          onTouchStart: listen('onTouchStart', doPreload),
        })
      : clickHandler

  // An element prop that throws leaves no other result.
  let latest = options
  return [
    linkState,
    (target) =>
      (latest = assignLinkProps(target, options, linkState(), getHandlers())),
    // One ref callback per element. The selected state props' ref, else the
    // Link's own, receives the element once; a state change does not re-call it.
    (el) => {
      setElement(el)
      const ref = latest.ref ?? options.ref
      if (typeof ref === 'function') {
        ref(el)
      }
    },
  ]
}

function assignLinkProps(
  target: ElementProps,
  options: ElementProps,
  [href, isActive]: _LinkState,
  handlers?: ElementProps,
): ElementProps {
  const disabled = options.disabled || !href
  const stateProps: ElementProps | undefined = functionalUpdate(
    isActive
      ? (options.activeProps ?? STATIC_ACTIVE_PROPS)
      : options.inactiveProps,
    {},
  )
  const baseClass = options.class
  const stateClass = stateProps?.class
  const className =
    baseClass && stateClass
      ? `${baseClass} ${stateClass}`
      : baseClass || stateClass
  const baseStyle = options.style
  const stateStyle = stateProps?.style
  Object.assign(target, handlers, disabled && STATIC_DISABLED_PROPS)
  for (const key in stateProps) {
    // Like in Solid's `mergeProps`, a missing value replaces nothing.
    if (stateProps[key] !== undefined) {
      target[key] = stateProps[key]
    }
  }
  return Object.assign(
    target,
    // State props can override element props, but not routing options.
    { href, disabled, target: options.target },
    className && { class: className },
    // A copy: it tracks the properties of a style store.
    (baseStyle || stateStyle) && { style: { ...baseStyle, ...stateStyle } },
    isActive && STATIC_ACTIVE_ATTRIBUTES,
  )
}

/** The props of a Link for a component that reads each of them on its own. */
function mergeLinkProps(
  options: ElementProps,
  ownKeys: Array<string>,
  [, setLinkProps, ref]: LinkParts,
  children?: { children: Solid.JSX.Element },
): any {
  const getProps = () => setLinkProps({})
  return Solid.mergeProps(
    Solid.splitProps(options, ownKeys)[1],
    // `mergeProps` memoizes a function in the browser only.
    ref ? getProps : getProps(),
    // Reading the ref does not track the memo.
    { ref },
    children,
  )
}

const getChildren =
  (props: ElementProps, [linkState]: LinkParts) =>
  (): Solid.JSX.Element => {
    // Every read of the prop can create the children again.
    const children = props.children
    return typeof children === 'function'
      ? children({
          get isActive() {
            return !!linkState()[1 /* isActive */]
          },
        })
      : children
  }

/** All props of a Link's own anchor. */
function getAnchorProps(
  props: ElementProps,
  [, setLinkProps]: LinkParts,
): ElementProps {
  const anchorProps: ElementProps = {}
  for (const key in props) {
    if (!LINK_ELEMENT_KEYS.includes(key)) {
      const value = props[key]
      // Solid writes to the array of a bound listener, links can share it.
      anchorProps[key] = Array.isArray(value) ? [...value] : value
    }
  }
  return setLinkProps(anchorProps)
}

/**
 * Keeps an anchor up to date. It gets its props as one plain object per
 * change: a proxy, as in a JSX spread, would resolve every single property.
 */
function createAnchorRef(props: ElementProps, parts: LinkParts) {
  const previous = {}
  let anchor: Element | undefined
  let anchorProps: ElementProps
  const update = () => assign(anchor!, anchorProps, false, true, previous, true)
  // The first run comes before the anchor. That reads the props before the
  // anchor takes its hydration key, like on the server.
  Solid.createRenderEffect(() => {
    anchorProps = getAnchorProps(props, parts)
    if (anchor) {
      update()
    }
  })
  return (element: Element) => {
    anchor = element
    update()
    parts[2 /* ref */]!(element)
  }
}

// `assign` sets the real handler. An event in the JSX lets the compiler replay
// a click that came before the hydration.
const noop = () => {}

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
  'target',
  'disabled',
  'class',
  'style',
]
// A Link also consumes its children, and drops `type`.
const LINK_ELEMENT_KEYS = [...LINK_OPTION_KEYS, 'children', 'type']
const STATIC_ACTIVE_PROPS = { class: 'active' }
const STATIC_DISABLED_PROPS = {
  role: 'link' as const,
  'aria-disabled': true,
}
const STATIC_ACTIVE_ATTRIBUTES = {
  'data-status': 'active',
  'aria-current': 'page',
}

export type UseLinkPropsOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '.',
> = ActiveLinkOptions<'a', TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  Omit<Solid.ComponentProps<'a'>, 'style'> & { style?: Solid.JSX.CSSProperties }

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
  children?:
    | Solid.JSX.Element
    | ((state: { isActive: boolean }) => Solid.JSX.Element)
}

type LinkComponentSolidProps<TComp> = TComp extends Solid.ValidComponent
  ? Omit<Solid.ComponentProps<TComp>, keyof CreateLinkProps>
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
) => Solid.JSX.Element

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
  ): Solid.JSX.Element
}

export function createLink<const TComp>(
  Comp: Constrain<TComp, any, (props: CreateLinkProps) => Solid.JSX.Element>,
): LinkComponent<TComp> {
  const Component = Comp as Solid.ValidComponent
  return (props: ElementProps) => {
    const router = useRouter()
    const parts = createLinkParts(props)
    const getContent = getChildren(props, parts)
    if (Component === 'svg') {
      const setLinkProps = parts[1]
      // An SVG element has no `className` to set.
      parts[1] = (target) => {
        delete setLinkProps(target).class
        return target
      }
      if (isServer ?? router.isServer) {
        const anchorProps = getAnchorProps(props, parts)
        return (
          <svg>
            <a {...anchorProps}>{getContent()}</a>
          </svg>
        )
      }
      const ref = createAnchorRef(props, parts)
      return (
        <svg>
          <a ref={ref} onClick={noop}>
            {getContent()}
          </a>
        </svg>
      )
    }

    // A component may read its children more than once.
    const children = Solid.createMemo(getContent)
    const linkProps = mergeLinkProps(props, LINK_ELEMENT_KEYS, parts, {
      get children() {
        return children()
      },
    })
    return typeof Component === 'function' ? (
      <Component {...linkProps} />
    ) : (
      <Dynamic component={Component} {...linkProps} />
    )
  }
}

/** The `Link` of a route passes the path that it starts from. */
export function renderLink(props: ElementProps, from?: string) {
  const router = useRouter()
  const parts = createLinkParts(props, from)
  const children = getChildren(props, parts)
  if (isServer ?? router.isServer) {
    const anchorProps = getAnchorProps(props, parts)
    return <a {...anchorProps}>{children()}</a>
  }
  const ref = createAnchorRef(props, parts)
  return (
    <a ref={ref} onClick={noop}>
      {children()}
    </a>
  )
}

export const Link = ((props: ElementProps) =>
  renderLink(props)) as LinkComponent<'a'>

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
