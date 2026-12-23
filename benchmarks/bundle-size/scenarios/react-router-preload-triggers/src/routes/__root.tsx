import { Outlet, createRootRoute } from '@tanstack/react-router'
import { ProductLink } from '../productLink'

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <>
      <ProductLink />
      <Outlet />
    </>
  )
}
