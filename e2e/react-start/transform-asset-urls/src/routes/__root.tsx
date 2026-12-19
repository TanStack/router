/// <reference types="vite/client" />
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import '~/styles/app.css'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html>
      <head>
        <HeadContent
          assetCrossOrigin={{
            script: 'anonymous',
            stylesheet: 'use-credentials',
          }}
        />
      </head>
      <body>
        <div className="app-styled">{children}</div>
        <Scripts />
      </body>
    </html>
  )
}
