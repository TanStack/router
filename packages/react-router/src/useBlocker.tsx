'use client'

import * as React from 'react'
import { _blockNavigation, _idleBlocker } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import { useLayoutEffect } from './utils'
import type {
  AnyRouter,
  BlockerResolver,
  LegacyBlockerFn,
  LegacyBlockerOpts,
  RegisteredRouter,
  UseBlockerOpts,
  _AnyBlockerOpts,
  _BlockerArgs,
} from '@tanstack/router-core'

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
  opts?: _AnyBlockerOpts,
  condition?: boolean | any,
): BlockerResolver | void {
  const router = useRouter()
  const [resolver, setResolver] = React.useState<BlockerResolver>(_idleBlocker)
  const disabled = !!(opts as UseBlockerOpts | undefined)?.disabled
  // The arguments of the page on screen, not of a render that suspended.
  const latest = React.useMemo<{ args?: _BlockerArgs; stop?: () => void }>(
    () => ({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- another history gets a blocker of its own
    [router, router.history],
  )
  // A child can navigate in a layout effect: those run after all insertion
  // effects.
  React.useInsertionEffect(() => {
    latest.args = [opts, condition]
    return () => {
      latest.args = undefined
    }
  })

  const stop = () => {
    latest.stop?.()
    latest.stop = undefined
  }
  // A passive effect would start after the page is on screen. A layout effect
  // would stop while a boundary hides the page behind its fallback.
  useLayoutEffect(() => {
    if (disabled) {
      stop()
    } else {
      latest.stop ??= _blockNavigation(router, () => latest.args, setResolver)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `latest` is one per router
  }, [latest, disabled])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `latest` is one per router
  React.useEffect(() => stop, [latest])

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
  const resolver = useBlocker(opts as UseBlockerOpts)
  const { children } = opts
  return typeof children === 'function'
    ? children(resolver as any)
    : children || null
}

type LegacyPromptProps = LegacyBlockerOpts & {
  children?: React.ReactNode | ((params: BlockerResolver) => React.ReactNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: React.ReactNode | ((params: TParams) => React.ReactNode)
}
