import { RouterProvider, useAwaited } from '@tanstack/react-router'

import { hydrateStart } from './hydrateStart'

import type { AnyRouter } from '@tanstack/router-core'

let hydrationPromise: Promise<AnyRouter> | undefined
export function StartClient() {
  hydrationPromise ??= hydrateStart()
  const router = useAwaited({ promise: hydrationPromise })
  return <RouterProvider router={router} />
}
