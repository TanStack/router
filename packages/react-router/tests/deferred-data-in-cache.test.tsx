import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import {
  Await,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(cleanup)

test('deferred data arrives after the visitor has left the page for a moment', async () => {
  let respond!: (comment: string) => void
  // Like `fetch(url, { signal })`.
  const request = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      respond = resolve
      signal.addEventListener('abort', () => reject(signal.reason))
    })
  const root = createRootRoute()
  const home = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <h1>Home</h1>,
  })
  const post = createRoute({
    getParentRoute: () => root,
    path: '/post',
    staleTime: Infinity,
    loader: ({ abortController }) => ({
      comment: request(abortController.signal),
    }),
    component: function Post() {
      const { comment }: { comment: Promise<string> } = post.useLoaderData()
      return (
        <Await promise={comment} fallback="Loading...">
          {(text) => <p>{text}</p>}
        </Await>
      )
    },
    errorComponent: ({ error }) => <p>Failed: {String(error)}</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([home, post]),
    history: createMemoryHistory({ initialEntries: ['/post'] }),
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Loading...')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/' }))
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()

  await act(() => router.navigate({ to: '/post' }))
  expect(screen.getByText('Loading...')).toBeInTheDocument()

  act(() => respond('First comment'))
  expect(await screen.findByText('First comment')).toBeInTheDocument()
})
