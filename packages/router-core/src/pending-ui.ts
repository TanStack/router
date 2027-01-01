import { isSpaMode } from '@tanstack/router-core/isSpaMode'
import { _getRenderedMatches, statusIn } from './failure-placement'
import { preloadComponent } from './route-chunks'
import { getRoute } from './route-hooks'
import type { AnyRouteMatch } from './Matches'
import type { LoadTransaction } from './load-client'
import type { WorkMatch } from './loader-flights'
import type { AnyRouter } from './router'

export type PendingSession = [
  matchId: string,
  /**
   * When to show the fallback. Once shown: until when it has to stay, or 0
   * while it has not rendered.
   */
  deadline: number,
  revealTimer?: ReturnType<typeof setTimeout>,
  // The load and the component that the shown fallback comes from.
  shownBy?: LoadTransaction,
  component?: unknown,
]

/**
 * Waits for `pendingMs`, then presents the complete lane. Rendering applies the
 * selected boundary cutoff while retaining every match's structural state.
 * A replacement load for the same match keeps the timer; choosing a different
 * match resets it. `pendingMinMs` starts after the fallback renders.
 *
 * A fallback appears a task later at the earliest: a load that can end in this
 * turn shows none. The first page does not wait: without its fallback the
 * browser could paint an empty page. Only the timers set `now`. With the pending
 * component as `now`, its code has settled.
 */
export function offerPending(
  router: AnyRouter,
  tx: LoadTransaction,
  // The matches before it stay on screen.
  retainedEnd = 0,
  now?: unknown,
): void {
  if (router._tx !== tx) {
    return
  }
  const matches = tx[3 /* matches */]
  const published = router.stores.published.get()
  const presented = _getRenderedMatches(published)
  const isPresented = (candidate: AnyRouteMatch) =>
    statusIn(presented, candidate) === 'pending'
  const match = _getRenderedMatches(matches).find(
    (candidate) => candidate.status === 'pending' || isPresented(candidate),
  )
  if (!match || match.index < retainedEnd) {
    return
  }
  const options = getRoute(router, match).options
  const component =
    options.pendingComponent ?? (router.options as any).defaultPendingComponent
  const committed = statusIn(router._committed, match)
  // The document of an SPA can show the pending UI of another page.
  const inShell = isSpaMode && match.index && published === router._shell
  const delay =
    inShell ||
    // It replaces a failure, or `invalidate` asked for it with `forcePending`.
    (match.invalid && committed && committed !== 'success')
      ? 0
      : (options.pendingMs ?? router.options.defaultPendingMs)
  if (!component || !(delay! < Infinity)) {
    return
  }
  const min =
    // With infinite `pendingMs`, no page waits for the one in the document.
    inShell &&
    (options.pendingMs ?? router.options.defaultPendingMs) === Infinity
      ? 0
      : (options.pendingMinMs ?? router.options.defaultPendingMinMs ?? 0)
  let session = router._pending
  if (session?.[0 /* matchId */] !== match.id) {
    // Hydration and redirects can preserve pending presentation without a session.
    // Do not delay it again; conservatively start pendingMinMs from now.
    router._pending = session = isPresented(match)
      ? [match.id, Date.now() + min, undefined, tx, component]
      : [match.id, tx[4 /* startedAt */] + delay!]
  }
  if (
    session[3 /* shownBy */] === tx &&
    session[4 /* component */] === component
  ) {
    return
  }
  if (
    now !== component &&
    // Without its code the framework would show the fallback of a parent. The
    // code of the page can arrive with it.
    preloadComponent(component)?.then(() =>
      setTimeout(offerPending, 0, router, tx, retainedEnd, component),
    )
  ) {
    return
  }
  if (!session[3 /* shownBy */]) {
    clearTimeout(session[2 /* revealTimer */])
    // Node.js warns about a negative delay.
    const remaining = Math.max(0, session[1 /* deadline */] - Date.now())
    if ((!now && presented.length) || remaining) {
      session[2 /* revealTimer */] = setTimeout(
        offerPending,
        remaining,
        router,
        tx,
        retainedEnd,
        true,
      )
      return
    }
    session[1 /* deadline */] = 0
  }
  session[3 /* shownBy */] = tx
  session[4 /* component */] = component
  // Adapters may defer the transition until after the guard or loader
  // starts. Snapshot at publication, retaining the exact offered identity.
  const offered: Array<WorkMatch> = []
  void router
    .startTransition(() => {
      if (router._tx !== tx) {
        return
      }
      for (const candidate of matches) {
        offered.push({ ...candidate })
      }
      offered[match.index]!.status = 'pending'
      router._scroll.p = false
      router.stores.setMatches(offered)
    }, offered)
    .then((rendered) => {
      // A load that was replaced in the meantime offered nothing.
      if (rendered && offered.length && !session[1 /* deadline */]) {
        session[1 /* deadline */] = Date.now() + min
      }
    })
}

/** The time a rendered pending fallback must still stay visible. */
export function pendingMinimum(
  router: AnyRouter,
  tx: LoadTransaction,
): Promise<void> | undefined {
  const session = router._pending
  if (router._tx === tx && session) {
    clearTimeout(session[2 /* revealTimer */])
    const remaining = session[1 /* deadline */] - Date.now()
    if (
      session[3 /* shownBy */] &&
      remaining > 0 &&
      tx[3 /* matches */].some((match) => match.id === session[0 /* matchId */])
    ) {
      return new Promise((resolve) => setTimeout(resolve, remaining))
    }
  }
  return
}
