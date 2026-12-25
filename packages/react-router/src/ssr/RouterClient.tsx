import { hydrate } from '@tanstack/router-core/ssr/client'
import { useAwaited } from '../awaited'
import { RouterProvider } from '../RouterProvider'
import type { AnyRouter } from '@tanstack/router-core'

let hydrationPromise: Promise<void> | undefined

export function RouterClient(props: { router: AnyRouter }) {
  if (!hydrationPromise) {
    const tsr = window.$_TSR!
    hydrationPromise = hydrate(props.router).finally(() => tsr.h())
  }

  useAwaited({ promise: hydrationPromise })
  return <RouterProvider router={props.router} />
}
