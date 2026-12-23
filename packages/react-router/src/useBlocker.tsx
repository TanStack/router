'use client'

import * as React from 'react'
import { notFoundRouteId } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import { useLayoutEffect } from './utils'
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

export function useBlocker<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = false,
>(
  opts: UseBlockerOpts<TRouter, TWithResolver>,
): TWithResolver extends true ? BlockerResolver<TRouter> : void

/**
 * @deprecated Use the shouldBlockFn property instead
 */
export function useBlocker(blockerFnOrOpts?: LegacyBlockerOpts): BlockerResolver

/**
 * @deprecated Use the UseBlockerOpts object syntax instead
 */
export function useBlocker(
  blockerFn?: LegacyBlockerFn,
  condition?: boolean | any,
): BlockerResolver

export function useBlocker(
  opts?: UseBlockerOpts | LegacyBlockerOpts | LegacyBlockerFn,
  condition?: boolean | any,
): BlockerResolver | void {
  const resolved = _resolveBlockerOpts(opts, condition)
  const disabled = Boolean(resolved.disabled)

  const router = useRouter()
  const { history } = router

  const [resolver, setResolver] = React.useState<BlockerResolver>(IDLE_RESOLVER)
  const optsRef = React.useRef(resolved)
  const liveRef = React.useRef(false)

  // Publish latest options on commit so suspended renders never leak early
  // and callback/option updates preserve committed blocker order.
  useLayoutEffect(() => {
    optsRef.current = resolved
  })

  useLayoutEffect(() => {
    liveRef.current = !disabled
    return () => {
      liveRef.current = false
    }
  }, [disabled])

  React.useEffect(() => {
    if (disabled) {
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
        search: router.options.parseSearch(location.search),
      }
    }

    const unsubscribe = history.block({
      blockerFn: async (blockerFnArgs: BlockerFnArgs) => {
        if (!active || optsRef.current.disabled) {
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

        const { shouldBlockFn, withResolver } = optsRef.current
        const shouldBlock = await shouldBlockFn({
          action: blockerFnArgs.action,
          current,
          next,
        })
        if (!withResolver || !shouldBlock || !active || !liveRef.current) {
          return shouldBlock
        }

        const canNavigateAsync = await new Promise<boolean>((resolve) => {
          setResolver({
            status: 'blocked',
            current,
            next,
            action: blockerFnArgs.action,
            proceed: () => {
              if (active && liveRef.current) {
                resolve(false)
              }
            },
            reset: () => {
              if (active && liveRef.current) {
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
      enableBeforeUnload: () => {
        const enable =
          active &&
          !optsRef.current.disabled &&
          (optsRef.current.enableBeforeUnload ?? true)
        return typeof enable === 'function' ? enable() : enable
      },
    })

    return () => {
      active = false
      setResolver(IDLE_RESOLVER)
      unsubscribe()
    }
  }, [disabled, history, router])

  return resolver
}

export function Block<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
>(opts: PromptProps<TRouter, TWithResolver>): React.ReactNode

/**
 *  @deprecated Use the UseBlockerOpts property instead
 */
export function Block(opts: LegacyPromptProps): React.ReactNode

export function Block(opts: PromptProps | LegacyPromptProps): React.ReactNode {
  const { children, ...rest } = opts
  const resolver = useBlocker(rest as any)
  return children
    ? typeof children === 'function'
      ? children(resolver as any)
      : children
    : null
}

type LegacyPromptProps = {
  blockerFn?: LegacyBlockerFn
  condition?: boolean | any
  children?: React.ReactNode | ((params: BlockerResolver) => React.ReactNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: React.ReactNode | ((params: TParams) => React.ReactNode)
}
