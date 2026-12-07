'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary } from './nativeCatchBoundary'
import { useRouter } from './useRouter'
import { Transitioner } from './nativeTransitioner'
import { Match, renderPending } from './Match'
import { useSnapshotRenderedReporter } from './routerStateSnapshot'
import type { AnyRoute } from '@tanstack/router-core'

/** Render matches from a renderer-owned router snapshot. */
export function Matches({
  includeTransitioner = false,
}: {
  includeTransitioner?: boolean
} = {}) {
  const router = useRouter()
  const rootRoute: AnyRoute = router.routesById[rootRouteId]
  const pendingElement = renderPending(router, rootRoute)
  const inner = (
    <>
      {includeTransitioner && !(isServer ?? router.isServer) ? (
        <Transitioner />
      ) : null}
      {(isServer ?? router.isServer) || router.ssr ? (
        <MatchesInner />
      ) : (
        <React.Suspense fallback={pendingElement}>
          <MatchesInner />
        </React.Suspense>
      )}
    </>
  )

  return router.options.InnerWrap ? (
    <router.options.InnerWrap>{inner}</router.options.InnerWrap>
  ) : (
    inner
  )
}

function MatchesInner() {
  const router = useRouter()
  const matches =
    (isServer ?? router.isServer)
      ? router.stores.matches.get()
      : // eslint-disable-next-line react-hooks/rules-of-hooks
        useSelector(router.stores.matches)
  const match = matches[0]
  const routeId = match?.routeId
  const matchComponent = routeId ? <Match routeId={routeId} /> : null
  const reporter = useSnapshotRenderedReporter()

  return (
    <>
      {reporter}
      {router.options.disableGlobalCatchBoundary ? (
        matchComponent
      ) : (
        <CatchBoundary
          getResetKey={() => match}
          errorComponent={router.options.defaultErrorComponent}
          onCatch={
            process.env.NODE_ENV !== 'production'
              ? (error) => {
                  console.warn(
                    `Warning: The following error wasn't caught by any route! At the very least, consider setting an 'errorComponent' in your RootRoute!`,
                  )
                  console.warn('Warning:', error)
                }
              : undefined
          }
        >
          {matchComponent}
        </CatchBoundary>
      )}
    </>
  )
}
