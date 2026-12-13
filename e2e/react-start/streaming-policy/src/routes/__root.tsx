import { useState } from 'react'
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Streaming policy' },
    ],
  }),
  component: RootDocument,
})

function RootDocument() {
  const [status, setStatus] = useState('pending')
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <button
          data-testid="hydration-check-btn"
          onClick={() => setStatus('hydrated')}
        >
          Check hydration
        </button>
        <span data-testid="hydration-status">{status}</span>
        <Link to="/">Home</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
