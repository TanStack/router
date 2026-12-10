/// <reference types="vite/client" />
import * as React from 'react'
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouter,
} from '@tanstack/react-router'
import { variant } from '../router'
import { installTelemetry } from '../telemetry'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'TanStack Start Activity caching E2E' },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
})

function RootComponent() {
  const router = useRouter()
  const [hydrated, setHydrated] = React.useState(false)
  React.useEffect(() => {
    installTelemetry(router)
    setHydrated(true)
  }, [router])
  return (
    <>
      <nav aria-label="Main">
        <Link to="/">Home</Link> <Link to="/a">Page A</Link>{' '}
        <Link to="/b">Page B</Link> <Link to="/deferred">Deferred</Link>{' '}
        <Link to="/prerender-source">Prerender source</Link>{' '}
        <Link to="/account">Account</Link>{' '}
        <span data-testid="variant">{variant}</span>{' '}
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'ssr'}</span>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
