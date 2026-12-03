import {
  Body,
  HeadContent,
  Html,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/vue-router'
import type { QueryClient } from '@tanstack/vue-query'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  component: RootComponent,
})

function RootComponent() {
  return (
    <Html>
      <head>
        <HeadContent />
      </head>
      <Body>
        <Outlet />
        <Scripts />
      </Body>
    </Html>
  )
}
