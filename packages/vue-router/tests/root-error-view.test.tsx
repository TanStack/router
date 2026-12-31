import * as Vue from 'vue'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/vue'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../src'

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function fail(message: string) {
  return (): never => {
    throw new Error(message)
  }
}

function renderPage(component: () => Vue.VNode, errorComponent?: false) {
  const onCatch = vi.fn()
  const rootRoute = createRootRoute({
    shellComponent: Vue.defineComponent((_, { slots }) => {
      return () => <main>{slots.default?.()}</main>
    }),
    errorComponent,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: '/', component }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/next',
        component: () => <p>Next page</p>,
      }),
    ]),
    history: createMemoryHistory(),
    defaultOnCatch: onCatch,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(<RouterProvider router={router} />)
  return { onCatch, router }
}

test('an error that no route handles keeps the shell and is reported', async () => {
  const { onCatch, router } = renderPage(fail('Page failed'))
  const view = await screen.findByText('Page failed')
  const shell = screen.getByRole('main')
  expect(shell).toContainElement(view)
  expect(onCatch).toHaveBeenCalledOnce()
  expect(onCatch.mock.calls[0]![0]).toEqual(new Error('Page failed'))
  expect(console.warn).toHaveBeenCalledWith(
    expect.stringContaining("wasn't caught by any route"),
    new Error('Page failed'),
  )

  await router.navigate({ to: '/next' })
  expect(shell).toContainElement(await screen.findByText('Next page'))
})

test('a notFound() that no route handles keeps the shell', async () => {
  renderPage(() => {
    throw notFound()
  })
  const view = await screen.findByText('Not Found')
  expect(screen.getByRole('main')).toContainElement(view)
  expect(console.warn).toHaveBeenCalledWith(
    expect.stringContaining('a notFoundComponent option was not configured'),
  )
})

test('the root can turn off its own error component, but not the built-in view', async () => {
  renderPage(fail('Page failed'), false)
  const view = await screen.findByText('Page failed')
  expect(screen.getByRole('main')).toContainElement(view)
})
