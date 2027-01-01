import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen } from '@solidjs/testing-library'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

test.each([
  ['/files/$EXAMPLE', 'File $EXAMPLE'],
  ['/files/$name', 'File $name'],
  ['/$EXAMPLE', 'Not found'],
])('a page that is opened at %s stays there', async (path, text) => {
  const rootRoute = createRootRoute({
    notFoundComponent: () => <p>Not found</p>,
  })
  const fileRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/files/$name',
    component: () => <p>File {fileRoute.useParams()().name}</p>,
  })
  const history = createMemoryHistory({ initialEntries: [path] })
  const router = createRouter({
    routeTree: rootRoute.addChildren([fileRoute]),
    history,
  })

  render(() => <RouterProvider router={router} />)

  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(history.location.href).toBe(path)
})
