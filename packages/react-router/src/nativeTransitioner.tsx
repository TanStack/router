'use client'

import { trimPathRight } from '@tanstack/router-core'
import { useLayoutEffect } from './utils'
import { useRouter } from './useRouter'

/**
 * Drives router loads from history for renderers that present matches from
 * their own snapshots (one tree per native screen) instead of the router's
 * match store. Unlike the DOM `Transitioner`, it leaves the router's
 * `startTransition` in place: no tree renders the offered matches, so a render
 * acknowledgement would never settle. Keep the history wiring in step with
 * `Transitioner.tsx`.
 */
export function Transitioner() {
  const router = useRouter()

  // Subscribe before canonicalizing so the initial URL has exactly one load.
  useLayoutEffect(() => {
    const unsub = router.history.subscribe(router.load)

    router.updateLatestLocation()
    const location = router.latestLocation
    const nextLocation = router.buildLocation({
      to: location.pathname,
      search: true,
      params: true,
      hash: true,
      state: true,
      _includeValidateSearch: true,
    })

    if (
      trimPathRight(location.publicHref) !==
      trimPathRight(nextLocation.publicHref)
    ) {
      router.commitLocation({
        ...nextLocation,
        replace: true,
        ignoreBlocker: true,
      })
      return unsub
    }

    const resolvedLocation = router.stores.resolvedLocation.get()
    const resolved =
      resolvedLocation?.href === location.href &&
      resolvedLocation.state.__TSR_key === location.state.__TSR_key
    if (!resolved && !router._tx) {
      router.load({ sync: true }).catch(console.error)
    }

    return unsub
  }, [router, router.history])

  return null
}
