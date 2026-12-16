'use client'

import * as React from 'react'
import { _assertPendingRouteContextAccess } from '@tanstack/router-core'
import { nonRouteComponentContext } from './nonRouteComponentContext'
import { useMatch } from './useMatch'
import type {
  StructuralSharingOption,
  ValidateSelected,
} from './structuralSharing'
import type {
  AnyRouter,
  RegisteredRouter,
  ResolveUseRouteContext,
  StrictOrFrom,
  UseRouteContextResult,
} from '@tanstack/router-core'

export interface UseRouteContextBaseOptions<
  TRouter extends AnyRouter,
  TFrom,
  TStrict extends boolean,
  TSelected,
  TStructuralSharing,
> {
  select?: (
    context: ResolveUseRouteContext<TRouter, TFrom, TStrict>,
  ) => ValidateSelected<TRouter, TSelected, TStructuralSharing>
}

export type UseRouteContextOptions<
  TRouter extends AnyRouter,
  TFrom extends string | undefined,
  TStrict extends boolean,
  TSelected,
  TStructuralSharing,
> = StrictOrFrom<TRouter, TFrom, TStrict> &
  UseRouteContextBaseOptions<
    TRouter,
    TFrom,
    TStrict,
    TSelected,
    TStructuralSharing
  > &
  StructuralSharingOption<TRouter, TSelected, TStructuralSharing>

export type UseRouteContextRoute<out TFrom> = <
  TRouter extends AnyRouter = RegisteredRouter,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts?: UseRouteContextBaseOptions<
    TRouter,
    TFrom,
    true,
    TSelected,
    TStructuralSharing
  > &
    StructuralSharingOption<TRouter, TSelected, TStructuralSharing>,
) => UseRouteContextResult<TRouter, TFrom, true, TSelected>

/**
 * Read and select the current route's context with type-safety.
 *
 * Options:
 * - `from`/`strict`: Choose which route's context to read and strictness
 * - `select`: Map the route context to a derived value
 * - `structuralSharing`: Enable structural sharing for stable references
 *
 * @returns The route context (or selected value) for the matched route.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/useRouteContextHook
 */
export function useRouteContext<
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string | undefined = undefined,
  TStrict extends boolean = true,
  TSelected = unknown,
  TStructuralSharing extends boolean = boolean,
>(
  opts: UseRouteContextOptions<
    TRouter,
    TFrom,
    TStrict,
    TSelected,
    TStructuralSharing
  >,
): UseRouteContextResult<TRouter, TFrom, TStrict, TSelected> {
  if (process.env.NODE_ENV !== 'production') {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const nonRouteComponent = React.useContext(nonRouteComponentContext!)
    if (nonRouteComponent?.component === 'pendingComponent') {
      _assertPendingRouteContextAccess(nonRouteComponent.route, opts.from)
    }
  }

  return useMatch({
    ...(opts as any),
    select: (match) =>
      opts.select ? opts.select(match.context) : match.context,
  }) as UseRouteContextResult<TRouter, TFrom, TStrict, TSelected>
}
