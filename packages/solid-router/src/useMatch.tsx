import * as Solid from 'solid-js'
import { invariant, replaceEqualDeep } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { nearestMatchContext } from './matchContext'
import { useRouter } from './useRouter'
import type {
  AnyRouteMatch,
  AnyRouter,
  MakeRouteMatch,
  MakeRouteMatchUnion,
  RegisteredRouter,
  StrictOrFrom,
  ThrowConstraint,
  ThrowOrOptional,
} from '@tanstack/router-core'

export interface UseMatchBaseOptions<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TThrow extends boolean,
  TSelected,
> {
  select?: (
    match: MakeRouteMatch<TRouter['routeTree'], TFrom, TStrict>,
  ) => TSelected
  shouldThrow?: TThrow
}

export type UseMatchRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TThrow extends boolean = true,
>(
  opts?: UseMatchBaseOptions<TRouter, TFrom, true, TThrow, TSelected>,
) => Solid.Accessor<
  ThrowOrOptional<UseMatchResult<TRouter, TFrom, true, TSelected>, TThrow>
>

export type UseMatchOptions<
  TRouter extends AnyRouter,
  TFrom extends string | undefined,
  TStrict extends boolean,
  TThrow extends boolean,
  TSelected,
> = StrictOrFrom<TRouter, TFrom, TStrict> &
  UseMatchBaseOptions<TRouter, TFrom, TStrict, TThrow, TSelected>

export type UseMatchResult<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TSelected,
> = unknown extends TSelected
  ? TStrict extends true
    ? MakeRouteMatch<TRouter['routeTree'], TFrom, TStrict>
    : MakeRouteMatchUnion<TRouter>
  : TSelected

export function useMatch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
>(
  opts: UseMatchOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    TSelected
  >,
): Solid.Accessor<
  ThrowOrOptional<UseMatchResult<TRouter, TFrom, TStrict, TSelected>, TThrow>
> {
  return useMatchField(opts)
}

export function useMatchField(
  opts: {
    from?: string
    strict?: boolean
    shouldThrow?: boolean
    select?: (value: any) => any
  },
  field?: keyof AnyRouteMatch,
) {
  const router = useRouter()
  const [nearestRouteId, nearestMatch] = Solid.useContext(nearestMatchContext)
  const readMatch = () => {
    const routeId = opts.from ?? nearestRouteId()
    if (isServer ?? router.isServer) {
      return router.stores.byRoute?.get(routeId!)
    }
    if (field && routeId === nearestRouteId()) {
      return nearestMatch()
    }
    return (field ? router.stores.published : router.stores.matches)
      .get()
      .find((match) => match.routeId === routeId)
  }

  const check = (current: AnyRouteMatch | undefined) => {
    if (current === undefined && (opts.shouldThrow ?? true)) {
      if (process.env.NODE_ENV !== 'production') {
        throw new Error(
          `Invariant failed: Could not find ${opts.from ? `an active match from "${opts.from}"` : 'a nearest match!'}`,
        )
      }

      invariant()
    }
  }

  const select = (selectedMatch: AnyRouteMatch | undefined) => {
    if (selectedMatch === undefined) {
      return undefined
    }
    const value = field
      ? selectedMatch[
          field === 'params' && opts.strict !== false ? '_strictParams' : field
        ]
      : selectedMatch
    return opts.select ? opts.select(value) : value
  }
  if (isServer ?? router.isServer) {
    const current = readMatch()
    check(current)
    const value = select(current)
    return () => value
  }
  // The list with live progress also changes while other routes load.
  const match = field ? readMatch : Solid.createMemo(readMatch)
  Solid.createEffect(() => check(match()))
  return Solid.createMemo((prev) => replaceEqualDeep(prev, select(match())))
}
