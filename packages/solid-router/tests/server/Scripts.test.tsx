import { expect, test } from 'vitest'
import { renderToString } from 'solid-js/web'
import {
  RouterProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'

test('excludes `undefined` script values', async () => {
  const rootRoute = createRootRoute({
    scripts: () => [
      { src: 'script.js' },
      undefined, // 'script2.js' opted out by certain conditions, such as `NODE_ENV=production`.
    ],
    component: () => <Scripts />,
  })
  const indexRoute = createRoute({
    path: '/',
    getParentRoute: () => rootRoute,
    scripts: () => [{ src: 'script3.js' }],
  })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute.addChildren([indexRoute]),
    isServer: true,
  })

  await router.load()

  expect(router.state.matches.map((d) => d.scripts).flat(1)).toEqual([
    { src: 'script.js' },
    undefined,
    { src: 'script3.js' },
  ])
  expect(renderToString(() => <RouterProvider router={router} />)).toContain(
    '<script src="script.js"></script><script src="script3.js"></script>',
  )
})

test('puts scripts that are only data into the head', async () => {
  const rootRoute = createRootRoute({
    scripts: () => [
      { type: 'application/json', id: 'data', children: '{"a":1}' },
      { children: 'void 0' },
    ],
    component: () => (
      <html>
        <head />
        <body>
          <Scripts />
        </body>
      </html>
    ),
  })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute,
    isServer: true,
  })
  await router.load()
  const html = renderToString(() => <RouterProvider router={router} />)
  expect(html.match(/<head>(.*)<\/head>/)![1]).toMatch(
    /^<script data-tsr-tag="-?\d+" type="application\/json" id="data">\{"a":1\}<\/script>$/,
  )
  expect(html.match(/<body>(.*)<\/body>/)![1]).toContain(
    '<script>void 0</script>',
  )
  expect(html.match(/<body>(.*)<\/body>/)![1]).not.toContain('{"a":1}')
})
