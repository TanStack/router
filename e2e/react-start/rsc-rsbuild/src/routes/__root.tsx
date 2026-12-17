import {
  HeadContent,
  Scripts,
  createRootRoute,
  useHydrated,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Rsbuild RSC test' },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  const hydrated = useHydrated()

  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <span data-testid="app-hydrated" style={{ display: 'none' }}>
          {hydrated ? 'hydrated' : 'hydrating'}
        </span>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
