'use client'
import * as React from 'react'
import { isServer } from '@tanstack/router-core/isServer'

/**
 * React.use if available (React 19+), undefined otherwise.
 */
export const reactUse:
  | (<T>(usable: Promise<T> | React.Context<T>) => T)
  | undefined = 'use' in React ? React.use : undefined

/**
 * Suspends until `promise` is fulfilled. Call it on every render, even once
 * settled: React 19.3+ warns when a render that suspended in `use()` finishes
 * without calling it (https://react.dev/reference/react/use#conditional-use).
 * Without `use()` (React 18) this relies on the owner setting
 * `status = 'fulfilled'` when it resolves, which also lets `use()` read it
 * without suspending.
 */
export const readPromise: (
  promise: Promise<unknown> & { status?: string },
) => void =
  'use' in React
    ? (React.use as (promise: Promise<unknown>) => void)
    : (promise) => {
        if (promise.status !== 'fulfilled') {
          throw promise
        }
      }

export const useLayoutEffect =
  (isServer ?? typeof window === 'undefined')
    ? React.useEffect
    : React.useLayoutEffect
