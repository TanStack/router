import * as Vue from 'vue'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Link,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

/** Renders a page whose template has only this link to `/posts`. */
async function renderLink(options: string) {
  const rootRoute = createRootRoute()
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: Vue.defineComponent({
          components: { Link },
          template: `<Link to="/posts" ${options}>Posts</Link>`,
        }),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>All posts</h1>,
      }),
    ]),
    history,
    scrollRestoration: true,
  })
  render(<RouterProvider router={router} />)
  return { history, link: await screen.findByText('Posts') }
}

test.each([
  { options: 'replace', entries: 1 },
  { options: ':replace="true"', entries: 1 },
  { options: ':replace="false"', entries: 2 },
  { options: '', entries: 2 },
])(
  'a link in a template with "$options" leaves $entries history entries',
  async ({ options, entries }) => {
    const { history, link } = await renderLink(options)

    await fireEvent.click(link)

    await screen.findByRole('heading', { name: 'All posts' })
    expect(history.length).toBe(entries)
  },
)

test('a link in a template can be disabled', async () => {
  const { link } = await renderLink('disabled')

  expect(link).toHaveAttribute('aria-disabled', 'true')
  expect(link).not.toHaveAttribute('href')
})

test('a link in a template resets the scroll position by default', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const { link } = await renderLink('')
  await vi.waitFor(() => expect(scrollTo).toHaveBeenCalled())
  scrollTo.mockClear()

  await fireEvent.click(link)

  await vi.waitFor(() =>
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 0,
      left: 0,
      behavior: undefined,
    }),
  )
})
