import * as Vue from 'vue'
import {
  _getLinkState,
  deepEqual,
  getUrlScheme,
  preloadWarning,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'

import { useRouter } from './useRouter'
import { linkLocationContext } from './matchContext'

import type {
  AnyRouter,
  Constrain,
  LinkOptions,
  RegisteredRouter,
  RoutePaths,
  _LinkState,
} from '@tanstack/router-core'
import type { AnchorHTMLAttributes, ReservedProps } from '@vue/runtime-dom'
import type {
  ValidateLinkOptions,
  ValidateLinkOptionsArray,
} from './typePrimitives'

type EventHandler<TEvent = Event> = (e: TEvent) => void

type DataAttributes = {
  [K in `data-${string}`]?: unknown
}

type LinkHTMLAttributes = AnchorHTMLAttributes &
  ReservedProps &
  DataAttributes & {
    // Vue's runtime-dom types use lowercase event names.
    // Also accept camelCase versions for external API compatibility.
    onMouseEnter?: EventHandler<MouseEvent>
    onMouseLeave?: EventHandler<MouseEvent>
    onMouseOver?: EventHandler<MouseEvent>
    onMouseOut?: EventHandler<MouseEvent>
    onTouchStart?: EventHandler<TouchEvent>

    // `disabled` is not a valid <a> attribute, but is useful when using `asChild`.
    disabled?: boolean
  }

type PropsOfComponent<TComp> =
  // Functional components
  TComp extends (props: infer P, ...args: Array<unknown>) => any
    ? P
    : // Vue components (defineComponent, class components, etc)
      TComp extends Vue.Component<infer P>
      ? P
      : Record<string, unknown>

type AnyLinkPropsOptions = UseLinkPropsOptions<any, any, any, any, any>

export function useLinkProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string = '',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '',
>(
  options: UseLinkPropsOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): LinkHTMLAttributes {
  const [getProps] = createLinkParts(() => options as AnyLinkPropsOptions)
  // Computed at render time, not after, to avoid hydration mismatches. Callers
  // read `.value`.
  return ((isServer ?? useRouter()?.isServer)
    ? Vue.shallowRef(getProps())
    : Vue.computed(getProps)) as unknown as LinkHTMLAttributes
}

type LinkParts = [
  /** A new object for each call. */
  getProps: () => Record<string, any>,
  getState: () => _LinkState,
]

function createLinkParts(
  getOptions: () => AnyLinkPropsOptions,
  // Holds the element props that the consumer passed, `target` can be missing.
  getAttrs: () => Record<string, any> = getOptions,
): LinkParts {
  const router = useRouter()

  // Ensure router is defined before proceeding
  if (!router) {
    return [() => ({}), () => [undefined]]
  }

  // The server renders once and needs no reactivity.
  if (isServer ?? router.isServer) {
    const options = getOptions()
    const state = _getLinkState(
      router,
      options as any,
      options,
      router.stores.location.get(),
    )
    return [
      () => assignLinkProps(getOwnProps(getAttrs()), options, state),
      () => state,
    ]
  }

  const element = Vue.ref<Element | null>(null)

  // Links build from the location their match presents, or the router's live
  // one outside every match.
  const location = Vue.inject(linkLocationContext)!

  // The Link's own copy of the options that decide its state, replaced only
  // when one of them changes: the router reuses a location built from the same
  // object without reading the current location. Links routinely get inline
  // `params` and `search` objects, so compare contents. A reactive value
  // changes in place, so a reactive option value (checked one level deep, not
  // nested) gets a fresh object per location instead, re-read at each
  // navigation. A mask holds destination options of its own, so its values are
  // checked too.
  const dest = Vue.computed((prev?: Record<string, any>) => {
    const options = getOptions() as Record<string, any>
    // The location does not depend on these. A copy tracks reactive ones.
    const activeOptions = { ...options.activeOptions }
    const dest: Record<string, any> = { activeOptions }
    let same = !!prev && deepEqual(prev.activeOptions, activeOptions)
    for (const key of STATE_KEYS) {
      const value = (dest[key] = options[key])
      if (
        Vue.isProxy(value) ||
        (key === 'mask' && value && Object.values(value).some(Vue.isProxy))
      ) {
        // Track the location: a reactive value is re-read at each one.
        same = !location.value
      }
      same &&=
        // History state can contain anything, even itself.
        key === 'state' || key === 'mask'
          ? prev![key] === value
          : deepEqual(prev![key], value, false, true)
    }
    return same ? prev! : dest
  })

  // An unchanged result keeps its identity, so a navigation that leaves the
  // Link as it was notifies nothing downstream.
  const state = Vue.computed((prev?: _LinkState) => {
    const options = dest.value as any
    // Clicks and preloads go where the href points.
    options._fromLocation = location.value
    return _getLinkState(router, options, options, location.value, prev)
  })

  // The requested mode does not depend on the location, so the preload effect
  // does not run on navigations.
  const preloadMode = Vue.computed(() => {
    const { to, reloadDocument, disabled, preload } = getOptions()
    return (
      !getUrlScheme(`${to}`) &&
      !reloadDocument &&
      !disabled &&
      (preload ?? router.options.defaultPreload)
    )
  })
  const shouldPreload = () =>
    preloadMode.value && state.value[1 /* isActive */] !== undefined

  const doPreload = () => {
    router.preloadRoute(dest.value as any).catch((err: any) => {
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
    if (!shouldPreload()) {
      return
    }
    const delay =
      getOptions().preloadDelay ?? router.options.defaultPreloadDelay
    if (!delay) {
      doPreload()
      return
    }
    // A delayed preload belongs to the destination it started for.
    const href = state.value[0 /* href */]
    timer ??= setTimeout(() => {
      timer = undefined
      if (shouldPreload() && state.value[0 /* href */] === href) {
        doPreload()
      }
    }, delay)
  }

  let hasRenderPreloaded = false
  // After the mount, when the element exists.
  Vue.watchPostEffect((onCleanup) => {
    if (preloadMode.value === 'render') {
      if (!hasRenderPreloaded && shouldPreload()) {
        hasRenderPreloaded = true
        doPreload()
      }
    } else if (preloadMode.value) {
      let observer: IntersectionObserver | undefined
      if (
        preloadMode.value === 'viewport' &&
        element.value &&
        typeof IntersectionObserver === 'function'
      ) {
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
        observer.observe(element.value)
      }
      onCleanup(() => {
        observer?.disconnect()
        observer = undefined
        cancelPreload()
      })
    }
  })

  const handleClick = (e: PointerEvent): void => {
    const options = getOptions()
    // The element's own target attribute is the fallback.
    const effectiveTarget =
      options.target ??
      (e.currentTarget as HTMLAnchorElement | SVGAElement | null)?.getAttribute(
        'target',
      )

    if (
      !options.disabled &&
      !options.reloadDocument &&
      state.value[1 /* isActive */] !== undefined &&
      !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) &&
      !e.defaultPrevented &&
      (!effectiveTarget || effectiveTarget === '_self') &&
      e.button === 0
    ) {
      e.preventDefault()
      cancelPreload()

      // All is well? Navigate!
      router.navigate(dest.value as any)
    }
  }

  // The consumer's handlers run first. Vue merges the listeners of a wrapper
  // component and its parent into a list.
  const listen =
    (name: string, handler: (e: any) => void) =>
    (e: Event): void => {
      for (const own of [getOwnProps(getAttrs())[name]].flat()) {
        own?.(e)
      }
      handler(e)
    }
  const clickProps = { ref: element, onClick: listen('onClick', handleClick) }
  let intentProps: Record<string, unknown> | undefined

  return [
    () =>
      assignLinkProps(
        Object.assign(
          getOwnProps(getAttrs()),
          preloadMode.value === 'intent'
            ? (intentProps ??= {
                ...clickProps,
                onBlur: listen('onBlur', cancelPreload),
                onFocus: listen('onFocus', enqueuePreload),
                onMouseenter: listen('onMouseenter', enqueuePreload),
                onMouseleave: listen('onMouseleave', cancelPreload),
                onTouchstart: listen('onTouchstart', () => {
                  if (shouldPreload()) {
                    doPreload()
                  }
                }),
              })
            : clickProps,
        ),
        getOptions(),
        state.value,
      ),
    () => state.value,
  ]
}

const SWITCHES = [
  'replace',
  'resetScroll',
  'hashScrollIntoView',
  'startTransition',
  'viewTransition',
  'ignoreBlocker',
  'reloadDocument',
  'disabled',
] as const

// Options that decide where and how a Link navigates and whether it is active.
const STATE_KEYS = [
  ...SWITCHES,
  'to',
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
const LINK_OPTIONS = [
  ...STATE_KEYS,
  'activeOptions',
  'activeProps',
  'inactiveProps',
  'preload',
  'preloadDelay',
] as const
const LINK_OPTION_KEYS = new Set<string>([...LINK_OPTIONS, 'children'])

// Vue names a DOM event `onMouseenter`. The Link accepts these names for it too.
const EVENT_ALIASES: Record<string, string> = {
  onMouseEnter: 'onMouseenter',
  onMouseLeave: 'onMouseleave',
  onMouseOver: 'onMouseover',
  onMouseOut: 'onMouseout',
  onTouchStart: 'onTouchstart',
}

const STATIC_ACTIVE_PROPS = { class: 'active' }

/** The element props that the consumer passed. */
function getOwnProps(attrs: Record<string, any>): Record<string, any> {
  const props: Record<string, any> = {}
  for (const key in attrs) {
    const value = attrs[key]
    // The server prints an undefined class or style as an empty attribute.
    if (value !== undefined && !LINK_OPTION_KEYS.has(key)) {
      props[EVENT_ALIASES[key] ?? key] = value
    }
  }
  return props
}

/** Adds what a Link sets itself. */
function assignLinkProps(
  props: Record<string, any>,
  options: AnyLinkPropsOptions,
  [href, isActive, destination]: _LinkState,
): Record<string, any> {
  const disabled = options.disabled || !href
  if (options.target !== undefined) {
    props.target = options.target
  }
  if (disabled) {
    props.role ??= 'link'
    props['aria-disabled'] = true
  }
  if (isActive) {
    props['data-status'] = 'active'
    props['aria-current'] = 'page'
  }

  // The element props of a Link to a full URL pass through as given.
  if (destination !== undefined) {
    let stateProps: any = isActive
      ? options.activeProps || STATIC_ACTIVE_PROPS
      : options.inactiveProps
    if (typeof stateProps === 'function') {
      stateProps = stateProps()
    }
    for (const key in stateProps) {
      const value = stateProps[key]
      props[key] =
        key === 'class' && props.class
          ? [props.class, value]
          : key === 'style'
            ? Vue.normalizeStyle([props.style, value])
            : value
    }
  }

  // State props never replace the validated `href`.
  props.href = disabled ? undefined : href
  return props
}

// Type definitions
export type UseLinkPropsOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends RoutePaths<TRouter['routeTree']> | string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends RoutePaths<TRouter['routeTree']> | string = TFrom,
  TMaskTo extends string = '.',
> = ActiveLinkOptions<'a', TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
  LinkHTMLAttributes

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
  (TComp extends keyof HTMLElementTagNameMap
    ? LinkHTMLAttributes
    : PropsOfComponent<TComp>) & {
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
  children?: Vue.VNodeChild | ((state: { isActive: boolean }) => Vue.VNodeChild)
}

type LinkComponentVueProps<TComp> = TComp extends keyof HTMLElementTagNameMap
  ? Omit<LinkHTMLAttributes, keyof CreateLinkProps>
  : Omit<PropsOfComponent<TComp>, keyof CreateLinkProps>

export type LinkComponentProps<
  TComp = 'a',
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = '.',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = LinkComponentVueProps<TComp> &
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
) => Vue.VNode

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
  ): Vue.VNode
}

export function createLink<const TComp>(
  Comp: Constrain<TComp, any, (props: CreateLinkProps) => Vue.VNode>,
): LinkComponent<TComp> {
  return defineLink(Comp, true) as any
}

function defineLink(Component: any, isCustom?: boolean) {
  return Vue.defineComponent({
    name: 'Link',
    inheritAttrs: false,
    props: [...LINK_OPTIONS, 'target'],
    setup(props, { slots }) {
      const instance = Vue.getCurrentInstance()!
      const rawProps = Vue.toRaw(props) as AnyLinkPropsOptions
      // In a template, `<Link replace>` passes an empty string. Vue itself would
      // only read it as `true` for declared booleans, and check each of them
      // whenever the parent renders the Link.
      const readSwitches = () => {
        for (const key of SWITCHES) {
          if ((rawProps[key] as unknown) === '') {
            rawProps[key] = true
          }
        }
      }
      readSwitches()
      let getOptions = () => rawProps
      if (!(isServer ?? useRouter()?.isServer)) {
        // Reading a prop from its proxy tracks it. One ref for all of them is
        // enough: Vue changes them in place when the parent renders the Link.
        const options = Vue.shallowRef(rawProps)
        let vnode = instance.vnode
        Vue.onBeforeUpdate(() => {
          if (vnode !== instance.vnode) {
            vnode = instance.vnode
            readSwitches()
            Vue.triggerRef(options)
          }
        })
        getOptions = () => options.value
      }
      const [getProps, getState] = createLinkParts(
        getOptions,
        () => instance.attrs,
      )

      return () => {
        const linkProps = getProps()
        const content = slots.default
          ? slots.default({ isActive: !!getState()[1 /* isActive */] })
          : []

        if (isCustom) {
          linkProps.disabled ??= !linkProps.href
        }
        // Special handling for SVG links - wrap an <a> inside the SVG
        if (Component === 'svg') {
          delete linkProps.class
          return Vue.h('svg', {}, [Vue.h('a', linkProps, content)])
        }
        // Functional components may expect children as a prop like in Solid.
        if (typeof Component !== 'string') {
          linkProps.children = content
        }
        return Vue.h(Component, linkProps, content)
      }
    },
  })
}

/**
 * Link component with proper TypeScript generics support
 */
export const Link = /* @__PURE__ */ defineLink(
  'a',
) as unknown as Vue.Component<unknown> &
  Vue.Component<CreateLinkProps> &
  LinkComponent<'a'>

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
