/// <reference types="vite/client" />
import * as React from 'react'
import {
  ClientOnly,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouter,
  useRouterState,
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
  const { isLoading, status } = useRouterState({
    select: (state) => ({ isLoading: state.isLoading, status: state.status }),
    structuralSharing: true,
  })
  React.useEffect(() => installTelemetry(router), [router])
  return (
    <>
      <nav aria-label="Main">
        <Link to="/">Home</Link> <Link to="/a">Page A</Link>{' '}
        <Link to="/b">Page B</Link> <Link to="/deferred">Deferred</Link>{' '}
        <Link to="/prerender-source">Prerender source</Link>{' '}
        <Link to="/account">Account</Link>{' '}
        <span data-testid="variant">{variant}</span>{' '}
        <ClientOnly>
          <span hidden>
            <b data-testid="router-isLoading">{String(isLoading)}</b>
            <b data-testid="router-status">{status}</b>
          </span>
        </ClientOnly>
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
