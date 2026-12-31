'use client'

import * as React from 'react'
import { _openLocation, getLocationChangeInfo } from '@tanstack/router-core'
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
  t: [stored, store],
}: {
  t: [
    AnyRouter | undefined,
    React.Dispatch<React.SetStateAction<AnyRouter | undefined>>,
  ]
}) {
  const router = useRouter()
  const acknowledgement = (router._rendered ??= [])
  const mounted =
    process.env.NODE_ENV !== 'production'
      ? // eslint-disable-next-line react-hooks/rules-of-hooks
        React.useRef(false)
      : undefined

  router.startTransition = (fn, expected) =>
    new Promise((resolve) => {
      settleOwner(acknowledgement, false)
      acknowledgement.push(expected, resolve)
      if (stored !== router) {
        store(router)
      }
      React.startTransition(fn)
    })

  // Subscribe before canonicalizing so the initial URL has exactly one load.
  useLayoutEffect(() => {
    const unsub = router.history.subscribe(router.load)

    // The first load is synchronous, so that the first frame that the browser
    // paints already has its pending component.
    const loaded = _openLocation(router, !router._tx)
    if (loaded && !mounted?.current) {
      // An already resolved location can refresh while its first render is
      // suspended. Acknowledge whichever publication actually mounts.
      acknowledgement.push(undefined, (rendered) => {
        if (rendered) {
          router.emit({
            type: 'onRendered',
            ...getLocationChangeInfo(loaded, loaded),
          })
        }
      })
    }
    if (mounted) {
      mounted.current = true
    }

    return unsub
    // `mounted` exists only in development and is a stable ref when present.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, router.history])

  return null
}
