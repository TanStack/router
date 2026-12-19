'use client'

import * as React from 'react'
import { jsx } from 'react/jsx-runtime'
import {
  _isRouteDeparting,
  getUrlScheme,
  replaceEqualDeep,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import {
  ROUTER_OPTION_KEYS,
  composeHandlers,
  getHrefOption,
  resolveExternalLink,
  resolveIsActive,
} from './link'
import { createLinkScope, matchContext } from './matchContext'
import { useRouter } from './useRouter'
import type {
  ActiveOptions,
  AnyRouter,
  NavigateOptions,
  ParsedLocation,
  RegisteredRouter,
} from '@tanstack/router-core'
import type { LinkPropsChildren } from './link'
import type { LinkPlan, PreloadRef } from './triggers'

type Appearance = Pick<
  React.ComponentProps<'a'>,
  'className' | 'style' | 'title'
> &
  React.AriaAttributes & { [name: `data-${string}`]: string | number | boolean }
type Presentation = {
  /** @experimental Host props to merge when the Link matches. */
  activeProps?: Appearance
  /** @experimental Host props to merge when the Link does not match. */
  inactiveProps?: Appearance
  /** @experimental Announce the current page or location, or disable the announcement. */
  ariaCurrent?: 'page' | 'location' | false
}
type MatchLocation<THash extends boolean> = Pick<
  ParsedLocation<Record<string, unknown>>,
  'pathname' | 'search' | ([THash] extends [true] ? 'hash' : never)
>
type Context<T> = { current: T; next: T; basepath: string }

/** @experimental Reusable rules. Each Link evaluates them against its own destination. */
export type ActiveLink = {
  readonly options: ActiveOptions & Presentation
  readonly ariaCurrent?: Presentation['ariaCurrent']
  readonly apply: typeof applyActive
  readonly match: (
    context: Context<ParsedLocation<Record<string, unknown>>>,
    options: ActiveOptions,
  ) => boolean
}

function matchRoute(
  { current, next, basepath }: Context<ParsedLocation>,
  options: ActiveOptions,
) {
  return resolveIsActive(current, next, options, basepath)
}

/** @experimental Match a Link using the router's path and search rules. */
export function activeLink(
  options: ActiveOptions & Presentation = {},
): ActiveLink {
  return {
    match: matchRoute,
    apply: applyActive,
    options,
    ariaCurrent: options.ariaCurrent ?? (options.exact ? 'page' : false),
  }
}

/** @experimental Match a Link with a custom predicate. */
export function customActiveLink<const THash extends boolean = false>(
  options: Presentation & { includeHash?: THash } & ([THash] extends [true]
      ? { includeHash: true }
      : {}) & {
      match: (context: Context<MatchLocation<THash>>) => boolean
    },
): ActiveLink {
  return {
    match: options.match,
    options,
    ariaCurrent: options.ariaCurrent,
    apply: applyActive,
  }
}

function applyActive(
  this: ActiveLink,
  props: Record<string, unknown>,
  selected: boolean,
) {
  const { activeProps, inactiveProps } = this.options
  const appearance = selected ? activeProps : inactiveProps
  if (appearance) {
    const { className, style } = props
    Object.assign(props, appearance)
    if (className) {
      props.className = appearance.className
        ? `${className} ${appearance.className}`
        : className
    }
    if (style) {
      props.style = appearance.style ? { ...style, ...appearance.style } : style
    }
  }
  if (selected) {
    props['data-status'] = 'active'
    props['aria-current'] = this.ariaCurrent || undefined
  }
}

type Behaviors = LinkPropsChildren & {
  /** @experimental Opt into active matching and styling. */
  active?: ActiveLink
  /** @experimental Replace the default preload plan or disable it with false. */
  preload?: LinkPlan | false
  /** @experimental Disable navigation and preloading. */
  disabled?: boolean
}

type HostProps<T> = T extends unknown
  ? { href: string | undefined; disabled: boolean } extends Pick<
      T,
      keyof T & ('href' | 'disabled')
    >
    ? Omit<T, keyof Behaviors | keyof NavigateOptions | 'as'>
    : never
  : never

type LinkComponent = <
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
  THost extends React.ElementType = 'a',
>(
  props: NavigateOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
    Behaviors & {
      /** @experimental Host that forwards props and the ref to one stable element. */
      as?: THost
    } & HostProps<React.ComponentPropsWithRef<THost>>,
) => React.ReactElement

type Props = NavigateOptions<AnyRouter, string, string> &
  Behaviors & { as?: React.ElementType; ref?: React.Ref<Element> } & Omit<
    React.ComponentPropsWithoutRef<'a'>,
    keyof Behaviors
  >
type Snapshot = [href?: string, active?: boolean, destination?: string]

function resolve(
  router: AnyRouter,
  dest: NavigateOptions<AnyRouter, string, string>,
  current: ParsedLocation,
  disabled?: boolean,
  active?: ActiveLink,
  previous?: Snapshot,
): Snapshot {
  const direct = resolveExternalLink(
    dest.href ?? dest.to,
    router.protocolAllowlist,
  )
  let href, selected, destination
  if (direct === undefined) {
    const next = router.buildLocation(dest)
    href = getHrefOption(next, router, disabled)
    if (disabled || (href && !getUrlScheme(href))) {
      destination = next.href
      selected = active
        ? active.match(
            { current, next, basepath: router.basepath },
            active.options,
          )
        : false
    }
  } else if (!disabled && direct) {
    href = direct
  }
  return previous &&
    previous[0] === href &&
    previous[1] === selected &&
    previous[2] === destination
    ? previous
    : [href, selected, destination]
}

function useClientLink(
  router: AnyRouter,
  input: Props,
  props: Record<string, unknown>,
): Snapshot {
  const ref = input.ref
  const inner: PreloadRef = React.useRef<Element>(null)
  const host = input.as ?? 'a'
  const mergedRef = React.useCallback(
    (element: Element | null) => {
      inner.current = element
      if (typeof ref === 'function') {
        const cleanup = ref(element)
        if (typeof cleanup === 'function') {
          return () => {
            inner.current = null
            cleanup()
          }
        }
        return
      }
      if (ref) {
        ref.current = element
      }
      return undefined
    },
    [ref, inner],
  )
  props.ref = ref ? mergedRef : inner
  const {
    to,
    from,
    hash,
    href: inputHref,
    state,
    mask,
    unsafeRelative,
    disabled,
    target,
  } = input
  // Compare inline values to the committed destination, never a suspended render.
  const search = replaceEqualDeep(inner.destination?.search, input.search)
  const params = replaceEqualDeep(inner.destination?.params, input.params)
  const active = input.active
  const rules = active?.options
  const routeId = React.useContext(matchContext)
  const scope = ((router.stores._linkScopes ??= {})[routeId!] ??=
    createLinkScope(router, routeId))
  const [dest, read, hydrate] = React.useMemo(() => {
    const dest = {
      to,
      from,
      params,
      search,
      hash,
      href: inputHref,
      state,
      mask,
      unsafeRelative,
      _fromLocation: undefined as ParsedLocation | undefined,
    }
    let source: ParsedLocation | undefined
    let snapshot: Snapshot
    let hydration: Snapshot | undefined
    const read = () => {
      const current = scope[0]()
      if (source !== current) {
        // A route with no prior subscribers can mount its first Link while
        // its replacement is loading, after the scope's last publication.
        dest._fromLocation =
          !source &&
          router._tx?.[3 /* uncommitted matches */].length &&
          _isRouteDeparting(router, routeId, router.stores.location.get()) &&
          !router
            .getMatchedRoutes(current.pathname)[0]
            .some((route) => route.id === routeId)
            ? (router.stores.resolvedLocation.get() ?? current)
            : current
        snapshot = resolve(
          router,
          dest,
          dest._fromLocation,
          disabled,
          active,
          snapshot,
        )
        source = current
      }
      return snapshot
    }
    // A URL fragment isn't sent to the server. Match it only after hydration.
    const hydrate = () => {
      const current = scope[0]()
      if (!current.hash && !rules?.includeHash) {
        return read()
      }
      if (!hydration) {
        const location = { ...current, hash: '' }
        hydration = resolve(
          router,
          { ...dest, _fromLocation: location },
          location,
          disabled,
          rules?.includeHash ? undefined : active,
        )
        snapshot = hydration
      }
      return hydration
    }
    return [dest, read, hydrate] as const
    // Appearance is applied from the latest props, not from this selector.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    router,
    scope,
    routeId,
    to,
    from,
    params,
    search,
    hash,
    inputHref,
    state,
    mask,
    unsafeRelative,
    disabled,
    active?.match,
    rules?.exact,
    rules?.includeSearch,
    rules?.includeHash,
    rules?.explicitUndefined,
  ])
  const snapshot = React.useSyncExternalStore(scope[1], read, hydrate)
  // Bind to the live target even while hydrating a hashless server href.
  const [href, selected, destination] = read()
  const plan =
    href && selected !== undefined && !input.reloadDocument
      ? (input.preload ?? router.options.defaultPreloadPlan)
      : false
  const stop = plan && plan.stop
  React.useLayoutEffect(() => {
    if (stop) {
      return () => stop(inner)
    }
    return
  }, [router, href, destination, stop, inner, host])
  // Reconcile at layout, after refs attach. A policy change keeps equivalent
  // waits; only the destination lifetime above owns their disposal.
  React.useLayoutEffect(() => {
    inner.destination = dest
    if (plan) {
      plan.commit(inner, router)
    }
    return () => {
      inner.destination = undefined
    }
  }, [router, href, destination, plan, dest, inner, host])
  if (href && selected !== undefined) {
    if (plan) {
      plan.listen(inner, props)
    }
    props.onClick = composeHandlers(
      input.onClick,
      (event: React.MouseEvent) => {
        const effective = target ?? event.currentTarget.getAttribute('target')
        if (
          !event.defaultPrevented &&
          event.button === 0 &&
          !event.metaKey &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          (!effective || effective === '_self') &&
          !event.currentTarget.hasAttribute('download')
        ) {
          event.preventDefault()
          if (plan) {
            plan.cancel(inner)
          }
          router.navigate({ ...input, _fromLocation: dest._fromLocation })
        }
      },
    )
  }
  return snapshot
}

const LinkImpl = function Link(input: Props) {
  const router = useRouter<AnyRouter>()
  const { active, children, as: host = 'a' } = input
  const props: Record<string, unknown> = {}
  for (const key in input) {
    if (
      key !== 'as' &&
      key !== 'active' &&
      key !== 'disabled' &&
      key !== '_fromLocation' &&
      key !== 'publicHref' &&
      !ROUTER_OPTION_KEYS.has(key)
    ) {
      props[key] = input[key as keyof Props]
    }
  }
  let snapshot: Snapshot
  if (isServer ?? router.isServer) {
    snapshot = resolve(
      router,
      input,
      router.stores.location.get(),
      input.disabled,
      active?.options.includeHash ? undefined : active,
    )
  } else {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- server and client use separate builds
    snapshot = useClientLink(router, input, props)
  }
  const [href, selected] = snapshot
  if (active && selected !== undefined) {
    active.apply(props, selected)
  }
  props.href = href
  if (!href) {
    props.role = 'link'
    props['aria-disabled'] = true
  }
  if (typeof host !== 'string' || (host !== 'a' && !href)) {
    props.disabled = !href
  }
  props.children =
    typeof children === 'function'
      ? children({ isActive: !!selected })
      : children
  return jsx(host, props)
}

/** @experimental React 19+. Opt into matching and preloading independently. */
export const Link = (
  (isServer ?? typeof window === 'undefined')
    ? LinkImpl
    : React.memo(LinkImpl, (prev, next) => {
        if (prev.children !== next.children) {
          return false
        }
        let count = 0
        for (const key in next) {
          count++
          const a = prev[key as keyof Props]
          const b = next[key as keyof Props]
          if (a === b && (b !== undefined || Object.hasOwn(prev, key))) {
            continue
          }
          if (
            key === 'preload' &&
            prev.preload &&
            next.preload &&
            prev.preload.equals(next.preload)
          ) {
            continue
          }
          if (
            (key === 'active' || key === 'search' || key === 'params') &&
            a !== b &&
            replaceEqualDeep(a, b) === a
          ) {
            continue
          }
          return false
        }
        for (const _key in prev) {
          count--
        }
        return count === 0
      })
) as LinkComponent
