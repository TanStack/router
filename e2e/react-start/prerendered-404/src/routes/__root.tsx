import {
  HeadContent,
  ClientOnly,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'

export const Route = createRootRoute({ component: RootComponent })

function RootComponent() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <ClientOnly>
          <div data-testid="hydrated" />
        </ClientOnly>
        <Scripts />
      </body>
    </html>
  )
}
