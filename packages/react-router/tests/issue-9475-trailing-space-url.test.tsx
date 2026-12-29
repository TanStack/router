// @module-tag process
import { afterEach, describe, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import {
  RouterServer,
  createRequestHandler,
  renderRouterToString,
} from '../src/ssr/server'

afterEach(() => {
  cleanup()
})

function createProductRouteTree() {
  const rootRoute = createRootRoute({
    component: Outlet,
  })
  const productRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/products/$id',
    component: function ProductPage() {
      const { id } = productRoute.useParams()
      return (
        <div>
          <span data-testid="product-id">{JSON.stringify(id)}</span>
          <Link to="/products/$id" params={{ id: 'p1 ' }}>
            Product link
          </Link>
        </div>
      )
    },
  })

  return rootRoute.addChildren([productRoute])
}

describe('issue #9475: trailing spaces in URL paths', () => {
  test.each([
    { url: 'http://localhost/products/p1%20', basepath: undefined },
    { url: 'http://localhost/products/p1%20?a=1', basepath: undefined },
    { url: 'http://localhost/app/products/p1%20', basepath: '/app' },
    { url: 'http://localhost/app/products/p1%20?a=1', basepath: '/app' },
  ])(
    'SSR preserves trailing space param and link href for $url',
    async ({ url, basepath }) => {
      const routeTree = createProductRouteTree()

      const response = await createRequestHandler({
        request: new Request(url),
        createRouter: () =>
          createRouter({
            routeTree,
            basepath,
            isServer: true,
          }),
      })(({ router, responseHeaders }) =>
        renderRouterToString({
          router,
          responseHeaders,
          children: <RouterServer router={router} />,
        }),
      )

      expect(response.status).toBe(200)
      const html = await response.text()
      expect(html).toContain('&quot;p1 &quot;')
      expect(html).toContain(`href="${basepath ?? ''}/products/p1%20"`)
    },
  )

  test('Link preserves trailing space with basepath on the client', async () => {
    const routeTree = createProductRouteTree()
    const router = createRouter({
      routeTree,
      basepath: '/app',
      history: createMemoryHistory({
        initialEntries: ['/app/products/p1%20'],
      }),
    })

    await router.load()
    render(<RouterProvider router={router} />)

    expect(screen.getByTestId('product-id')).toHaveTextContent('"p1 "')
    expect(screen.getByRole('link', { name: 'Product link' })).toHaveAttribute(
      'href',
      '/app/products/p1%20',
    )
  })

  test('handles extra-slash authority URLs and relative paths containing "://" with an input rewrite', () => {
    const routeTree = createProductRouteTree()

    const authorityRouter = createRouter({
      routeTree,
      origin: 'https://example.com',
      rewrite: { input: ({ url }) => url, output: ({ url }) => url },
      history: createMemoryHistory({
        initialEntries: ['https:///example.com '],
      }),
    })
    expect(authorityRouter.latestLocation.pathname).toBe('/')

    const relativeColonRouter = createRouter({
      routeTree,
      rewrite: { input: ({ url }) => url, output: ({ url }) => url },
      history: createMemoryHistory({
        initialEntries: ['products/https://host '],
      }),
    })
    expect(relativeColonRouter.latestLocation.pathname).toBe(
      '/products/https://host ',
    )
  })
})
