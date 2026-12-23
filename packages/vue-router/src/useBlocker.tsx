import * as Vue from 'vue'
import { notFoundRouteId } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import type {
  BlockerFnArgs,
  HistoryAction,
  HistoryLocation,
} from '@tanstack/history'
import type {
  AnyRoute,
  AnyRouter,
  ParseRoute,
  RegisteredRouter,
} from '@tanstack/router-core'

type ShouldBlockFnLocation<
  out TRouteId,
  out TFullPath,
  out TAllParams,
  out TFullSearchSchema,
> = {
  routeId: TRouteId
  fullPath: TFullPath
  pathname: string
  params: TAllParams
  search: TFullSearchSchema
}

type AnyShouldBlockFnLocation = ShouldBlockFnLocation<any, any, any, any>
type MakeShouldBlockFnLocationUnion<
  TRouter extends AnyRouter = RegisteredRouter,
  TRoute extends AnyRoute = ParseRoute<TRouter['routeTree']>,
> = TRoute extends any
  ? ShouldBlockFnLocation<
      TRoute['id'],
      TRoute['fullPath'],
      TRoute['types']['allParams'],
      TRoute['types']['fullSearchSchema']
    >
  : never

type BlockerResolver<TRouter extends AnyRouter = RegisteredRouter> =
  | {
      status: 'blocked'
      current: MakeShouldBlockFnLocationUnion<TRouter>
      next: MakeShouldBlockFnLocationUnion<TRouter>
      action: HistoryAction
      proceed: () => void
      reset: () => void
    }
  | {
      status: 'idle'
      current: undefined
      next: undefined
      action: undefined
      proceed: undefined
      reset: undefined
    }

type ShouldBlockFnArgs<TRouter extends AnyRouter = RegisteredRouter> = {
  current: MakeShouldBlockFnLocationUnion<TRouter>
  next: MakeShouldBlockFnLocationUnion<TRouter>
  action: HistoryAction
}

export type ShouldBlockFn<TRouter extends AnyRouter = RegisteredRouter> = (
  args: ShouldBlockFnArgs<TRouter>,
) => boolean | Promise<boolean>
export type UseBlockerOpts<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
> = {
  shouldBlockFn: ShouldBlockFn<TRouter>
  enableBeforeUnload?: boolean | (() => boolean)
  disabled?: boolean
  withResolver?: TWithResolver
}

type LegacyBlockerFn = () => Promise<any> | any
type LegacyBlockerOpts = {
  blockerFn?: LegacyBlockerFn
  condition?: boolean | any
}

function _resolveBlockerOpts(
  opts?: UseBlockerOpts | LegacyBlockerOpts | LegacyBlockerFn,
  condition?: boolean | any,
): UseBlockerOpts {
  if (opts && 'shouldBlockFn' in opts) {
    return opts
  }

  const isFn = typeof opts === 'function'
  const shouldBlock = Boolean((isFn ? condition : opts?.condition) ?? true)
  const fn = isFn ? opts : opts?.blockerFn

  return {
    shouldBlockFn: () => (shouldBlock && fn ? fn() : shouldBlock),
    enableBeforeUnload: shouldBlock,
    withResolver: Boolean(opts && !fn),
  }
}

const IDLE_RESOLVER: BlockerResolver = {
  status: 'idle',
  current: undefined,
  next: undefined,
  action: undefined,
  proceed: undefined,
  reset: undefined,
}

function _blockHistory(
  router: AnyRouter,
  isDisabled: () => boolean,
  getOpts: () => UseBlockerOpts,
  resolver: Vue.Ref<BlockerResolver>,
) {
  let active = true
  const isActive = () => active && !isDisabled()

  function getLocation(location: HistoryLocation): AnyShouldBlockFnLocation {
    const parsedLocation = router.parseLocation(location)
    const [, rawParams, foundRoute] = router.getMatchedRoutes(
      parsedLocation.pathname,
    )
    return {
      routeId: foundRoute?.id ?? notFoundRouteId,
      fullPath: foundRoute?.fullPath ?? parsedLocation.pathname,
      pathname: parsedLocation.pathname,
      params: rawParams,
      search: parsedLocation.search,
    }
  }

  const unsubscribe = router.history.block({
    blockerFn: async (blockerFnArgs: BlockerFnArgs) => {
      if (!isActive()) {
        return false
      }

      const current = getLocation(blockerFnArgs.currentLocation)
      const next = getLocation(blockerFnArgs.nextLocation)

      // Allow navigation away from 404 pages to valid routes
      if (
        current.routeId === notFoundRouteId &&
        next.routeId !== notFoundRouteId
      ) {
        return false
      }

      const { shouldBlockFn, withResolver } = getOpts()
      const shouldBlock = await shouldBlockFn({
        action: blockerFnArgs.action,
        current,
        next,
      })
      if (!withResolver || !shouldBlock || !isActive()) {
        return shouldBlock
      }

      const canNavigateAsync = await new Promise<boolean>((resolve) => {
        resolver.value = {
          status: 'blocked',
          current,
          next,
          action: blockerFnArgs.action,
          proceed: () => {
            if (isActive()) {
              resolve(false)
            }
          },
          reset: () => {
            if (isActive()) {
              resolve(true)
            }
          },
        }
      })
      if (active) {
        resolver.value = IDLE_RESOLVER
      }

      return canNavigateAsync
    },
    enableBeforeUnload: () => {
      const enable = isActive() && (getOpts().enableBeforeUnload ?? true)
      return typeof enable === 'function' ? enable() : enable
    },
  })

  return () => {
    active = false
    resolver.value = IDLE_RESOLVER
    unsubscribe()
  }
}

function _registerBlocker(
  isDisabled: () => boolean,
  getOpts: () => UseBlockerOpts,
) {
  const router = useRouter()
  const resolver = Vue.ref<BlockerResolver>(IDLE_RESOLVER)

  // Register on mount so pending Suspense branches and SSR never register early,
  // and watch the normalized boolean so reactive churn preserves committed order.
  Vue.onMounted(() => {
    Vue.watch(
      isDisabled,
      (disabled, _prev, onCleanup) => {
        if (!disabled) {
          onCleanup(_blockHistory(router, isDisabled, getOpts, resolver))
        }
      },
      { immediate: true, flush: 'post' },
    )
  })

  return resolver
}

export function useBlocker<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = false,
>(
  opts: UseBlockerOpts<TRouter, TWithResolver>,
): TWithResolver extends true ? Vue.Ref<BlockerResolver<TRouter>> : void

/**
 * @deprecated Use the shouldBlockFn property instead
 */
export function useBlocker(
  blockerFnOrOpts?: LegacyBlockerOpts,
): Vue.Ref<BlockerResolver>

/**
 * @deprecated Use the UseBlockerOpts object syntax instead
 */
export function useBlocker(
  blockerFn?: LegacyBlockerFn,
  condition?: boolean | any,
): Vue.Ref<BlockerResolver>

export function useBlocker(
  opts?: UseBlockerOpts | LegacyBlockerOpts | LegacyBlockerFn,
  condition?: boolean | any,
): Vue.Ref<BlockerResolver> | void {
  return _registerBlocker(
    () => Boolean(opts && 'shouldBlockFn' in opts && opts.disabled),
    () => _resolveBlockerOpts(opts, condition),
  )
}

// Internal Block implementation as a proper Vue component for reactivity
const BlockImpl = Vue.defineComponent({
  name: 'Block',
  props: {
    shouldBlockFn: {
      type: Function as Vue.PropType<ShouldBlockFn<any>>,
      required: false,
    },
    enableBeforeUnload: {
      type: [Boolean, Function] as Vue.PropType<boolean | (() => boolean)>,
      default: true,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    withResolver: {
      type: Boolean,
      default: false,
    },
    // Legacy props
    blockerFn: {
      type: Function as Vue.PropType<LegacyBlockerFn>,
      required: false,
    },
    condition: {
      type: [Boolean, Object] as Vue.PropType<boolean | any>,
      required: false,
      default: undefined,
    },
  },
  setup(props, { slots }) {
    const resolver = _registerBlocker(
      () => props.disabled,
      () =>
        props.shouldBlockFn
          ? (props as UseBlockerOpts)
          : _resolveBlockerOpts({
              condition: props.condition,
              blockerFn: props.blockerFn,
            }),
    )

    return () => {
      const defaultSlot = slots.default
      if (!defaultSlot) {
        return Vue.h(Vue.Fragment, null)
      }

      // If slot is a function that takes resolver, call it with the resolver
      const slotContent = defaultSlot(resolver.value)
      return Vue.h(Vue.Fragment, null, slotContent)
    }
  },
})

export function Block<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
>(opts: PromptProps<TRouter, TWithResolver>): Vue.VNode

/**
 *  @deprecated Use the UseBlockerOpts property instead
 */
export function Block(opts: LegacyPromptProps): Vue.VNode

export function Block(opts: PromptProps | LegacyPromptProps): Vue.VNode {
  const { children, ...rest } = opts

  // Convert children to slot format for the component
  const slots = children
    ? typeof children === 'function'
      ? { default: children }
      : { default: () => children }
    : undefined

  return Vue.h(BlockImpl, rest, slots)
}

type LegacyPromptProps = {
  blockerFn?: LegacyBlockerFn
  condition?: boolean | any
  children?: Vue.VNode | ((params: BlockerResolver) => Vue.VNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: Vue.VNode | ((params: TParams) => Vue.VNode)
}
