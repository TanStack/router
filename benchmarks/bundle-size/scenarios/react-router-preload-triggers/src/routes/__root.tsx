import { Link, Outlet, createRootRoute } from '@tanstack/react-router'
import {
  any,
  focus,
  hover,
  idle,
  preloadPlan,
} from '@tanstack/react-router/triggers'

declare const __PRELOAD_TRIGGERS__: boolean
declare const __PREPARED__: boolean

const prepared =
  __PREPARED__ && preloadPlan({ code: idle(), data: any(hover(), focus()) })

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <>
      <Link
        to="/product"
        preload={
          prepared ||
          (__PRELOAD_TRIGGERS__
            ? { code: idle(), data: any(hover(), focus()) }
            : false)
        }
      >
        View product
      </Link>
      <Outlet />
    </>
  )
}
