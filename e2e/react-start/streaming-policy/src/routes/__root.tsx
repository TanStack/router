import { useState } from 'react'
import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Streaming policy' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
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
        {children}
        <Scripts />
      </body>
    </html>
  )
}
