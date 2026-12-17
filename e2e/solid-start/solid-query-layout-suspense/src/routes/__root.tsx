import {
  HeadContent,
  Link,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/solid-router'
import { Suspense } from 'solid-js'
import { HydrationScript } from 'solid-js/web'
import type { JSX } from 'solid-js'

export const Route = createRootRouteWithContext()({
  head: () => ({ meta: [{ charset: 'utf-8' }] }),
  shellComponent: RootDocument,
})

function RootDocument(props: { children: JSX.Element }) {
  return (
    <html>
      <head>
        <HydrationScript />
      </head>
      <body>
        <HeadContent />
        <nav>
          <Link to="/">Home</Link> <Link to="/layout/page2">👉 To page2</Link>
        </nav>
        <Suspense>{props.children}</Suspense>
        <Scripts />
      </body>
    </html>
  )
}
