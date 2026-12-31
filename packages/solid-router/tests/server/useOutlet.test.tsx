import { expect, test } from 'vitest'
import { Show, renderToStringAsync } from 'solid-js/web'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
  useOutlet,
  useParams,
} from '../../src'

test.each([
  { url: '/items/1?tab=a', html: '1 of /items/1?tab=a' },
  { url: '/items', html: 'Nothing here' },
  { url: '/nowhere', html: 'Not here' },
])('the server renders the outlet of $url', async ({ url, html }) => {
  const rootRoute = createRootRoute({
    component: () => {
      const outlet = useOutlet()
      return (
        <Show when={outlet()} keyed fallback="Nothing">
          {({ key, Page }) => (
            <main id={key}>
              <Page />
            </main>
          )}
        </Show>
      )
    },
    notFoundComponent: () => <p>Not here</p>,
  })
  const itemsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items',
    component: () => {
      const outlet = useOutlet()
      return (
        <Show when={outlet()} keyed fallback="Nothing here">
          {({ Page }) => <Page />}
        </Show>
      )
    },
  })
  const itemRoute = createRoute({
    getParentRoute: () => itemsRoute,
    path: '$id',
    component: () => {
      const params = useParams({ strict: false })
      const location = useLocation()
      return <p>{`${params().id} of ${location().href}`}</p>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemsRoute.addChildren([itemRoute])]),
    history: createMemoryHistory({ initialEntries: [url] }),
    isServer: true,
  })
  await router.load()

  expect(
    await renderToStringAsync(() => <RouterProvider router={router} />),
  ).toContain(html)
})
