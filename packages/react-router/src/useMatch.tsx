'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { invariant, replaceEqualDeep } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { isSpaMode } from '@tanstack/router-core/isSpaMode'
import { dummyMatchContext, matchContext } from './matchContext'
import { useShellSelector } from './spa-shell'
import { useRouter } from './useRouter'
import { reactUse } from './utils'
import type {
  StructuralSharingOption,
  ValidateSelected,
} from './structuralSharing'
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

const dummyMatch = {}

export function useStructuralSharing<
  TRouter extends AnyRouter,
  TSelected,
  TStructuralSharing extends boolean,
  TStoreSlice,
  TSelectSlice = TStoreSlice,
>(
  opts:
    | {
        select?: (
          slice: TSelectSlice,
        ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
        structuralSharing?: boolean
      }
    | undefined,
  router: TRouter,
): (
  slice: TStoreSlice,
) => ValidateSelected<TRouter, TSelected, TStructuralSharing> {
  const previousResult =
    // @ts-expect-error -- init to undefined, but without writing `undefined` to shave bytes
    React.useRef<ValidateSelected<TRouter, TSelected, TStructuralSharing>>()

  return (slice) => {
    const selected = opts?.select
      ? opts.select(slice as unknown as TSelectSlice)
      : (slice as ValidateSelected<TRouter, TSelected, TStructuralSharing>)

    if (opts?.structuralSharing ?? router.options.defaultStructuralSharing) {
      return (previousResult.current = replaceEqualDeep(
        previousResult.current,
        selected,
      ))
    }

    return selected
  }
}

/**
 * Reads a router store with `select` and structural sharing. A server render
 * runs once, so it reads the store without a subscription.
 */
export function useRouterStore(
  router: AnyRouter,
  store: Parameters<typeof useSelector>[0],
  opts?: { select?: (value: any) => any; structuralSharing?: boolean },
): any {
  if (isServer ?? router.isServer) {
    const value = store.get()
    return opts?.select ? opts.select(value) : value
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  return useSelector(store, useStructuralSharing(opts, router))
}

export interface UseMatchBaseOptions<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TThrow extends boolean,
  TSelected,
  TStructuralSharing extends boolean,
> {
  select?: (
    match: MakeRouteMatch<TRouter['routeTree'], TFrom, TStrict>,
  ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
  shouldThrow?: TThrow
}

export type UseMatchRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
  TThrow extends boolean = true,
>(
  this: { id: string },
  opts?: UseMatchBaseOptions<
    TRouter,
    TFrom,
    true,
    TThrow,
    TSelected,
    TStructuralSharing
  > &
    StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => ThrowOrOptional<UseMatchResult<TRouter, TFrom, true, TSelected>, TThrow>

export type UseMatchOptions<
  TRouter extends AnyRouter,
  TFrom extends string | undefined,
  TStrict extends boolean,
  TThrow extends boolean,
  TSelected,
  TStructuralSharing extends boolean,
> = StrictOrFrom<TRouter, TFrom, TStrict> &
  UseMatchBaseOptions<
    TRouter,
    TFrom,
    TStrict,
    TThrow,
    TSelected,
    TStructuralSharing
  > &
  StructuralSharingOption<TRouter, TSelected, TStructuralSharing>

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

/**
 * Read and select the nearest or targeted route match.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/useMatchHook
 */
export function useMatch<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TThrow extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: UseMatchOptions<
    TRouter,
    TFrom,
    TStrict,
    ThrowConstraint<TStrict, TThrow>,
    TSelected,
    TStructuralSharing
  >,
): ThrowOrOptional<UseMatchResult<TRouter, TFrom, TStrict, TSelected>, TThrow> {
  return useMatchField(opts)
}

export function useMatchField(
  opts: {
    from?: string
    shouldThrow?: boolean
    structuralSharing?: boolean
    select?: (value: any) => any
  },
  field?: keyof AnyRouteMatch,
) {
  const router = useRouter()
  // TODO(v2): Once React 19 is required, remove the React 18 fallback and
  // dummyMatchContext. Use `opts.from ?? React.use(matchContext)` on client and server.
  const nearestRouteId =
    (isServer ?? router.isServer) && reactUse
      ? (opts.from ?? reactUse(matchContext))
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- environment and React version are static
        React.useContext(opts.from ? dummyMatchContext : matchContext)

  const routeId = opts.from ?? nearestRouteId
  if (isServer ?? router.isServer) {
    const match = router.stores.byRoute?.get(routeId!)
    if (match) {
      const value = field ? match[field] : match
      return opts.select ? opts.select(value) : value
    }
  } else {
    const store = field ? router.stores.published : router.stores.matches
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const select = useStructuralSharing(opts, router)
    let previous: AnyRouteMatch | undefined
    let selected: unknown = dummyMatch
    const read = (matches: Array<AnyRouteMatch>) => {
      const match = matches.find((match) => match.routeId === routeId)
      // The progress of another route changes the list but not this match.
      if (match !== previous) {
        previous = match
        selected = match ? select(field ? match[field] : match) : dummyMatch
      }
      return selected
    }
    const result = isSpaMode
      ? // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useShellSelector(router, store, read)
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(store, read)
    if (result !== dummyMatch) {
      return result
    }
  }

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
