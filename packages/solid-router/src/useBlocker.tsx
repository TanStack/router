import * as Solid from 'solid-js'
import { notFoundRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type {
  BlockerFnArgs,
  HistoryAction,
  HistoryLocation,
} from '@tanstack/history'
import type { SolidNode } from './route'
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
  const fn = isFn ? opts : undefined
  const legacy = isFn ? undefined : opts
  const shouldBlock = () =>
    Boolean((fn ? condition : legacy?.condition) ?? true)

  return {
    shouldBlockFn: () =>
      shouldBlock()
        ? fn
          ? fn()
          : legacy?.blockerFn
            ? legacy.blockerFn()
            : true
        : false,
    enableBeforeUnload: shouldBlock,
    get withResolver() {
      return Boolean(legacy && !legacy.blockerFn)
    },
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

export function useBlocker<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = false,
>(
  opts: UseBlockerOpts<TRouter, TWithResolver>,
): TWithResolver extends true ? Solid.Accessor<BlockerResolver<TRouter>> : void

/**
 * @deprecated Use the shouldBlockFn property instead
 */
export function useBlocker(
  blockerFnOrOpts?: LegacyBlockerOpts,
): Solid.Accessor<BlockerResolver>

/**
 * @deprecated Use the UseBlockerOpts object syntax instead
 */
export function useBlocker(
  blockerFn?: LegacyBlockerFn,
  condition?: boolean | any,
): Solid.Accessor<BlockerResolver>

export function useBlocker(
  opts?: UseBlockerOpts | LegacyBlockerOpts | LegacyBlockerFn,
  condition?: boolean | any,
): Solid.Accessor<BlockerResolver> | void {
  const router = useRouter()

  if (isServer ?? router.isServer) {
    return () => IDLE_RESOLVER
  }

  const props = _resolveBlockerOpts(opts, condition)

  const [resolver, setResolver] =
    Solid.createSignal<BlockerResolver>(IDLE_RESOLVER)

  const isDisabled = Solid.createMemo(() => Boolean(props.disabled))

  Solid.createEffect(() => {
    if (isDisabled()) {
      return
    }

    let active = true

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
        if (!active) {
          return false
        }

        const current = getLocation(blockerFnArgs.currentLocation)
        const next = getLocation(blockerFnArgs.nextLocation)

        if (
          current.routeId === notFoundRouteId &&
          next.routeId !== notFoundRouteId
        ) {
          return false
        }

        const { shouldBlockFn, withResolver } = props
        const shouldBlock = await shouldBlockFn({
          action: blockerFnArgs.action,
          current,
          next,
        })
        if (!withResolver || !shouldBlock || !active) {
          return shouldBlock
        }

        const canNavigateAsync = await new Promise<boolean>((resolve) => {
          setResolver({
            status: 'blocked',
            current,
            next,
            action: blockerFnArgs.action,
            proceed: () => {
              if (active) {
                resolve(false)
              }
            },
            reset: () => {
              if (active) {
                resolve(true)
              }
            },
          })
        })
        if (active) {
          setResolver(IDLE_RESOLVER)
        }

        return canNavigateAsync
      },
      // Read lazily so enableBeforeUnload/condition updates do not re-register the blocker.
      enableBeforeUnload: () => {
        const enable = active && (props.enableBeforeUnload ?? true)
        return typeof enable === 'function' ? enable() : enable
      },
    })

    Solid.onCleanup(() => {
      active = false
      setResolver(IDLE_RESOLVER)
      unsubscribe()
    })
  })

  return resolver
}

interface BlockComponent {
  <
    TRouter extends AnyRouter = RegisteredRouter,
    TWithResolver extends boolean = boolean,
  >(
    opts: PromptProps<TRouter, TWithResolver>,
  ): SolidNode
  /**
   *  @deprecated Use the UseBlockerOpts property instead
   */
  (opts: LegacyPromptProps): SolidNode
}

export const Block: BlockComponent = function Block(
  opts: PromptProps | LegacyPromptProps,
): SolidNode {
  const [propsWithChildren, rest] = Solid.splitProps(opts, ['children'])

  const resolver = useBlocker(
    rest as UseBlockerOpts,
  ) as Solid.Accessor<BlockerResolver>
  const children = Solid.createMemo(() => {
    const child = propsWithChildren.children
    if (typeof child === 'function') {
      return child(resolver())
    }
    return child
  })

  return <>{children()}</>
}

type LegacyPromptProps = {
  blockerFn?: LegacyBlockerFn
  condition?: boolean | any
  children?: SolidNode | ((params: BlockerResolver) => SolidNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: SolidNode | ((params: TParams) => SolidNode)
}
