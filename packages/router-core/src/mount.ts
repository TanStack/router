import { trimPathRight } from './path'
import type { ParsedLocation } from './location'
import type { AnyRouter } from './router'

/** The current URL in the form in which the router writes it. */
export function buildCanonicalLocation(router: AnyRouter): ParsedLocation {
  return router.buildLocation({
    // A blocker can still hold up a navigation to another location.
    _fromLocation: router.latestLocation,
    to: router.latestLocation.pathname,
    search: true,
    leaveParams: true,
    hash: true,
    state: true,
    _includeValidateSearch: true,
  })
}

/**
 * Opens the history entry that an app is mounted with. The app has to listen to
 * the history already. Returns the location if its page is there. Otherwise a
 * load brings it, also one that runs already.
 */
export function openLocation(
  router: AnyRouter,
  sync?: boolean,
): ParsedLocation | undefined {
  const location = router.updateLatestLocation()
  const canonical = buildCanonicalLocation(router)
  // Like the server, compare what the browser shows.
  if (
    trimPathRight(location.publicHref) !== trimPathRight(canonical.publicHref)
  ) {
    router.commitLocation({
      ...canonical,
      replace: true,
      ignoreBlocker: true,
    })
    return
  }

  const resolved = router.stores.resolvedLocation.get()
  const isCurrent = (loaded: typeof resolved) =>
    loaded?.href === location.href &&
    loaded.state.__TSR_key === location.state.__TSR_key
  if (
    // No load has continued what the server left open.
    router._handoff ||
    // Nobody listened to the history before, so the entry can have changed since
    // the latest load began, or since the hydration.
    !isCurrent(router._tx?.[2 /* location */] ?? resolved)
  ) {
    router.load({ sync }).catch(console.error)
    return
  }
  return isCurrent(resolved) ? resolved : undefined
}
