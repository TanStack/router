'use client'

import * as React from 'react'
import { getLocationChangeInfo, trimPathRight } from '@tanstack/router-core'
import { useLayoutEffect } from './utils'
import { useRouter } from './useRouter'
import type { AnyRouter } from '@tanstack/router-core'

export function settleOwner(
  owner: NonNullable<AnyRouter['_rendered']>,
  rendered: boolean,
) {
  const settle = owner[1 /* settle */]
  owner.length = 0
  settle?.(rendered)
}

export function Transitioner({
  t,
}: {
  t: React.Dispatch<React.SetStateAction<AnyRouter | undefined>>
}) {
  const router = useRouter()
  const acknowledgement = (router._rendered ??= [])
  const initialized = React.useRef<AnyRouter>(undefined)
  const hidden = React.useRef(false)

  // A hidden tree (<Activity>) never acknowledges renders: commit without waiting.
  router.startTransition = (fn, expected) =>
    hidden.current
      ? (React.startTransition(fn), Promise.resolve(false))
      : new Promise((resolve) => {
          settleOwner(acknowledgement, false)
          acknowledgement.push(expected, resolve)
          t(router)
          React.startTransition(fn)
        })

  // Subscribe before canonicalizing so the initial URL has exactly one load.
  useLayoutEffect(() => {
    hidden.current = false
    const unsubscribe = router.history.subscribe(router.load)
    const unsub = () => {
      unsubscribe()
      hidden.current = true
    }

    if (initialized.current === router) {
      // Re-subscribed (StrictMode or <Activity> reveal): load what history did meanwhile.
      if (
        router.history.location.state.__TSR_key !==
        router.latestLocation.state.__TSR_key
      ) {
        router.load()
      }
      return unsub
    }
    initialized.current = router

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

    // Check if the current URL matches the canonical form.
    // Compare publicHref (browser-facing URL) consistently with server
    // canonicalization.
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
    if (
      resolvedLocation?.href === location.href &&
      resolvedLocation.state.__TSR_key === location.state.__TSR_key
    ) {
      acknowledgement.push(router.stores.matches.get(), (rendered) => {
        if (rendered) {
          router.emit({
            type: 'onRendered',
            ...getLocationChangeInfo(resolvedLocation, resolvedLocation),
          })
        }
      })
    } else if (!router._tx) {
      router.load({ sync: true }).catch(console.error)
    }

    return unsub
    // `acknowledgement` is the router's stable `_rendered` queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, router.history])

  return null
}
