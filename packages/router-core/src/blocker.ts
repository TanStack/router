import { functionalUpdate } from './utils'
import type {
  BlockerFnArgs,
  HistoryAction,
  HistoryLocation,
} from '@tanstack/history'
import type { AnyRoute } from './route'
import type { ParseRoute } from './routeInfo'
import type { AnyRouter, RegisteredRouter } from './router'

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

export type BlockerResolver<TRouter extends AnyRouter = RegisteredRouter> =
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

export type LegacyBlockerFn = () => Promise<any> | any
export type LegacyBlockerOpts = {
  blockerFn?: LegacyBlockerFn
  condition?: boolean | any
}

export type AnyBlockerOpts =
  | UseBlockerOpts<any>
  | LegacyBlockerOpts
  | LegacyBlockerFn

/** The state of a blocker while nothing is blocked. */
export const idleBlocker = { status: 'idle' } as BlockerResolver<any>

/** The arguments of `useBlocker`. */
export type BlockerArgs = [opts?: AnyBlockerOpts, condition?: unknown]

/** Turns what `useBlocker` has accepted before `shouldBlockFn` into options. */
function toBlockerOpts(
  opts: AnyBlockerOpts = () => true,
  condition?: unknown,
): UseBlockerOpts<any> {
  if ((opts as UseBlockerOpts).shouldBlockFn) {
    return opts as UseBlockerOpts
  }
  const legacy = (
    typeof opts === 'function' ? { blockerFn: opts, condition } : opts
  ) as LegacyBlockerOpts
  const { blockerFn } = legacy
  const isActive = !!(legacy.condition ?? true)
  return {
    shouldBlockFn: () => isActive && (!blockerFn || blockerFn()),
    enableBeforeUnload: isActive,
    withResolver: !blockerFn,
  }
}

/**
 * Blocks navigations as `useBlocker` describes. Returns how to stop it. The
 * arguments are read when they are needed: a blocker that started again for new
 * ones would lose its place among the others. There are none any more once the
 * component is gone.
 */
export function blockNavigation(
  router: AnyRouter,
  getArgs: () => BlockerArgs | undefined,
  setResolver: (resolver: BlockerResolver<any>) => void,
): () => void {
  const getLocation = (location: HistoryLocation) => {
    const { pathname, search } = router.parseLocation(location)
    const [, params, route] = router.getMatchedRoutes(pathname)
    return {
      routeId: route?.id ?? '__notFound__',
      fullPath: route?.fullPath ?? pathname,
      pathname,
      params,
      search,
    }
  }

  // The page can have switched the blocker off a moment ago, or while the
  // blockers before it were asked.
  const getOpts = () => {
    const args = getArgs()
    const opts = args && toBlockerOpts(...args)
    return opts?.disabled ? undefined : opts
  }

  return router.history.block({
    enableBeforeUnload: () => {
      const opts = getOpts()
      return (
        !!opts && functionalUpdate(opts.enableBeforeUnload ?? true, undefined)
      )
    },
    blockerFn: async ({
      action,
      currentLocation,
      nextLocation,
    }: BlockerFnArgs) => {
      const opts = getOpts()
      const current = getLocation(currentLocation)
      const next = getLocation(nextLocation)
      const { routeId } = current
      if (
        !opts ||
        // The router has left the page, which stays mounted.
        router._isLeft ||
        // Nothing keeps a visitor on a page that does not exist.
        (routeId === '__notFound__' && routeId !== next.routeId)
      ) {
        return false
      }
      const args = { action, current, next }
      const blocked = await opts.shouldBlockFn(args)
      if (!blocked || !opts.withResolver || !getArgs()) {
        return blocked
      }
      const stays = await new Promise<boolean>((resolve) => {
        setResolver({
          ...args,
          status: 'blocked',
          proceed: () => resolve(false),
          reset: () => resolve(true),
        })
      })
      setResolver(idleBlocker)
      return stays
    },
  })
}
