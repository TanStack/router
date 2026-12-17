/// <reference types="vite/client" />
import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
} from '@tanstack/solid-router'
import { TanStackRouterDevtools } from '@tanstack/solid-router-devtools'
import type { JSX } from 'solid-js'
import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  shellComponent: RootDocument,
  notFoundComponent: () => {
    return (
      <div>
        <p>This is the notFoundComponent configured on root route</p>
        <Link to="/">Start Over</Link>
      </div>
    )
  },
  head: () => {
    return {
      links: [{ rel: 'stylesheet', href: appCss }],
    }
  },
})

function RootDocument(props: { children: JSX.Element }) {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div class="p-2 flex gap-2 text-lg border-b">
          <Link
            to="/"
            activeProps={{
              class: 'font-bold',
            }}
            activeOptions={{ exact: true }}
          >
            Home
          </Link>{' '}
          <Link
            to="/posts"
            activeProps={{
              class: 'font-bold',
            }}
          >
            Posts
          </Link>{' '}
          <Link
            to="/route-without-file/layout-a"
            activeProps={{
              class: 'font-bold',
            }}
          >
            Layout
          </Link>{' '}
          <Link
            to="/classic/hello"
            activeProps={{
              class: 'font-bold',
            }}
          >
            Subtree
          </Link>{' '}
          <Link
            data-testid="special-pipe-link"
            to="/special|pipe"
            activeProps={{
              class: 'font-bold',
            }}
          >
            Pipe
          </Link>{' '}
          <Link
            // @ts-expect-error
            to="/this-route-does-not-exist"
            activeProps={{
              class: 'font-bold',
            }}
          >
            This Route Does Not Exist
          </Link>
        </div>
        <hr />
        {props.children}
        {/* Start rendering router matches */}
        <TanStackRouterDevtools position="bottom-right" />
        <Scripts />
      </body>
    </html>
  )
}
