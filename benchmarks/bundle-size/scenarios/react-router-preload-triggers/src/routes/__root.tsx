import { Link, Outlet, createRootRoute } from '@tanstack/react-router'
import { any, focus, hover, idle } from '@tanstack/react-router/triggers'

declare const __PRELOAD_TRIGGERS__: boolean

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <>
      <Link
        to="/product"
        preload={
          __PRELOAD_TRIGGERS__
            ? { code: idle(), data: any(hover(), focus()) }
            : false
        }
      >
        View product
      </Link>
      <Outlet />
    </>
  )
}
