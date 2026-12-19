import * as Vue from 'vue'
import { _findFirstRouteMatch, invariant } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useSelector } from '@tanstack/vue-store'
import { serverRef } from './routerStores'
import { matchContext } from './matchContext'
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
) => Vue.Ref<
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
): Vue.Ref<
  ThrowOrOptional<UseMatchResult<TRouter, TFrom, TStrict, TSelected>, TThrow>
> {
  return useMatchField(opts)
}

export function useMatchField(
  opts: { from?: string; shouldThrow?: boolean; select?: (value: any) => any },
  field?: keyof AnyRouteMatch,
) {
  const router = useRouter()
  const nearest = Vue.inject(matchContext)
  const nearestRouteId = nearest?.[0 /* routeId */]
  const routeId = opts.from ?? nearestRouteId

  const select = (match: AnyRouteMatch | undefined) => {
    if (!match) {
      if (opts.shouldThrow ?? true) {
        if (process.env.NODE_ENV !== 'production') {
          throw new Error(
            `Invariant failed: Could not find ${opts.from ? `an active match from "${opts.from}"` : 'a nearest match!'}`,
          )
        }
        invariant()
      }
      return undefined
    }
    const value = field ? match[field] : match
    return opts.select ? opts.select(value) : value
  }

  if (isServer ?? router.isServer) {
    const value = select(
      routeId && field && routeId === router.options.notFoundRoute?.id
        ? _findFirstRouteMatch(router.stores.published.get(), routeId)
        : routeId
          ? router.stores.byRoute.get(routeId)?.get()
          : undefined,
    )
    return serverRef(value)
  }

  const owned = routeId === nearestRouteId
  const match = field
    ? owned
      ? nearest?.[1 /* match */]
      : useSelector(router.stores.published, (matches) =>
          _findFirstRouteMatch(matches, routeId),
        )
    : routeId
      ? useSelector(router.stores.getMatchStore(routeId))
      : undefined
  let lastOwnedMatch: AnyRouteMatch | undefined
  const result = Vue.computed(() => {
    const current = match?.value
    if (current && owned) {
      lastOwnedMatch = current
    }
    return select(current ?? lastOwnedMatch)
  })

  // Keep eager throw behavior for setups that call useMatch for side effects only.
  result.value

  return result
}
