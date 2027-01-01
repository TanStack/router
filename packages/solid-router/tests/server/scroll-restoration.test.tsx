import { renderToStringAsync } from 'solid-js/web'
import { expect, test } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../../src'
import type { JSX } from 'solid-js'

function Document(props: { children?: JSX.Element }) {
  return (
    <html>
      <body>{props.children}</body>
    </html>
  )
}

test.each(
  [true, false].flatMap((shell) =>
    (['ready', 'missing', 'failed'] as const).map(
      (child) => [shell, child] as const,
    ),
  ),
)(
  'SSR restores scroll after the visible content (shell: %s, child: %s)',
  async (shell, kind) => {
    const root = createRootRoute({
      shellComponent: shell ? Document : undefined,
      notFoundComponent: () => <p>Missing</p>,
      errorComponent: () => <p>Failed</p>,
      component: shell
        ? Outlet
        : () => (
            <Document>
              <Outlet />
            </Document>
          ),
    })
    const page = createRoute({
      getParentRoute: () => root,
      path: '/',
      loader: () => {
        if (kind === 'missing') {
          throw notFound()
        }
        if (kind === 'failed') {
          throw new Error('Unavailable')
        }
      },
      component: () => <p>Content</p>,
    })
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
      isServer: true,
      scrollRestoration: true,
    })
    await router.load()
    const html = await renderToStringAsync(() => (
      <RouterProvider router={router} />
    ))
    const key = 'tsr-scroll-restoration-v1_3'
    const content =
      kind === 'ready'
        ? 'Content</p>'
        : kind === 'missing'
          ? 'Missing</p>'
          : 'Failed</p>'
    expect(html).toContain(content)
    expect(html.split(key)).toHaveLength(2)
    expect(html.indexOf(key)).toBeGreaterThan(html.indexOf(content))
    expect(html.indexOf(key)).toBeLessThan(html.indexOf('</body>'))
  },
)
