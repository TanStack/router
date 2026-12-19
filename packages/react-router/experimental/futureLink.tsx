import * as React from 'react'
import { jsx } from 'react/jsx-runtime'
import { deepEqual, getUrlScheme } from '@tanstack/router-core'
import { useRouter } from '../dist/esm/index.js'
import {
  ROUTER_OPTION_KEYS,
  applyLinkState,
  areLinkPropsEqual,
  composeHandlers,
  getHrefOption,
  resolveExternalLink,
  resolveIsActive,
  useStableValues,
} from '../dist/esm/link.js'
import { createLinkScope, matchContext } from '../dist/esm/matchContext.js'
import type {
  ActiveOptions,
  AnyRouter,
  LinkComponentProps,
  ParsedLocation,
} from '../dist/esm/index.js'
import type { LinkPlan, PreloadRef } from '@tanstack/router-core/triggers'

// Client-only experimental anchor. Import internals from the same built ESM
// graph as RouterProvider: a source import would read a different matchContext.
type StyleProps = Pick<React.ComponentProps<'a'>, 'className' | 'style'>
type Context = {
  current: ParsedLocation
  next: ParsedLocation
  basepath: string
}
type Match = (context: Context, options: ActiveOptions) => boolean
type Appearance = {
  activeProps?: StyleProps
  inactiveProps?: StyleProps
  ariaCurrent?: 'page' | 'location' | false
}

export function customActiveLink({
  match,
  activeProps,
  inactiveProps,
  ariaCurrent,
  ...options
}: Appearance & ActiveOptions & { match: Match }) {
  return { match, activeProps, inactiveProps, ariaCurrent, options }
}

const matchRoute: Match = ({ current, next, basepath }, options) =>
  resolveIsActive(current, next, options, basepath)

export function activeLink(options: Appearance & ActiveOptions = {}) {
  return customActiveLink({
    match: matchRoute,
    ariaCurrent: options.exact ? 'page' : false,
    ...options,
  })
}

type Props = Omit<
  LinkComponentProps<'a', AnyRouter, string, string>,
  'activeProps' | 'inactiveProps' | 'activeOptions' | 'preload' | 'preloadDelay'
> & {
  active?: ReturnType<typeof activeLink>
  preload?: LinkPlan | false
}
type Snapshot = [href?: string, selected?: boolean, destination?: string]

export const FutureLink = React.memo(
  React.forwardRef<HTMLAnchorElement, Props>(function FutureLink(input, ref) {
    const router: AnyRouter = useRouter()
    const inner: PreloadRef = React.useRef<HTMLAnchorElement>(null)
    const mergedRef = React.useCallback(
      (element: HTMLAnchorElement | null) => {
        inner.current = element
        if (typeof ref === 'function') {
          return ref(element)
        }
        if (ref) {
          ref.current = element
        }
        return undefined
      },
      [ref, inner],
    )
    const { active, to, disabled, target } = input
    const match = active?.match
    const [search, params, options] = useStableValues(
      input.search,
      input.params,
      active?.options,
    )
    const routeId = React.useContext(matchContext)
    const scope = ((router.stores._linkScopes ??= {})[routeId!] ??=
      createLinkScope(router, routeId))

    const [dest, snapshot] = React.useMemo(() => {
      const direct = resolveExternalLink(to, router.protocolAllowlist)
      const dest = {
        to,
        from: input.from,
        params,
        search,
        hash: input.hash,
        href: input.href,
        state: input.state,
        mask: input.mask,
        unsafeRelative: input.unsafeRelative,
        _fromLocation: undefined as ParsedLocation | undefined,
      }
      if (direct !== undefined) {
        const state: Snapshot = [direct ?? undefined]
        return [dest, () => state] as const
      }
      let state: Snapshot
      let source: ParsedLocation | undefined
      const read = () => {
        const current = scope[0]()
        if (source !== current) {
          dest._fromLocation = current
          const next = router.buildLocation(dest)
          const href: string | undefined = getHrefOption(next, router, disabled)
          const selected =
            disabled || (href && !getUrlScheme(href))
              ? match && options
                ? match({ current, next, basepath: router.basepath }, options)
                : false
              : undefined
          if (
            !state ||
            state[0] !== href ||
            state[1] !== selected ||
            state[2] !== next.href
          ) {
            state = [href, selected, next.href]
          }
          source = current
        }
        return state
      }
      return [dest, read] as const
    }, [
      router,
      scope,
      to,
      input.from,
      params,
      search,
      input.hash,
      input.href,
      input.state,
      input.mask,
      input.unsafeRelative,
      disabled,
      match,
      options,
    ])

    const [href, selected, destination] = React.useSyncExternalStore(
      scope[1],
      snapshot,
    )
    const external = selected === undefined && href
    const blocked = disabled || href === undefined
    const preload = input.preload ?? router.options.defaultPreload
    const plan =
      !input.reloadDocument &&
      !external &&
      !blocked &&
      typeof preload === 'object' &&
      preload

    const enabled = !!plan
    React.useLayoutEffect(() => {
      if (enabled) {
        return () => plan.stop(inner)
      }
      return
      // An equivalent plan can replace the previous one without ending a dwell.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [router, href, destination, enabled])
    React.useInsertionEffect(() => {
      if (plan) {
        inner.activate = (element) =>
          plan.commit(inner, router, dest as PreloadRef['destination'], element)
        return () => {
          inner.activate = undefined
        }
      }
      return
    }, [router, plan, dest, inner])
    React.useLayoutEffect(() => {
      inner.activate?.()
    }, [router, href, destination, plan, dest, inner])

    const props: Record<string, unknown> = {}
    for (const key in input) {
      if (
        key !== 'active' &&
        key !== 'type' &&
        key !== 'disabled' &&
        !ROUTER_OPTION_KEYS.has(key)
      ) {
        props[key] = input[key as keyof typeof input]
      }
    }
    props.ref = ref ? mergedRef : inner
    if (!external) {
      if (plan) {
        plan.listen(inner, (name, handler) => {
          props[name] = composeHandlers(input[name], handler)
        })
      }
      props.onClick = composeHandlers(
        input.onClick,
        (event: React.MouseEvent<HTMLAnchorElement>) => {
          const effective = target ?? event.currentTarget.getAttribute('target')
          if (
            !blocked &&
            !event.defaultPrevented &&
            event.button === 0 &&
            !event.metaKey &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            (!effective || effective === '_self')
          ) {
            event.preventDefault()
            if (plan) {
              plan.cancel(inner)
            }
            router.navigate({ ...input, _fromLocation: dest._fromLocation })
          }
        },
      )
      if (active) {
        applyLinkState(
          props,
          {
            activeProps: active.activeProps,
            inactiveProps: active.inactiveProps,
            className: input.className,
            style: input.style,
            target,
          },
          selected,
          href,
          blocked,
          'a',
        )
        if (selected) {
          props['aria-current'] = active.ariaCurrent || undefined
        }
      } else if (blocked) {
        props.role = 'link'
        props['aria-disabled'] = true
      }
    }
    props.href = href
    props.children =
      typeof input.children === 'function'
        ? input.children({ isActive: !!selected })
        : input.children
    return jsx('a', props)
  }),
  (prev, next) => {
    if (prev.active === next.active) {
      return areLinkPropsEqual(prev, next)
    }
    return (
      deepEqual(prev.active, next.active, false, true) &&
      areLinkPropsEqual({ ...prev, active: next.active }, next)
    )
  },
)
